import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Save, ShieldAlert, ClipboardList, ScanEye, Fingerprint, HeartPulse, Footprints } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  emptyAssessment,
  findingLabels,
  type Assessment,
  type AssessmentInput,
  type Finding,
  type Foot,
  type Patient,
  type RiskResult,
} from '@paso/contracts';
import { useAuth } from '../auth/AuthContext';
import { api, send } from '../lib/api';
import { useResource } from '../lib/hooks';
import { clearEncrypted, readEncrypted, writeEncrypted } from '../lib/offline';
import { ClinicalNotice, ErrorBox, PageHeader } from '../components/ui';
import { PhotoAttachments } from '../components/PhotoAttachments';
import { CONSENT_TEXT, PHOTO_CONSENT_TEXT, CONSENT_VERSION } from '@paso/contracts';
import { Modal } from '../components/ui';
import { ResultPanel } from './Assessments';
import { AssessmentHelp } from '../components/AssessmentHelp';
import { AssessmentGuide } from '../components/AssessmentGuide';
import '../assessment-experience.css';
import type { Matrix } from '../lib/clinical-content';
import type { Article } from '@paso/contracts';

const steps = [
  'Paciente y antecedentes',
  'Señales de alarma',
  'Valoración dermatológica',
  'Sensibilidad protectora',
  'Valoración circulatoria',
  'Valoración musculoesquelética',
  'Resultado y registro',
];
const stageExperience = [
  { id: 'history', label: 'Conocer a la persona', icon: ClipboardList },
  { id: 'alarm', label: 'Reconocer señales de alarma', icon: ShieldAlert },
  { id: 'skin', label: 'Observar piel y uñas', icon: ScanEye },
  { id: 'sensation', label: 'Aplicar la técnica con precisión', icon: Fingerprint },
  { id: 'circulation', label: 'Observar circulación y pulsos', icon: HeartPulse },
  { id: 'movement', label: 'Revisar apoyo, movilidad y calzado', icon: Footprints },
];
const alarmFields = [
  ['activeUlcer', 'Úlcera o herida activa'],
  ['infection', 'Signos clínicos de infección'],
  ['gangrene', 'Gangrena o necrosis'],
  ['suspectedCharcot', 'Sospecha de Charcot activo'],
  ['severeIschemia', 'Sospecha de isquemia grave'],
] as const;
const dermFields = [
  ['drySkin', 'Piel seca'],
  ['callus', 'Callosidades'],
  ['fissures', 'Fisuras'],
  ['nailChanges', 'Alteraciones de las uñas'],
  ['preulcerativeLesion', 'Lesión preulcerativa'],
] as const;
const muscFields = [
  ['deformity', 'Deformidad clínicamente relevante'],
  ['limitedMobility', 'Movilidad articular limitada'],
  ['gaitAlteration', 'Alteración de la marcha'],
  ['footwearProblem', 'Problemas de ajuste del calzado'],
] as const;
function FindingField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Finding;
  onChange: (v: Finding) => void;
}) {
  return (
    <label className="finding-field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as Finding)}>
        {Object.entries(findingLabels).map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
export function AssessmentWizard() {
  const { user, workspace, homeWorkspaceId } = useAuth();
  const draftOwner = user && workspace ? user.id + ':' + workspace.id : null;
  const legacyDraftOwner = user && workspace && workspace.id === homeWorkspaceId ? user.id : null;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { data: patients } = useResource<Patient[]>('/patients');
  const helpMatrix = useResource<Matrix>('/content/matrix');
  const helpArticles = useResource<Article[]>('/content/articles');
  const [form, setForm] = useState<AssessmentInput>(() => ({
    ...emptyAssessment(params.get('patientId') ?? ''),
    clientRequestId: crypto.randomUUID(),
  }));
  const [step, setStep] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [result, setResult] = useState<RiskResult | null>(null),
    [draftStatus, setDraftStatus] = useState(''),
    [savedDraft, setSavedDraft] = useState<AssessmentInput | null>(null);
  const [confirmConsent, setConfirmConsent] = useState(false),
    [accepted, setAccepted] = useState(false),
    [photosAccepted, setPhotosAccepted] = useState(false),
    [photoBusy, setPhotoBusy] = useState(false);
  const ready = useRef(false);
  const stage = stageExperience[step];
  const StageIcon = stage?.icon;
  const HelpComponent = step < 6 ? AssessmentGuide : AssessmentHelp;
  useEffect(() => {
    if (!draftOwner) return;
    let mounted = true;
    ready.current = false;
    async function loadDraft(owner: string) {
      let draft = await readEncrypted<AssessmentInput>(owner, 'draft');
      if (!draft && legacyDraftOwner) {
        draft = await readEncrypted<AssessmentInput>(legacyDraftOwner, 'draft');
        if (draft) {
          try {
            await writeEncrypted(owner, 'draft', draft);
            clearEncrypted(legacyDraftOwner, 'draft');
          } catch {
            // Keep the original copy if storage is full.
          }
        }
      }
      if (mounted) {
        setSavedDraft(draft);
        ready.current = true;
      }
    }
    void loadDraft(draftOwner);
    return () => { mounted = false; };
  }, [draftOwner, legacyDraftOwner]);
  useEffect(() => {
    if (!draftOwner || !ready.current) return;
    const timer = window.setTimeout(
      () =>
        void writeEncrypted(draftOwner, 'draft', form)
          .then(() => setDraftStatus('Borrador cifrado en esta sesión'))
          .catch(() => setDraftStatus('No se pudo guardar el borrador local')),
      700,
    );
    return () => clearTimeout(timer);
  }, [form, draftOwner]);
  const hasAlarm = (['left', 'right'] as const).some(
    (side) =>
      alarmFields.some(([field]) => form[side][field] === 'yes') ||
      (form[side].restPain === 'yes' &&
        (form[side].coldFoot === 'yes' || form[side].colorChange === 'yes')),
  );
  function updateFoot<K extends keyof Foot>(side: 'left' | 'right', key: K, value: Foot[K]) {
    setForm((f) => ({ ...f, [side]: { ...f[side], [key]: value } }));
    setResult(null);
  }
  async function preview() {
    if (!form.patientId) {
      setError('Selecciona un paciente para continuar.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      setResult(
        await api<RiskResult>(
          '/assessments/preview',
          send('POST', { ...form, photos: undefined, consent: undefined }),
        ),
      );
      setStep(6);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (
      !draftOwner ||
      busy ||
      photoBusy ||
      !accepted ||
      ((form.photos?.length ?? 0) > 0 && !photosAccepted)
    )
      return;
    const finalInput: AssessmentInput = {
      ...form,
      consent: { accepted: true as const, photosAccepted, version: CONSENT_VERSION },
    };
    setBusy(true);
    setError('');
    try {
      const a = await api<Assessment>('/assessments', send('POST', finalInput));
      clearEncrypted(draftOwner, 'draft');
      navigate(`/assessments/${a.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="assessment-screen" data-stage={stage?.id}>
      <Link className="back-link" to="/assessments">
        <ArrowLeft size={16} />
        Valoraciones
      </Link>
      <PageHeader
        eyebrow="GUÍA DE TAMIZAJE"
        title="Nueva valoración"
        description="Observa, registra y revisa. Un paso a la vez."
      />
      {savedDraft && (
        <div className="draft-banner">
          <span>Hay un borrador cifrado de esta sesión.</span>
          <button
            className="button small"
            onClick={() => {
              setForm(savedDraft);
              setSavedDraft(null);
              setStep(0);
            }}
          >
            Recuperar borrador
          </button>
          <button className="text-link" onClick={() => setSavedDraft(null)}>
            Comenzar de nuevo
          </button>
        </div>
      )}
      <div className="wizard-layout">
        <aside className="wizard-steps" aria-label="Pasos de la valoración">
          {steps.map((label, i) => (
            <button
              key={label}
              className={i === step ? 'current' : ''}
              aria-current={i === step ? 'step' : undefined}
              onClick={() => {
                setError('');
                if (i === 6) void preview();
                else setStep(i);
              }}
            >
              <span>{i + 1}</span>
              <div>{label}</div>
            </button>
          ))}
          <div className="wizard-help">
            <ShieldAlert size={21} />
            <p>Las señales de alarma tienen prioridad sobre la clasificación preventiva.</p>
            {step < 6 && <p className="stage-color-note">El color identifica la etapa. El nivel de riesgo se informa en el resultado.</p>}
          </div>
        </aside>
        <section
          className={`wizard-main ${hasAlarm ? 'severity-urgent' : step === 1 ? 'severity-caution' : ''}`}
        >
          <div className="wizard-progress">
            <span>
              PASO {step + 1} DE {steps.length}
            </span>
            <span>
              <Save size={13} />
              {draftStatus || 'Registro en curso'}
            </span>
          </div>
          <div className="progress-track">
            <div style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
          </div>
          <header className="wizard-section-heading">
            {StageIcon && <div className="stage-focus"><StageIcon size={18} aria-hidden="true" /><span>{stage.label}</span></div>}
            <h2>{steps[step]}</h2>
            <p>
              {
                [
                  'Selecciona una persona adulta y registra sus antecedentes. Los valores vacíos no se consideran normales.',
                  'Inspecciona ambos pies. Si encuentras una alarma, activa la ruta presencial sin esperar a terminar el formulario.',
                  'Registra los hallazgos por pie. Estos hallazgos no se suman para producir un puntaje.',
                  'Usa monofilamento de 10 g. Ipswich se registra de forma bilateral cuando no hay monofilamento.',
                  'El tamizaje básico orienta la evaluación; no confirma ni descarta por sí solo enfermedad arterial periférica.',
                  'Una deformidad clínicamente relevante es suficiente para registrar el factor.',
                  'Revisa la explicación y guarda el registro. El resultado requiere juicio clínico.',
                ][step]
              }
            </p>
          </header>
          {hasAlarm && (
            <div className="alarm-banner" role="alert">
              <ShieldAlert size={23} />
              <div>
                <strong>Se registró una señal de alarma.</strong>
                <p>
                  Activar atención presencial y la ruta institucional. No esperar un control
                  programado.
                </p>
              </div>
              {step !== 6 && (
                <button
                  className="button danger small"
                  onClick={() => void preview()}
                  disabled={busy}
                >
                  Ver y registrar alarma
                </button>
              )}
            </div>
          )}
          <HelpComponent
            key={step}
            step={step}
            matrix={helpMatrix.data}
            articles={helpArticles.data}
            loading={helpMatrix.loading || helpArticles.loading}
            error={helpMatrix.error || helpArticles.error}
            retry={() => {
              void helpMatrix.reload();
              void helpArticles.reload();
            }}
          />
          <ErrorBox message={error} />
          {step === 0 && (
            <>
              <label className="patient-selector">
                Paciente
                <select
                  required
                  value={form.patientId}
                  onChange={(e) => setForm((f) => ({ ...f, patientId: e.target.value }))}
                >
                  <option value="">Selecciona un paciente…</option>
                  {patients?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.document}
                    </option>
                  ))}
                </select>
              </label>
              <Link className="text-link" to="/patients">
                Registrar otro paciente →
              </Link>
              <div className="form-section">
                <h3>Antecedentes y autocuidado</h3>
                {(
                  [
                    ['previousUlcer', 'Antecedente de úlcera'],
                    ['amputation', 'Antecedente de amputación'],
                    ['endStageRenalDisease', 'Enfermedad renal terminal / diálisis'],
                    ['dailyInspection', 'Inspección diaria de los pies'],
                    ['caregiverSupport', 'Apoyo de un cuidador'],
                  ] as const
                ).map(([key, label]) => (
                  <FindingField
                    key={key}
                    label={label}
                    value={form.history[key]}
                    onChange={(v) =>
                      setForm((f) => ({ ...f, history: { ...f.history, [key]: v } }))
                    }
                  />
                ))}
              </div>
            </>
          )}
          {[1, 2, 5].includes(step) && (
            <div className="feet-grid">
              {(['left', 'right'] as const).map((side) => (
                <div className="foot-form" key={side}>
                  <h3>
                    <span className="foot-indicator">{side === 'left' ? 'I' : 'D'}</span>Pie{' '}
                    {side === 'left' ? 'izquierdo' : 'derecho'}
                  </h3>
                  {(step === 1 ? alarmFields : step === 2 ? dermFields : muscFields).map(
                    ([key, label]) => (
                      <FindingField
                        key={key}
                        label={label}
                        value={form[side][key]}
                        onChange={(v) => updateFoot(side, key, v)}
                      />
                    ),
                  )}
                </div>
              ))}
            </div>
          )}
          {step === 3 && (
            <>
              <div className="feet-grid">
                {(['left', 'right'] as const).map((side) => {
                  const foot = form[side];
                  const sites =
                    foot.sensoryMethod === 'ipswich'
                      ? [
                          ['toe1', 'Punta del dedo 1'],
                          ['toe3', 'Punta del dedo 3'],
                          ['toe5', 'Punta del dedo 5'],
                        ]
                      : [
                          ['hallux', 'Hallux plantar'],
                          ['metatarsal1', 'Primer metatarsiano'],
                          ['metatarsal5', 'Quinto metatarsiano'],
                        ];
                  return (
                    <div className="foot-form" key={side}>
                      <h3>Pie {side === 'left' ? 'izquierdo' : 'derecho'}</h3>
                      <label>
                        Método
                        <select
                          value={foot.sensoryMethod}
                          onChange={(e) => {
                            updateFoot(
                              side,
                              'sensoryMethod',
                              e.target.value as Foot['sensoryMethod'],
                            );
                            updateFoot(side, 'sensorySites', []);
                          }}
                        >
                          <option value="not_assessed">No evaluado</option>
                          <option value="monofilament">Monofilamento de 10 g</option>
                          <option value="ipswich">Ipswich · sin monofilamento</option>
                        </select>
                      </label>
                      {foot.sensoryMethod !== 'not_assessed' &&
                        sites.map(([site, label]) => (
                          <label className="finding-field" key={site}>
                            <span>{label}</span>
                            <select
                              value={
                                foot.sensorySites.find((s) => s.site === site)?.correctResponses ??
                                ''
                              }
                              onChange={(e) => {
                                const list = foot.sensorySites.filter((s) => s.site !== site);
                                if (e.target.value !== '')
                                  list.push({ site, correctResponses: Number(e.target.value) });
                                updateFoot(side, 'sensorySites', list);
                              }}
                            >
                              <option value="">Sin evaluar</option>
                              {(foot.sensoryMethod === 'ipswich' ? [0, 1] : [0, 1, 2, 3]).map(
                                (n) => (
                                  <option key={n} value={n}>
                                    {foot.sensoryMethod === 'ipswich'
                                      ? n
                                        ? 'Percibe'
                                        : 'No percibe'
                                      : `${n} de 3 correctas`}
                                  </option>
                                ),
                              )}
                            </select>
                          </label>
                        ))}
                    </div>
                  );
                })}
              </div>
            </>
          )}
          {step === 4 && (
            <div className="feet-grid">
              {(['left', 'right'] as const).map((side) => (
                <div className="foot-form" key={side}>
                  <h3>Pie {side === 'left' ? 'izquierdo' : 'derecho'}</h3>
                  <FindingField
                    label="EAP documentada por evaluación clínica"
                    value={form[side].pad}
                    onChange={(v) => updateFoot(side, 'pad', v)}
                  />
                  <label className="finding-field">
                    <span>Tamizaje circulatorio</span>
                    <select
                      value={form[side].vascularScreen}
                      onChange={(e) =>
                        updateFoot(side, 'vascularScreen', e.target.value as Foot['vascularScreen'])
                      }
                    >
                      <option value="incomplete">Incompleto</option>
                      <option value="normal">Sin hallazgos anormales</option>
                      <option value="abnormal">Anormal</option>
                    </select>
                  </label>
                  {(
                    [
                      ['dorsalisPedisPulse', 'Pulso pedio'],
                      ['posteriorTibialPulse', 'Pulso tibial posterior'],
                    ] as const
                  ).map(([key, label]) => (
                    <label className="finding-field" key={key}>
                      <span>{label}</span>
                      <select
                        value={form[side][key]}
                        onChange={(e) => updateFoot(side, key, e.target.value as Foot[typeof key])}
                      >
                        <option value="not_assessed">No evaluado</option>
                        <option value="present">Presente</option>
                        <option value="absent">Ausente</option>
                      </select>
                    </label>
                  ))}
                  {(
                    [
                      ['claudication', 'Claudicación'],
                      ['restPain', 'Dolor en reposo'],
                      ['colorChange', 'Cambios de color'],
                      ['coldFoot', 'Pie frío'],
                    ] as const
                  ).map(([key, label]) => (
                    <FindingField
                      key={key}
                      label={label}
                      value={form[side][key]}
                      onChange={(v) => updateFoot(side, key, v)}
                    />
                  ))}
                </div>
              ))}
            </div>
          )}
          {step === 5 && (
            <div className="form-section">
              <label>
                Observaciones generales
                <textarea
                  rows={4}
                  maxLength={3000}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Registra hallazgos adicionales y contexto de la valoración…"
                />
              </label>
            </div>
          )}
          {step === 6 &&
            (result ? (
              <ResultPanel result={result} />
            ) : (
              <div className="info-box">
                La clasificación está pendiente de cálculo por el servidor. Puedes guardar el
                registro en la cola local si no hay conexión.
              </div>
            ))}
          {step === 6 && (
            <PhotoAttachments
              photos={form.photos ?? []}
              onBusy={setPhotoBusy}
              onChange={(photos) => setForm((f) => ({ ...f, photos, consent: undefined }))}
            />
          )}
          <footer className="wizard-actions">
            <button
              className="button"
              onClick={() => {
                setStep((s) => Math.max(0, s - 1));
                setError('');
              }}
              disabled={step === 0 || busy || photoBusy}
            >
              <ArrowLeft size={16} />
              Anterior
            </button>
            {step < 5 ? (
              <button
                className="button primary"
                onClick={() => {
                  if (!form.patientId) {
                    setError('Selecciona un paciente para continuar.');
                    setStep(0);
                  } else {
                    setStep((s) => s + 1);
                    setError('');
                  }
                }}
              >
                Continuar
                <ArrowRight size={16} />
              </button>
            ) : step === 5 ? (
              <button className="button primary" disabled={busy} onClick={() => void preview()}>
                {busy ? 'Evaluando…' : 'Obtener resultado'}
                <ArrowRight size={16} />
              </button>
            ) : (
              <button
                className="button primary"
                disabled={busy || photoBusy}
                onClick={() => {
                  setAccepted(false);
                  setPhotosAccepted(false);
                  setConfirmConsent(true);
                }}
              >
                <Save size={17} />
                {busy ? 'Guardando…' : 'Finalizar valoración'}
              </button>
            )}
          </footer>
        </section>
      </div>
      {confirmConsent && (
        <Modal
          title="Autorización del paciente"
          onClose={() => {
            if (!busy) setConfirmConsent(false);
          }}
        >
          <p>
            Paciente: <strong>{patients?.find((p) => p.id === form.patientId)?.name}</strong>.
            Explica el uso de la información y registra la respuesta del paciente.
          </p>
          <ErrorBox message={error} />
          <label className="consent-check">
            <input
              type="checkbox"
              checked={accepted}
              disabled={busy}
              onChange={(e) => setAccepted(e.target.checked)}
            />
            <span>{CONSENT_TEXT}</span>
          </label>
          {!!form.photos?.length && (
            <label className="consent-check">
              <input
                type="checkbox"
                checked={photosAccepted}
                disabled={busy}
                onChange={(e) => setPhotosAccepted(e.target.checked)}
              />
              <span>{PHOTO_CONSENT_TEXT}</span>
            </label>
          )}
          <p className="muted">
            La confirmación quedará registrada por el profesional con fecha y versión del texto. Si
            no hay autorización, vuelve a la valoración; no se finalizará el registro.
          </p>
          <ErrorBox message={error} />
          <div className="modal-actions">
            <button className="button" disabled={busy} onClick={() => setConfirmConsent(false)}>
              Volver
            </button>
            <button
              className="button primary"
              disabled={busy || !accepted || (!!form.photos?.length && !photosAccepted)}
              onClick={() => void save()}
            >
              {busy ? 'Guardando…' : 'Confirmar y finalizar'}
            </button>
          </div>
        </Modal>
      )}
      <ClinicalNotice />
    </div>
  );
}
