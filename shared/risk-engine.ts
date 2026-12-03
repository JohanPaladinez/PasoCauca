import type {
  AssessmentInput,
  ClinicalPolicy,
  Finding,
  Foot,
  RiskCategory,
  RiskResult,
} from '@paso/contracts';

export const ALGORITHM_VERSION = 'iwgdf-2023.prototype.1';
export const SOURCE =
  'https://iwgdfguidelines.org/wp-content/uploads/2023/07/IWGDF-2023-02-Prevention-Guideline.pdf';
export const DEFAULT_POLICY: ClinicalPolicy = {
  version: 1,
  rationale: 'Configuración inicial basada en la matriz clínica aportada.',
  algorithmVersion: ALGORITHM_VERSION,
  updatedAt: new Date().toISOString(),
  followUp: {
    R0: 'Tamizaje anual',
    R1: 'Cada 6–12 meses',
    R2: 'Cada 3–6 meses',
    R3: 'Cada 1–3 meses',
  },
  referralRoute:
    'Aplicar la ruta institucional de la red de salud del Cauca. Destino y contacto pendientes de validación local.',
};
const known = (v: Finding) => v === 'yes' || v === 'no';
const alarmLabels = {
  activeUlcer: 'Úlcera o herida activa',
  infection: 'Signos de infección',
  gangrene: 'Gangrena',
  suspectedCharcot: 'Sospecha de Charcot activo',
  severeIschemia: 'Sospecha de isquemia grave',
} as const;
const historyLabels = {
  previousUlcer: 'Antecedente de úlcera',
  amputation: 'Antecedente de amputación',
  endStageRenalDisease: 'Enfermedad renal terminal',
} as const;
export interface RiskContext {
  data: AssessmentInput;
  alarms: string[];
  missing: string[];
  lops: boolean;
  pad: boolean;
  combination: boolean;
  majorHistory: boolean;
  reasons: string[];
}
export interface RiskRule {
  matches(context: RiskContext): boolean;
  category: RiskCategory;
}

// Ordered specifications form a Chain of Responsibility. Safety rules always execute first.
export class ActiveDiseaseRule implements RiskRule {
  category = 'ACTIVE' as const;
  matches(c: RiskContext) {
    return c.alarms.length > 0;
  }
}
export class IncompleteDataRule implements RiskRule {
  category = 'INCOMPLETE' as const;
  matches(c: RiskContext) {
    return c.missing.length > 0;
  }
}
export class HighRiskRule implements RiskRule {
  category = 'R3' as const;
  matches(c: RiskContext) {
    return (c.lops || c.pad) && c.majorHistory;
  }
}
export class ModerateRiskRule implements RiskRule {
  category = 'R2' as const;
  matches(c: RiskContext) {
    return c.combination;
  }
}
export class LowRiskRule implements RiskRule {
  category = 'R1' as const;
  matches(c: RiskContext) {
    return c.lops || c.pad;
  }
}
export class VeryLowRiskRule implements RiskRule {
  category = 'R0' as const;
  matches() {
    return true;
  }
}

/** Domain service: no dependency on Nest, HTTP or the database. No additive score, no ML. */
export class RiskEngine {
  constructor(
    private readonly rules: readonly RiskRule[] = [
      new ActiveDiseaseRule(),
      new IncompleteDataRule(),
      new HighRiskRule(),
      new ModerateRiskRule(),
      new LowRiskRule(),
      new VeryLowRiskRule(),
    ],
  ) {}

