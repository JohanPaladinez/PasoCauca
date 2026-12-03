import { describe, expect, it } from 'vitest';
import type { AssessmentInput, Finding } from '@paso/contracts';
import { RiskEngine } from '../../shared/risk-engine';
import { normalAssessment } from './fixtures';
const engine = new RiskEngine();
const lops = (a: AssessmentInput) => {
  a.left.sensorySites[0].correctResponses = 1;
};
describe('Estratificación preventiva IWGDF según matriz aportada', () => {
  it.each([
    ['sin factores', 'R0', (_: AssessmentInput) => {}],
    ['monofilamento alterado', 'R1', lops],
    [
      'EAP documentada',
      'R1',
      (a: AssessmentInput) => {
        a.right.pad = 'yes';
      },
    ],
    [
      'deformidad aislada',
      'R0',
      (a: AssessmentInput) => {
        a.left.deformity = 'yes';
      },
    ],
    [
      'antecedente aislado',
      'R0',
      (a: AssessmentInput) => {
        a.history.previousUlcer = 'yes';
      },
    ],
    [
      'sensibilidad + EAP',
      'R2',
      (a: AssessmentInput) => {
        lops(a);
        a.right.pad = 'yes';
      },
    ],
    [
      'sensibilidad + una deformidad',
      'R2',
      (a: AssessmentInput) => {
        lops(a);
        a.left.deformity = 'yes';
      },
    ],
    [
      'EAP + deformidad',
      'R2',
      (a: AssessmentInput) => {
        a.left.pad = 'yes';
        a.right.deformity = 'yes';
      },
    ],
    [
      'sensibilidad + úlcera previa',
      'R3',
      (a: AssessmentInput) => {
        lops(a);
        a.history.previousUlcer = 'yes';
      },
    ],
    [
      'EAP + amputación',
      'R3',
      (a: AssessmentInput) => {
        a.right.pad = 'yes';
        a.history.amputation = 'yes';
      },
    ],
    [
      'sensibilidad + renal terminal',
      'R3',
      (a: AssessmentInput) => {
        lops(a);
        a.history.endStageRenalDisease = 'yes';
      },
    ],
    [
      'antecedente prevalece sobre moderado',
      'R3',
      (a: AssessmentInput) => {
        lops(a);
        a.left.deformity = 'yes';
        a.history.amputation = 'yes';
      },
    ],
    [
      'dermatología no suma puntos',
      'R0',
      (a: AssessmentInput) => {
        for (const side of ['left', 'right'] as const) {
          a[side].drySkin = 'yes';
          a[side].callus = 'yes';
          a[side].fissures = 'yes';
          a[side].nailChanges = 'yes';
        }
      },
    ],
  ])('%s → %s', (_name, expected, modify) => {
    const a = normalAssessment();
    (modify as (a: AssessmentInput) => void)(a);
    expect(engine.evaluate(a).category).toBe(expected);
  });
});
describe('Reglas de seguridad', () => {
  for (const side of ['left', 'right'] as const)
    for (const field of [
      'activeUlcer',
      'infection',
      'gangrene',
      'suspectedCharcot',
      'severeIschemia',
    ] as const) {
      it(`${side}.${field} prevalece sobre factores normales e incompletos`, () => {
        const a = normalAssessment();
        a[side][field] = 'yes';
        a.history.amputation = 'unknown';
        a.left.sensorySites = [];
        const result = engine.evaluate(a);
        expect(result.category).toBe('ACTIVE');
        expect(result.priority).toBe('urgent');
        expect(result.reasons.length).toBeGreaterThan(0);
      });
      it(`${side}.${field} no evaluado impide cerrar riesgo preventivo`, () => {
        const a = normalAssessment();
        a[side][field] = 'not_assessed';
        expect(engine.evaluate(a).category).toBe('INCOMPLETE');
      });
    }
  it.each(['unknown', 'not_assessed', 'unavailable'] as Finding[])(
    'no convierte %s en normal',
    (status) => {
      const a = normalAssessment();
      a.history.previousUlcer = status;
      const result = engine.evaluate(a);
      expect(result.category).toBe('INCOMPLETE');
      expect(result.provisional).toBe(true);
    },
  );
  it('un tamizaje vascular anormal sin EAP confirmada no genera riesgo cero', () => {
    const a = normalAssessment();
    a.left.vascularScreen = 'abnormal';
    expect(engine.evaluate(a).category).toBe('INCOMPLETE');
  });
  it('pulsos palpables con claudicación no equivalen a circulación normal', () => {
    const a = normalAssessment();
    a.left.claudication = 'yes';
    expect(engine.evaluate(a).category).toBe('INCOMPLETE');
  });
  it('dolor en reposo y pie frío activan ruta urgente', () => {
    const a = normalAssessment();
    a.right.restPain = 'yes';
    a.right.coldFoot = 'yes';
    expect(engine.evaluate(a).category).toBe('ACTIVE');
  });
  it('un pulso ausente no confirma EAP automáticamente', () => {
    const a = normalAssessment();
    a.right.dorsalisPedisPulse = 'absent';
    const result = engine.evaluate(a);
    expect(result.category).toBe('INCOMPLETE');
    expect(result.sensation.right).toBe('no');
  });
  it('lesión preulcerativa genera orientación prioritaria sin sumar puntos', () => {
    const a = normalAssessment();
    a.left.preulcerativeLesion = 'yes';
    const r = engine.evaluate(a);
    expect(r.category).toBe('R0');
    expect(r.priority).toBe('priority');
    expect(r.followUp).toMatch(/prioritario/);
    expect(r.recommendations[0]).toMatch(/prioritarios/);
  });
  it('dolor en reposo con EAP documentada mantiene atención vascular prioritaria', () => {
    const a = normalAssessment();
    a.left.pad = 'yes';
    a.left.restPain = 'yes';
    const result = engine.evaluate(a);
    expect(result.category).toBe('R1');
    expect(result.priority).toBe('priority');
    expect(result.recommendations[0]).toMatch(/vascular prioritaria/);
  });
});
describe('Pruebas objetivas de sensibilidad', () => {
  it.each([
    [0, 'R1'],
    [1, 'R1'],
    [2, 'R0'],
    [3, 'R0'],
  ])('monofilamento: %s de tres respuestas → %s', (count, category) => {
    const a = normalAssessment();
    a.left.sensorySites[0].correctResponses = count as number;
    const result = engine.evaluate(a);
    expect(result.category).toBe(category);
    expect(result.provisional).toBe(false);
  });
  it('tres registros del mismo sitio no son una prueba completa', () => {
    const a = normalAssessment();
    a.left.sensorySites = a.left.sensorySites.map((s) => ({ ...s, site: 'hallux' }));
    expect(engine.evaluate(a).category).toBe('INCOMPLETE');
  });
  it('monofilamento incompleto no se declara normal', () => {
    const a = normalAssessment();
    a.left.sensorySites.pop();
    expect(engine.evaluate(a).category).toBe('INCOMPLETE');
  });
  it.each([
    [0, 'R0'],
    [1, 'R0'],
    [2, 'R1'],
    [6, 'R1'],
  ])('Ipswich: %s sitios no percibidos → %s', (missed, category) => {
    const a = normalAssessment();
    let index = 0;
    for (const side of ['left', 'right'] as const) {
      a[side].sensoryMethod = 'ipswich';
      a[side].sensorySites = ['toe1', 'toe3', 'toe5'].map((site) => ({
        site,
        correctResponses: index++ < (missed as number) ? 0 : 1,
      }));
    }
    const result = engine.evaluate(a);
    expect(result.category).toBe(category);
    expect(result.provisional).toBe(true);
  });
  it('Ipswich unilateral queda incompleto', () => {
    const a = normalAssessment();
    a.left.sensoryMethod = 'ipswich';
    a.left.sensorySites = ['toe1', 'toe3', 'toe5'].map((site) => ({ site, correctResponses: 1 }));
    expect(engine.evaluate(a).category).toBe('INCOMPLETE');
  });
});
