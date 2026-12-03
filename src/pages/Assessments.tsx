import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Plus,
  Printer,
  ShieldAlert,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import type { Assessment, ClinicalPolicy, Patient, ReviewInput, RiskResult } from '@paso/contracts';
import { useAuth } from '../auth/AuthContext';
import { api, send } from '../lib/api';
import { date, useResource } from '../lib/hooks';
import {
  Modal,
  ClinicalNotice,
  Empty,
  ErrorBox,
  Loading,
  PageHeader,
  RiskBadge,
  SearchInput,
} from '../components/ui';
export function Assessments() {
  const { user } = useAuth();
  const { data, error, loading } = useResource<Assessment[]>('/assessments');
  const { data: patients } = useResource<Patient[]>('/patients');
  const [search, setSearch] = useState(''),
    [filter, setFilter] = useState('all');
  const rows =
    data?.filter(
      (a) =>
        (filter === 'all' ||
          (filter === 'pending' && !a.reviews.length) ||
          a.result.category === filter) &&
        `${patients?.find((p) => p.id === a.patientId)?.name} ${a.authorName}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    ) ?? [];
  return (
    <>
      <PageHeader
        eyebrow="VALORACIÓN Y SEGUIMIENTO"
        title={user?.role === 'specialist' ? 'Revisión clínica' : 'Valoraciones'}
        description="Hallazgos, criterios y decisiones con trazabilidad."
        action={
          user?.role === 'nurse' && (
            <Link className="button primary" to="/assessments/new">
              <Plus size={18} />
              Nueva valoración
            </Link>
          )
        }
      />
      <ErrorBox message={error} />
      <section className="panel">
        <div className="list-toolbar">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Buscar paciente o profesional"
          />
          <select
            aria-label="Filtrar valoraciones"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">Todos los resultados</option>
            <option value="pending">Pendientes de revisión</option>
            <option value="R0">R0 · Muy bajo</option>
            <option value="R1">R1 · Bajo</option>
            <option value="R2">R2 · Moderado</option>
            <option value="R3">R3 · Alto</option>
            <option value="ACTIVE">Enfermedad activa</option>
            <option value="INCOMPLETE">Incompletas</option>
          </select>
        </div>
        {loading ? (
          <Loading />
        ) : rows.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Paciente</th>
                  <th>Fecha</th>
                  <th>Clasificación</th>
                  <th>Revisión</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <Link className="patient-name" to={`/assessments/${a.id}`}>
                        {patients?.find((p) => p.id === a.patientId)?.name ?? 'Paciente'}
                      </Link>
                      <small className="cell-note">{a.authorName}</small>
                    </td>
                    <td>{date(a.createdAt)}</td>
                    <td>
                      <RiskBadge category={a.result.category} />
                    </td>
                    <td>
                      <span className={`review-state ${a.reviews.length ? 'reviewed' : ''}`}>
                        {a.reviews.length ? 'Revisada' : 'Pendiente'}
                      </span>
                    </td>
                    <td>
                      <Link className="text-link" to={`/assessments/${a.id}`}>
                        Abrir →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="Sin valoraciones para mostrar"
            description="Ajusta los filtros o inicia una nueva valoración."
          />
        )}
      </section>
    </>
  );
}
export function ResultPanel({ result }: { result: RiskResult }) {
  return (
    <section className={`result-panel result-${result.category}`}>
      <div className="result-heading">
        {result.category === 'ACTIVE' ? <ShieldAlert size={30} /> : <ClipboardCheck size={30} />}
        <div>
          <div className="eyebrow">RESULTADO DE APOYO CLÍNICO</div>
          <h2>{result.label}</h2>
          <RiskBadge category={result.category} />
        </div>
      </div>
      <div className="result-body">
        <div>
          <h3>Hallazgos que explican el resultado</h3>
          <ul>
            {result.reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
          {!!result.missing.length && (
            <>
              <h3>Datos por completar</h3>
              <ul>
                {result.missing.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div>
          <h3>Orientación de cuidado</h3>
          <ul>
            {result.recommendations.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
          <div className="follow-up">
            <strong>Seguimiento orientativo</strong>
            <span>{result.followUp}</span>
          </div>
        </div>
      </div>
      <footer>
        <span>Algoritmo {result.algorithmVersion}</span>

      </footer>
    </section>
  );
}
export function AssessmentDetail() {
  const [photoView, setPhotoView] = useState<string | null>(null);
  const { id } = useParams();
  const { user } = useAuth();
  const {
    data: assessment,
    error,
    loading,
    reload,
  } = useResource<Assessment>(`/assessments/${id}`);
  const { data: patients } = useResource<Patient[]>('/patients');
  const [decision, setDecision] = useState<ReviewInput['decision']>('agree'),
    [observations, setObservations] = useState(''),
    [busy, setBusy] = useState(false),
    [reviewError, setReviewError] = useState('');
  async function review(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setReviewError('');
    try {
      await api(`/assessments/${id}/reviews`, send('POST', { decision, observations }));
      setObservations('');
      await reload();
    } catch (e) {
      setReviewError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <Loading />;
  if (!assessment) return <ErrorBox message={error} />;
  const patient = patients?.find((p) => p.id === assessment.patientId);
  const labels: Record<string, string> = {
    yes: 'Sí',
    no: 'No',
    unknown: 'No sabe',
    not_assessed: 'No evaluado',
    unavailable: 'No disponible',
    normal: 'Normal',
    abnormal: 'Anormal',
    incomplete: 'Incompleto',
    present: 'Presente',
    absent: 'Ausente',
    monofilament: 'Monofilamento',
    ipswich: 'Ipswich',
  };
  const fields: Record<string, string> = {
    activeUlcer: 'Herida / úlcera activa',
    infection: 'Signos de infección',
    gangrene: 'Gangrena',
    suspectedCharcot: 'Sospecha de Charcot',
    severeIschemia: 'Isquemia grave',
    drySkin: 'Piel seca',
    callus: 'Callosidad',
    fissures: 'Fisuras',
    nailChanges: 'Cambios ungueales',
    preulcerativeLesion: 'Lesión preulcerativa',
    pad: 'EAP documentada',
    vascularScreen: 'Tamizaje circulatorio',
    dorsalisPedisPulse: 'Pulso pedio',
    posteriorTibialPulse: 'Pulso tibial posterior',
    claudication: 'Claudicación',
    restPain: 'Dolor en reposo',
    coldFoot: 'Pie frío',
    colorChange: 'Cambio de color',
    deformity: 'Deformidad',
    limitedMobility: 'Movilidad limitada',
    gaitAlteration: 'Marcha alterada',
    footwearProblem: 'Problemas de calzado',
  };
  return (
    <>
      <Link className="back-link" to="/assessments">
        <ArrowLeft size={16} />
        Valoraciones
      </Link>
      <PageHeader
        eyebrow="REGISTRO CLÍNICO"
        title={patient?.name ?? 'Valoración'}
        description={`${date(assessment.createdAt)} · ${assessment.authorName} · Política v${assessment.policyVersion}`}
        action={
          <button className="button" onClick={() => window.print()}>
            <Printer size={17} />
            Imprimir
          </button>
        }
      />
      <ResultPanel result={assessment.result} />
      {!!assessment.photos?.length && (
        <section className="panel padded photo-section">
          <h2>Fotografías adjuntas</h2>
          <div className="photo-grid">
            {assessment.photos.map((p, i) => (
              <article key={p.id}>
                <button
                  className="photo-open"
                  onClick={() => setPhotoView(p.dataUrl)}
                  aria-label={'Ampliar fotografía ' + (i + 1)}
                >
                  <img src={p.dataUrl} alt={p.caption || 'Fotografía de la valoración'} />
                </button>
                <strong>
                  {p.side === 'left'
                    ? 'Pie izquierdo'
                    : p.side === 'right'
                      ? 'Pie derecho'
                      : 'Ambos pies'}
                </strong>
                <p>{p.caption}</p>
              </article>
            ))}
          </div>
        </section>
      )}
      {assessment.consentReceipt && (
        <section className="panel padded consent-receipt">
          <h3>Autorización registrada</h3>
          <p>{assessment.consentReceipt.text}</p>
          {assessment.consentReceipt.photoText && <p>{assessment.consentReceipt.photoText}</p>}
          <small>
            Confirmada por {assessment.consentReceipt.recordedBy} ·{' '}
            {date(assessment.consentReceipt.recordedAt)} · {assessment.consent?.version}
          </small>
        </section>
      )}
      {photoView && (
        <Modal title="Fotografía de la valoración" onClose={() => setPhotoView(null)}>
          <img
            className="photo-expanded"
            src={photoView}
            alt="Fotografía ampliada de la valoración"
          />
        </Modal>
      )}
      <div className="detail-grid">
        <section className="panel padded">
          <h2>Hallazgos por pie</h2>
          <details>
            <summary>Consultar registro de la valoración</summary>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Hallazgo</th>
                    <th>Izquierdo</th>
                    <th>Derecho</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(fields).map(([key, label]) => (
                    <tr key={key}>
                      <td>{label}</td>
                      <td>
                        {labels[String(assessment.left[key as keyof typeof assessment.left])] ??
                          '—'}
                      </td>
                      <td>
                        {labels[String(assessment.right[key as keyof typeof assessment.right])] ??
                          '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h3>Pruebas sensitivas registradas</h3>
            {(['left', 'right'] as const).map((key) => (
              <div className="sensory-record" key={key}>
                <strong>
                  {key === 'left' ? 'Izquierdo' : 'Derecho'} ·{' '}
                  {labels[assessment[key].sensoryMethod]}
                </strong>
                <p>
                  {assessment[key].sensorySites
                    .map((s) => `${s.site}: ${s.correctResponses} respuestas correctas`)
                    .join(' / ') || 'No se registraron sitios.'}
                </p>
                {assessment[key].notes && <p>Observaciones del pie: {assessment[key].notes}</p>}
              </div>
            ))}
          </details>
          <h3>Antecedentes</h3>
          <p>
            Úlcera previa: {labels[assessment.history.previousUlcer]} · Amputación:{' '}
            {labels[assessment.history.amputation]} · Enfermedad renal terminal:{' '}
            {labels[assessment.history.endStageRenalDisease]}
          </p>
          <h3>Autocuidado</h3>
          <p>
            Inspección diaria: {labels[assessment.history.dailyInspection]} · Apoyo del cuidador:{' '}
            {labels[assessment.history.caregiverSupport]}
          </p>
          {assessment.notes && (
            <>
              <h3>Observaciones de enfermería</h3>
              <p className="pre-wrap">{assessment.notes}</p>
            </>
          )}
        </section>
        <section className="panel padded">
          <div className="section-icon">
            <ClipboardCheck size={21} />
          </div>
          <h2>Revisión del especialista</h2>
          {assessment.reviews.length ? (
            assessment.reviews.map((r) => (
              <div className="review-entry" key={r.id}>
                <span className="badge review-badge">
                  <CheckCircle2 size={13} />
                  {r.decision === 'agree'
                    ? 'Clasificación validada'
                    : r.decision === 'refer'
                      ? 'Orienta remisión'
                      : 'Discrepancia registrada'}
                </span>
                <p className="pre-wrap">{r.observations}</p>
                <small>
                  {r.userName} · {date(r.createdAt)}
                </small>
              </div>
            ))
          ) : (
            <p className="muted">Esta valoración está pendiente de revisión.</p>
          )}
          {user?.role === 'specialist' && (
            <form className="review-form" onSubmit={review}>
              <label>
                Decisión clínica
                <select
                  value={decision}
                  onChange={(e) => setDecision(e.target.value as ReviewInput['decision'])}
                >
                  <option value="agree">Validar clasificación</option>
                  <option value="refer">Orientar remisión</option>
                  <option value="disagree">Registrar discrepancia</option>
                </select>
              </label>
              <label>
                Observaciones clínicas
                <textarea
                  required
                  minLength={8}
                  maxLength={3000}
                  rows={4}
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  placeholder="Describe el criterio clínico y la conducta…"
                />
              </label>
              <ErrorBox message={reviewError} />
              <button className="button primary" disabled={busy}>
                {busy ? 'Guardando…' : 'Registrar revisión'}
              </button>
            </form>
          )}
        </section>
      </div>
      <ClinicalNotice />
    </>
  );
}