  evaluate(data: AssessmentInput, policy: ClinicalPolicy = DEFAULT_POLICY): RiskResult {
    const alarms: string[] = [],
      missing: string[] = [],
      reasons: string[] = [];
    const feet = [
      ['left', 'Pie izquierdo'],
      ['right', 'Pie derecho'],
    ] as const;
    const sensation = (foot: Foot, side: string): Finding => {
      const required = ['hallux', 'metatarsal1', 'metatarsal5'];
      if (
        foot.sensoryMethod === 'monofilament' &&
        foot.sensorySites.length === 3 &&
        required.every((s) => foot.sensorySites.some((v) => v.site === s))
      ) {
        return foot.sensorySites.some((s) => s.correctResponses < 2) ? 'yes' : 'no';
      }
      if (foot.sensoryMethod === 'ipswich') {
        const sites = [...data.left.sensorySites, ...data.right.sensorySites];
        const ipswichSites = ['toe1', 'toe3', 'toe5'];
        if (
          data.left.sensoryMethod === 'ipswich' &&
          data.right.sensoryMethod === 'ipswich' &&
          [data.left, data.right].every(
            (f) =>
              f.sensorySites.length === 3 &&
              ipswichSites.every((s) => f.sensorySites.some((v) => v.site === s)),
          ) &&
          sites.every((s) => s.correctResponses <= 1)
        ) {
          return sites.filter((s) => s.correctResponses === 0).length >= 2 ? 'yes' : 'no';
        }
      }
      missing.push(`${side}: prueba sensitiva completa y estandarizada`);
      return 'not_assessed';
    };
    const senses: Finding[] = [];
    for (const [key, side] of feet) {
      const foot = data[key];
      for (const [field, label] of Object.entries(alarmLabels)) {
        const value = foot[field as keyof typeof alarmLabels];
        if (value === 'yes') alarms.push(`${side}: ${label.toLowerCase()}`);
        else if (!known(value)) missing.push(`${side}: ${label}`);
      }
      if (foot.restPain === 'yes' && (foot.coldFoot === 'yes' || foot.colorChange === 'yes'))
        alarms.push(`${side}: dolor en reposo con cambio de color o pie frío`);
      const sensory = sensation(foot, side);
      senses.push(sensory);
      if (sensory === 'yes')
        reasons.push(
          `${side}: pérdida de sensibilidad protectora${foot.sensoryMethod === 'ipswich' ? ' probable por Ipswich bilateral' : ' por monofilamento de 10 g'}`,
        );
      if (foot.pad === 'yes') reasons.push(`${side}: enfermedad arterial periférica documentada`);
      if (!known(foot.pad)) missing.push(`${side}: estado de enfermedad arterial periférica`);
      if (!known(foot.deformity)) missing.push(`${side}: deformidad`);
      if (foot.deformity === 'yes') reasons.push(`${side}: deformidad clínicamente relevante`);
      const suspicious =
        foot.vascularScreen === 'abnormal' ||
        foot.dorsalisPedisPulse === 'absent' ||
        foot.posteriorTibialPulse === 'absent' ||
        foot.claudication === 'yes' ||
        foot.restPain === 'yes' ||
        foot.colorChange === 'yes' ||
        foot.coldFoot === 'yes';
      const incomplete =
        foot.vascularScreen === 'incomplete' ||
        foot.dorsalisPedisPulse === 'not_assessed' ||
        foot.posteriorTibialPulse === 'not_assessed' ||
        [foot.claudication, foot.restPain, foot.colorChange, foot.coldFoot].some((v) => !known(v));
      if (foot.pad !== 'yes' && (suspicious || incomplete))
        missing.push(
          `${side}: completar o confirmar evaluación vascular; el tamizaje básico no descarta EAP`,
        );
    }
    for (const [key, label] of Object.entries(historyLabels)) {
      const value = data.history[key as keyof typeof historyLabels];
      if (!known(value)) missing.push(label);
      if (value === 'yes') reasons.push(label);
    }
    const lops = senses.includes('yes'),
      pad = feet.some(([key]) => data[key].pad === 'yes');
    const deformity = feet.some(([key]) => data[key].deformity === 'yes');
    const context: RiskContext = {
      data,
      alarms,
      missing,
      lops,
      pad,
      combination: (lops && pad) || ((lops || pad) && deformity),
      majorHistory: [
        data.history.previousUlcer,
        data.history.amputation,
        data.history.endStageRenalDisease,
      ].includes('yes'),
      reasons,
    };
    const category = this.rules.find((rule) => rule.matches(context))?.category ?? 'INCOMPLETE';
    const labels: Record<RiskCategory, string> = {
      R0: 'Riesgo muy bajo',
      R1: 'Riesgo bajo',
      R2: 'Riesgo moderado',
      R3: 'Riesgo alto',
      ACTIVE: 'Enfermedad activa · atención urgente',
      INCOMPLETE: 'Valoración incompleta · sin clasificación definitiva',
    };
    const priority: Record<RiskCategory, RiskResult['priority']> = {
      R0: 'routine',
      R1: 'reinforced',
      R2: 'priority',
      R3: 'priority',
      ACTIVE: 'urgent',
      INCOMPLETE: 'incomplete',
    };
    const recommendations =
      category === 'ACTIVE'
        ? [
            'Activar atención presencial urgente y la ruta institucional. No esperar un control preventivo programado.',
            policy.referralRoute,
          ]
        : category === 'INCOMPLETE'
          ? [
              'Completar los datos y pruebas esenciales antes de asignar un riesgo preventivo.',
              'Ante hallazgos circulatorios anormales, solicitar evaluación objetiva según ruta institucional.',
            ]
          : [
              'Reforzar inspección diaria, higiene, secado interdigital y revisión del calzado.',
              ...(category === 'R2' || category === 'R3'
                ? [
                    'Orientar atención integrada por equipo entrenado y prevención de lesiones o recurrencia.',
                    policy.referralRoute,
                  ]
                : []),
            ];
    const alternativeTest = feet.some(([key]) => data[key].sensoryMethod === 'ipswich');
    if (alternativeTest && category !== 'ACTIVE')
      recommendations.unshift(
        'Ipswich es una alternativa de tamizaje: confirmar los hallazgos con equipo cuando esté disponible.',
      );
    if (feet.some(([key]) => data[key].preulcerativeLesion === 'yes'))
      recommendations.unshift(
        'Lesión preulcerativa: valoración y cuidado profesional prioritarios.',
      );
    const restPain = feet.some(([key]) => data[key].restPain === 'yes');
    if (restPain && category !== 'ACTIVE')
      recommendations.unshift(
        'Dolor en reposo: orientar valoración vascular prioritaria según la ruta institucional.',
      );
    const priorityFinding =
      restPain || feet.some(([key]) => data[key].preulcerativeLesion === 'yes');
    return {
      category,
      label: labels[category],
      priority:
        category === 'ACTIVE' ? 'urgent' : priorityFinding ? 'priority' : priority[category],
      reasons:
        category === 'ACTIVE'
          ? alarms
          : reasons.length
            ? reasons
            : category === 'INCOMPLETE'
              ? ['Faltan datos esenciales para establecer los factores de riesgo.']
              : [
                  'Sin pérdida de sensibilidad protectora ni EAP documentadas, con evaluación completa.',
                ],
      missing: [...new Set(missing)],
      recommendations,
      followUp:
        category === 'ACTIVE'
          ? 'Atención presencial urgente'
          : category === 'INCOMPLETE'
            ? 'Completar valoración'
            : priorityFinding
              ? `Atender el hallazgo prioritario. Seguimiento preventivo: ${policy.followUp[category]}`
              : policy.followUp[category],
      algorithmVersion: ALGORITHM_VERSION,
      source: SOURCE,
      provisional: category === 'INCOMPLETE' || (alternativeTest && category !== 'ACTIVE'),
      sensation: { left: senses[0], right: senses[1] },
    };
  }
}
