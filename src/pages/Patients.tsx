import { useState, type FormEvent } from 'react';
import { ArrowLeft, ClipboardList, MapPin, Plus } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import type { Assessment, Patient, PatientInput } from '@paso/contracts';
import { useAuth } from '../auth/AuthContext';
import { api, send } from '../lib/api';
import { age, date, useResource } from '../lib/hooks';
import {
  Empty,
  ErrorBox,
  Loading,
  Modal,
  PageHeader,
  RiskBadge,
  SearchInput,
} from '../components/ui';
export function Patients() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useResource<Patient[]>('/patients');
  const [search, setSearch] = useState(''),
    [show, setShow] = useState(false);
  const rows =
    data?.filter((p) =>
      `${p.name} ${p.document} ${p.municipality}`
        .toLocaleLowerCase()
        .includes(search.toLocaleLowerCase()),
    ) ?? [];
  return (
    <>
      <PageHeader
        eyebrow="REGISTRO Y SEGUIMIENTO"
        title="Pacientes"
        description="Una historia de cuidado para cada persona."
        action={
          user?.role === 'nurse' && (
            <button className="button primary" onClick={() => setShow(true)}>
              <Plus size={18} />
              Registrar paciente
            </button>
          )
        }
      />
      <ErrorBox message={error} />
      <section className="panel">
        <div className="list-toolbar">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Buscar por nombre, documento o municipio"
          />
          <span className="muted">{rows.length} pacientes</span>
        </div>
        {loading ? (
          <Loading />
        ) : rows.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Paciente</th>
                  <th>Documento</th>
                  <th>Edad</th>
                  <th>Municipio</th>
                  <th>Diabetes</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link to={`/patients/${p.id}`} className="patient-name">
                        {p.name}
                      </Link>
                    </td>
                    <td>{p.document}</td>
                    <td>{age(p.birthDate)} años</td>
                    <td>{p.municipality}</td>
                    <td>
                      {p.diabetesType === 'type1'
                        ? 'Tipo 1'
                        : p.diabetesType === 'type2'
                          ? 'Tipo 2'
                          : 'Otra'}{' '}
                      · {p.diabetesYears} años
                    </td>
                    <td>
                      <Link className="text-link" to={`/patients/${p.id}`}>
                        Ver historial →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="Sin pacientes para mostrar"
            description="Prueba otra búsqueda o registra un nuevo paciente."
          />
        )}
      </section>
      {show && (
        <NewPatient
          onClose={() => setShow(false)}
          onSaved={() => {
            setShow(false);
            void reload();
          }}
        />
      )}
    </>
  );
}
function NewPatient({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<PatientInput>({
      name: '',
      document: '',
      birthDate: '',
      municipality: 'Popayán',
      diabetesType: 'type2',
      diabetesYears: 0,
    }),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  function field<K extends keyof PatientInput>(k: K, v: PatientInput[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api('/patients', send('POST', form));
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Registrar paciente" onClose={onClose}>
      <p className="muted">Para la demostración, utiliza datos ficticios de una persona adulta.</p>
      <form className="form-grid" onSubmit={submit}>
        <label className="span-2">
          Nombre completo
          <input
            required
            minLength={3}
            maxLength={120}
            value={form.name}
            onChange={(e) => field('name', e.target.value)}
            autoFocus
          />
        </label>
        <label>
          Documento o código
          <input
            required
            minLength={3}
            maxLength={30}
            value={form.document}
            onChange={(e) => field('document', e.target.value)}
          />
        </label>
        <label>
          Fecha de nacimiento
          <input
            required
            type="date"
            value={form.birthDate}
            onChange={(e) => field('birthDate', e.target.value)}
          />
        </label>
        <label>
          Municipio
          <input
            required
            minLength={2}
            maxLength={80}
            value={form.municipality}
            onChange={(e) => field('municipality', e.target.value)}
          />
        </label>
        <label>
          Tipo de diabetes
          <select
            value={form.diabetesType}
            onChange={(e) => field('diabetesType', e.target.value as PatientInput['diabetesType'])}
          >
            <option value="type1">Tipo 1</option>
            <option value="type2">Tipo 2</option>
            <option value="other">Otra</option>
          </select>
        </label>
        <label>
          Años desde el diagnóstico
          <input
            type="number"
            required
            min={0}
            max={100}
            value={form.diabetesYears}
            onChange={(e) => field('diabetesYears', Number(e.target.value))}
          />
        </label>
        <div className="span-2">
          <ErrorBox message={error} />
        </div>
        <div className="modal-actions span-2">
          <button type="button" className="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? 'Guardando…' : 'Registrar paciente'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function PatientDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data: patient, error, loading } = useResource<Patient>(`/patients/${id}`);
  const { data: assessments } = useResource<Assessment[]>(`/assessments?patientId=${id}`);
  if (loading) return <Loading />;
  if (!patient) return <ErrorBox message={error} />;
  return (
    <>
      <Link className="back-link" to="/patients">
        <ArrowLeft size={16} />
        Pacientes
      </Link>
      <PageHeader
        eyebrow="HISTORIA DE VALORACIONES"
        title={patient.name}
        description={`${patient.document} · ${age(patient.birthDate)} años · ${patient.municipality}`}
        action={
          user?.role === 'nurse' && (
            <Link className="button primary" to={`/assessments/new?patientId=${id}`}>
              <Plus size={18} />
              Nueva valoración
            </Link>
          )
        }
      />
      <div className="patient-summary panel">
        <span>
          <MapPin size={18} />
          {patient.municipality}
        </span>
        <span>
          Diabetes{' '}
          {patient.diabetesType === 'type1'
            ? 'tipo 1'
            : patient.diabetesType === 'type2'
              ? 'tipo 2'
              : 'otra'}
        </span>
        <span>{patient.diabetesYears} años de evolución</span>
        <span>Registro: {date(patient.createdAt)}</span>
      </div>
      <section className="timeline">
        {assessments?.length ? (
          assessments.map((a) => (
            <article className="panel timeline-card" key={a.id}>
              <div className="timeline-mark">
                <ClipboardList size={20} />
              </div>
              <div>
                <span className="eyebrow">{date(a.createdAt)}</span>
                <h3>{a.result.label}</h3>
                <p>
                  {a.authorName} ·{' '}
                  {a.reviews.length ? 'Revisada por especialista' : 'Pendiente de revisión'}
                </p>
                <RiskBadge category={a.result.category} />
              </div>
              <Link className="button small" to={`/assessments/${a.id}`}>
                Ver valoración →
              </Link>
            </article>
          ))
        ) : (
          <Empty
            title="Sin valoraciones"
            description="La historia mostrará cada valoración y las observaciones del especialista."
          />
        )}
      </section>
    </>
  );
}
