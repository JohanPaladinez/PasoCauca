import { useState } from 'react';
import type { Patient, PatientInput } from '@paso/contracts';
import { api, send } from '../lib/api';
import { useResource } from '../lib/hooks';
import { ErrorBox, Modal, Loading, SearchInput } from './ui';
export function PatientManager() {
  const { data, error, loading, reload } = useResource<Patient[]>('/patients');
  const [search, setSearch] = useState(''),
    [edit, setEdit] = useState<(PatientInput & { id?: string; version?: number }) | null>(null),
    [removing, setRemoving] = useState<Patient | null>(null),
    [confirm, setConfirm] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  async function save() {
    if (!edit) return;
    setBusy(true);
    setMessage('');
    try {
      const { id, ...input } = edit;
      await api(`/patients${id ? '/' + id : ''}`, send(id ? 'PATCH' : 'POST', input));
      setEdit(null);
      await reload();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!removing || confirm !== removing.document) return;
    setBusy(true);
    setMessage('');
    try {
      await api(`/patients/${removing.id}`, send('DELETE', { version: removing.version }));
      setRemoving(null);
      await reload();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel padded">
      <div className="section-heading">
        <div>
          <h2>Gestión de pacientes</h2>
          <p>Registra, actualiza o elimina pacientes del prototipo.</p>
        </div>
        <button
          className="button primary"
          onClick={() => {
            setMessage('');
            setEdit({
              name: '',
              document: '',
              birthDate: '',
              municipality: '',
              diabetesType: 'type2',
              diabetesYears: 0,
            });
          }}
        >
          Registrar paciente
        </button>
      </div>
      <ErrorBox message={error || (!edit && !removing ? message : '')} />
      <SearchInput
        value={search}
        onChange={setSearch}
        placeholder="Buscar por nombre o documento…"
      />
      {loading ? (
        <Loading />
      ) : (
        data
          ?.filter((p) => `${p.name} ${p.document}`.toLowerCase().includes(search.toLowerCase()))
          .map((p) => (
            <div className="admin-article" key={p.id}>
              <div>
                <h3>{p.name}</h3>
                <small>
                  {p.document} · {p.municipality}
                </small>
              </div>
              <div className="media-actions">
                <button
                  className="button small"
                  onClick={() => {
                    const { createdAt, ...input } = p;
                    setMessage('');
                    setEdit(input);
                  }}
                >
                  Editar
                </button>
                <button
                  className="button small"
                  onClick={() => {
                    setMessage('');
                    setConfirm('');
                    setRemoving(p);
                  }}
                >
                  Eliminar
                </button>
              </div>
            </div>
          ))
      )}
      {edit && (
        <Modal
          title={edit.id ? 'Editar paciente' : 'Registrar paciente'}
          onClose={() => {
            if (!busy) setEdit(null);
          }}
        >
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {(
              [
                ['name', 'Nombre'],
                ['document', 'Documento o código'],
                ['municipality', 'Municipio'],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  required
                  disabled={busy}
                  maxLength={key === 'name' ? 120 : key === 'document' ? 30 : 80}
                  value={edit[key]}
                  onChange={(e) => setEdit({ ...edit, [key]: e.target.value })}
                />
              </label>
            ))}
            <label>
              Fecha de nacimiento
              <input
                required
                disabled={busy}
                type="date"
                value={edit.birthDate}
                onChange={(e) => setEdit({ ...edit, birthDate: e.target.value })}
              />
            </label>
            <label>
              Tipo de diabetes
              <select
                disabled={busy}
                value={edit.diabetesType}
                onChange={(e) =>
                  setEdit({ ...edit, diabetesType: e.target.value as PatientInput['diabetesType'] })
                }
              >
                <option value="type1">Tipo 1</option>
                <option value="type2">Tipo 2</option>
                <option value="other">Otra</option>
              </select>
            </label>
            <label>
              Años desde diagnóstico
              <input
                type="number"
                required
                disabled={busy}
                min={0}
                max={100}
                value={edit.diabetesYears}
                onChange={(e) => setEdit({ ...edit, diabetesYears: Number(e.target.value) })}
              />
            </label>
            <div className="span-2">
              <ErrorBox message={message} />
              <button className="button primary" disabled={busy}>
                {busy ? 'Guardando…' : 'Guardar paciente'}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {removing && (
        <Modal
          title="Eliminar paciente"
          onClose={() => {
            if (!busy) setRemoving(null);
          }}
        >
          <p>
            Se eliminarán <strong>{removing.name}</strong>, sus valoraciones, fotos y revisiones.
            Esta acción no se puede deshacer.
          </p>
          <label>
            Escribe el documento «{removing.document}» para confirmar
            <input value={confirm} disabled={busy} onChange={(e) => setConfirm(e.target.value)} />
          </label>
          <ErrorBox message={message} />
          <div className="modal-actions">
            <button className="button" disabled={busy} onClick={() => setRemoving(null)}>
              Cancelar
            </button>
            <button
              className="button danger"
              disabled={busy || confirm !== removing.document}
              onClick={() => void remove()}
            >
              {busy ? 'Eliminando…' : 'Eliminar paciente y valoraciones'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
