import {
  Activity,
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Footprints,
  Plus,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Dashboard as DashboardData, Patient } from '@paso/contracts';
import { useAuth } from '../auth/AuthContext';
import { useResource, date } from '../lib/hooks';
import {
  ClinicalNotice,
  ErrorBox,
  Loading,
  PageHeader,
  RiskBadge,
  TextLink,
} from '../components/ui';
export function Dashboard() {
  const { user } = useAuth();
  const { data, error, loading } = useResource<DashboardData>('/dashboard');
  const { data: patients } = useResource<Patient[]>('/patients');
  if (loading) return <Loading />;
  const total = data?.assessments ?? 0;
  return (
    <>
      <PageHeader
        eyebrow="PANORAMA DEL CUIDADO"
        title={`Hola, ${user?.name.split(' · ')[0]}.`}
        description="Cada valoración es una oportunidad para prevenir."
        action={
          user?.role === 'nurse' ? (
            <Link className="button primary" to="/assessments/new">
              <Plus size={18} />
              Nueva valoración
            </Link>
          ) : (
            <Link className="button primary" to="/assessments">
              <ClipboardCheck size={18} />
              Revisar valoraciones
            </Link>
          )
        }
      />
      <ErrorBox message={error} />
      <section className="welcome-banner">
        <div>
          <span className="eyebrow">VALORACIÓN INTEGRAL DEL PIE</span>
          <h2>
            Un paso a tiempo,
            <br />
            un cuidado mejor.
          </h2>
          <p>
            {user?.role === 'nurse'
              ? 'Una guía estructurada para observar, registrar'
              : 'Valoraciones e imágenes para revisar'}
            <br className="desktop-break" /> y acompañar a cada paciente.
          </p>
          <Link to={user?.role === 'nurse' ? '/directory' : '/assessments'}>
            {user?.role === 'nurse'
              ? 'Consultar prevención y seguimiento'
              : 'Abrir revisión clínica'}{' '}
            <ArrowRight size={17} />
          </Link>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <div className="welcome-orbit orbit-one" />
          <div className="welcome-orbit orbit-two" />
          <div className="footprint-circle">
            <Footprints size={77} strokeWidth={1.25} />
          </div>
          <span className="art-label label-one">
            <ShieldAlert size={15} />
            Prevención
          </span>
          <span className="art-label label-two">
            <Activity size={15} />
            Cuidado integral
          </span>
        </div>
        <div className="banner-tag">ENFERMERÍA + MEDICINA</div>
      </section>
      <section className="stats-grid" aria-label="Indicadores">
        {[
          {
            label: 'Pacientes registrados',
            value: data?.patients ?? 0,
            icon: Users,
            color: 'green',
            note: 'En el prototipo',
          },
          {
            label: 'Valoraciones realizadas',
            value: total,
            icon: ClipboardList,
            color: 'blue',
            note: 'Registro acumulado',
          },
          {
            label: 'Por revisar',
            value: data?.pendingReviews ?? 0,
            icon: ClipboardCheck,
            color: 'orange',
            note: 'Validación de especialista',
          },
          {
            label: 'Enfermedad activa',
            value: data?.activeAlerts ?? 0,
            icon: ShieldAlert,
            color: 'rose',
            note: 'Requiere ruta presencial',
          },
        ].map(({ label, value, icon: Icon, color, note }) => (
          <article className="stat-card" key={label}>
            <div className="stat-top">
              <span>{label}</span>
              <span className={`stat-icon ${color}`}>
                <Icon size={19} />
              </span>
            </div>
            <strong>{String(value).padStart(2, '0')}</strong>
            <small>{note}</small>
          </article>
        ))}
      </section>
      <div className="dashboard-grid">
        <section className="panel recent-panel">
          <header className="panel-header">
            <div>
              <h2>Valoraciones recientes</h2>
              <p>El cuidado de tus pacientes, en un solo lugar.</p>
            </div>
            <TextLink to="/assessments">Ver todas</TextLink>
          </header>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Paciente</th>
                  <th>Fecha</th>
                  <th>Resultado</th>
                  <th aria-label="Abrir" />
                </tr>
              </thead>
              <tbody>
                {data?.recent.map((a) => {
                  const p = patients?.find((p) => p.id === a.patientId);
                  return (
                    <tr key={a.id}>
                      <td>
                        <Link className="patient-cell" to={`/assessments/${a.id}`}>
                          <span className="initials">
                            {p?.name
                              .split(' ')
                              .slice(0, 2)
                              .map((s) => s[0])
                              .join('')}
                          </span>
                          <span>
                            <strong>{p?.name ?? 'Paciente'}</strong>
                            <small>
                              {p?.document} · {p?.municipality}
                            </small>
                          </span>
                        </Link>
                      </td>
                      <td className="date-cell">{date(a.createdAt)}</td>
                      <td>
                        <RiskBadge category={a.result.category} />
                      </td>
                      <td>
                        <Link
                          className="table-open"
                          aria-label={`Abrir valoración de ${p?.name}`}
                          to={`/assessments/${a.id}`}
                        >
                          <ChevronRight size={17} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!total && <p className="empty">Registra la primera valoración para comenzar.</p>}
        </section>
        <aside className="dashboard-side">
          <section className="panel risk-panel">
            <header>
              <h2>Distribución de resultados</h2>
              <p>Todas las valoraciones registradas</p>
            </header>
            <div className="distribution-bars">
              {(
                [
                  ['R0', 'Muy bajo'],
                  ['R1', 'Bajo'],
                  ['R2', 'Moderado'],
                  ['R3', 'Alto'],
                  ['ACTIVE', 'Activa'],
                  ['INCOMPLETE', 'Incompleta'],
                ] as const
              ).map(([category, label]) => (
                <div className="distribution-row" key={category}>
                  <span>{label}</span>
                  <div className="bar-track">
                    <div
                      className={`bar-fill fill-${category}`}
                      style={{
                        width: `${total ? ((data?.distribution[category] ?? 0) / total) * 100 : 0}%`,
                      }}
                    />
                  </div>
                  <strong>{data?.distribution[category] ?? 0}</strong>
                </div>
              ))}
            </div>
            <small>
              Estratificación preventiva IWGDF 0–3.
              <br />
              Enfermedad activa e incompleta se muestran aparte.
            </small>
          </section>
          {user?.role === 'nurse' && (
            <Link to="/directory" className="resource-callout">
              <span className="resource-icon">
                <BookOpen size={21} />
              </span>
              <div>
                <strong>La evidencia, a la mano</strong>
                <p>Prevención, cuidados y seguimiento.</p>
              </div>
              <ArrowRight size={18} />
            </Link>
          )}
        </aside>
      </div>
      <ClinicalNotice />
    </>
  );
}
