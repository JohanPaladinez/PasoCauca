import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import {
  medicalContactSchema,
  type MedicalContact,
  type MedicalContactInput,
} from '@paso/contracts';
import { useAuth } from '../auth/AuthContext';
import { ApiError, api, send } from '../lib/api';
import { date, useResource } from '../lib/hooks';
import { normalizeContactSearch } from '../pages/MedicalContacts';
import { Empty, ErrorBox, Loading, Modal, SearchInput } from './ui';

type ContactFields = Omit<MedicalContactInput, 'version'>;
const emptyContact: ContactFields = {
  name: '',
  specialty: '',
  institution: '',
  city: '',
  department: '',
  address: '',
  phone: '',
  sourceUrl: '',
};
function fieldsOf(contact: MedicalContact): ContactFields {
  return {
    name: contact.name,
    specialty: contact.specialty,
    institution: contact.institution,
    city: contact.city,
    department: contact.department,
    address: contact.address,
    phone: contact.phone,
    sourceUrl: contact.sourceUrl,
  };
}

export function MedicalContactManager({ onChanged }: { onChanged?: () => void | Promise<void> }) {
  const { user } = useAuth();
  const { data: contacts, loading, error, reload } = useResource<MedicalContact[]>('/contacts');
  const [editing, setEditing] = useState<MedicalContact | 'new' | null>(null);
  const [removing, setRemoving] = useState<MedicalContact | null>(null);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [saveError, setSaveError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (window.location.hash !== '#medical-contacts') return;
    const frame = requestAnimationFrame(() =>
      document.getElementById('medical-contacts')?.scrollIntoView(),
    );
    return () => cancelAnimationFrame(frame);
  }, []);
  if (user?.role !== 'admin') return null;
  const filtered = (contacts ?? []).filter((contact) =>
    normalizeContactSearch(
      `${contact.name} ${contact.specialty} ${contact.institution} ${contact.city} ${contact.department}`,
    ).includes(normalizeContactSearch(search.trim())),
  );

  async function changed(message: string) {
    setNotice(message);
    setSaveError('');
    await reload();
    await onChanged?.();
  }
  async function removeContact() {
    if (!removing) return;
    setBusy(true);
    setSaveError('');
    try {
      await api(`/contacts/${removing.id}`, send('DELETE', { version: removing.version }));
      setRemoving(null);
      await changed('Contacto eliminado del directorio.');
    } catch (failure) {
      setSaveError((failure as Error).message);
      if (failure instanceof ApiError && (failure.status === 409 || failure.status === 404)) {
        setRemoving(null);
        setSaveError(
          `${failure.message} Se actualizó la lista; revisa el contacto antes de intentarlo de nuevo.`,
        );
        await reload();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="medical-contacts" className="panel padded medical-contacts-manager">
      <div className="section-heading">
        <div>
          <span className="eyebrow">DIRECTORIO MÉDICO</span>
          <h2>Contactos de profesionales</h2>
          <p>Agrega, modifica o elimina los contactos que pueden consultar los usuarios.</p>
        </div>
        <button
          className="button small"
          onClick={() => {
            setNotice('');
            setSaveError('');
            setEditing('new');
          }}
        >
          <Plus size={16} /> Nuevo contacto
        </button>
      </div>
      {notice && (
        <div className="success-box" role="status">
          <CheckCircle2 size={18} />
          {notice}
        </div>
      )}
      <ErrorBox message={error || (!removing ? saveError : '')} />
      {error && (
        <button className="button small" onClick={() => void reload()}>
          Volver a cargar
        </button>
      )}
      {loading ? (
        <Loading />
      ) : (
        !error && (
          <>
            {Boolean(contacts?.length) && (
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Buscar contacto para administrar…"
              />
            )}
            <div className="medical-contacts-admin-list">
              {filtered.map((contact) => (
                <div className="medical-contacts-admin-row" key={contact.id}>
                  <div>
                    <h3>{contact.name}</h3>
                    <p>
                      {contact.specialty} · {contact.city}, {contact.department}
                    </p>
                    <small>
                      {contact.institution} · v{contact.version} · {date(contact.updatedAt)}
                    </small>
                  </div>
                  <div className="medical-contacts-admin-actions">
                    <button
                      className="button small"
                      onClick={() => {
                        setSaveError('');
                        setNotice('');
                        setEditing(contact);
                      }}
                      aria-label={`Editar contacto de ${contact.name}`}
                    >
                      <Pencil size={14} /> Editar
                    </button>
                    <button
                      className="button small"
                      onClick={() => {
                        setSaveError('');
                        setNotice('');
                        setRemoving(contact);
                      }}
                      aria-label={`Eliminar contacto de ${contact.name}`}
                    >
                      <Trash2 size={14} /> Eliminar
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {!filtered.length && (
              <Empty
                title={search ? 'Sin coincidencias' : 'Aún no hay contactos'}
                description={
                  search
                    ? 'Prueba con otro nombre, especialidad o ciudad.'
                    : 'Usa «Nuevo contacto» para agregar el primero.'
                }
              />
            )}
          </>
        )
      )}
      {editing && (
        <MedicalContactEditor
          contact={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            const isNew = editing === 'new';
            setEditing(null);
            await changed(isNew ? 'Contacto agregado al directorio.' : 'Contacto actualizado.');
          }}
        />
      )}
      {removing && (
        <Modal
          title="Eliminar contacto"
          onClose={() => {
            if (!busy) setRemoving(null);
          }}
        >
          <p className="medical-contact-delete-message">
            ¿Quieres eliminar a <strong>{removing.name}</strong> del directorio? Dejará de aparecer
            para los usuarios.
          </p>
          <ErrorBox message={saveError} />
          <div className="modal-actions">
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={() => setRemoving(null)}
            >
              Cancelar
            </button>
            <button className="button danger" disabled={busy} onClick={() => void removeContact()}>
              {busy ? 'Eliminando…' : 'Eliminar contacto'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

function MedicalContactEditor({
  contact,
  onClose,
  onSaved,
}: {
  contact?: MedicalContact;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState<ContactFields>(
    contact ? fieldsOf(contact) : { ...emptyContact },
  );
  const [version, setVersion] = useState(contact?.version);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const labels: Record<keyof ContactFields, string> = {
    name: 'Nombre del profesional',
    specialty: 'Especialidad',
    institution: 'Institución o consultorio',
    city: 'Ciudad',
    department: 'Departamento',
    address: 'Dirección',
    phone: 'Teléfono de contacto o citas',
    sourceUrl: 'Fuente del contacto (HTTPS, opcional)',
  };
  const limits: Record<keyof ContactFields, [number, number]> = {
    name: [3, 120],
    specialty: [2, 120],
    institution: [2, 160],
    city: [2, 80],
    department: [2, 80],
    address: [3, 240],
    phone: [7, 40],
    sourceUrl: [0, 2000],
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = medicalContactSchema.safeParse(form);
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0] as keyof ContactFields;
      setError(
        field === 'phone'
          ? 'Escribe un teléfono con al menos 7 dígitos; puedes usar espacios, paréntesis, +, puntos o guiones.'
          : `Revisa el campo «${labels[field] ?? 'Contacto'}». Completa los datos y usa una dirección HTTPS válida para la fuente.`,
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api(
        `/contacts${contact ? `/${contact.id}` : ''}`,
        send(contact ? 'PATCH' : 'POST', { ...parsed.data, ...(contact ? { version } : {}) }),
      );
      await onSaved();
    } catch (failure) {
      setError((failure as Error).message);
      setConflict(failure instanceof ApiError && failure.status === 409);
    } finally {
      setBusy(false);
    }
  }
  async function loadCurrent() {
    if (!contact) return;
    setBusy(true);
    try {
      const contacts = await api<MedicalContact[]>('/contacts');
      const current = contacts.find((entry) => entry.id === contact.id);
      if (!current)
        throw new Error(
          'Este contacto ya fue eliminado. Cierra el formulario y vuelve a cargar la lista.',
        );
      setForm(fieldsOf(current));
      setVersion(current.version);
      setConflict(false);
      setError('');
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={contact ? 'Editar contacto médico' : 'Agregar contacto médico'}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form className="policy-form medical-contact-editor" onSubmit={submit}>
        <fieldset className="medical-contact-editor-fields" disabled={busy}>
          {(Object.keys(labels) as (keyof ContactFields)[]).map((field) => (
            <label key={field}>
              {labels[field]}
              <input
                required={field !== 'sourceUrl'}
                type={field === 'sourceUrl' ? 'url' : field === 'phone' ? 'tel' : 'text'}
                minLength={limits[field][0]}
                maxLength={limits[field][1]}
                pattern={field === 'sourceUrl' ? 'https://.*' : undefined}
                value={form[field]}
                onChange={(event) => setForm({ ...form, [field]: event.target.value })}
              />
            </label>
          ))}
        </fieldset>
        <ErrorBox message={error} />
        {conflict && (
          <div className="medical-contact-conflict">
            <p>
              Hay una versión más reciente. Tus cambios se mantienen en el formulario. Cargar la
              versión actual reemplazará estos campos.
            </p>
            <button
              type="button"
              className="button small"
              disabled={busy}
              onClick={() => void loadCurrent()}
            >
              Cargar versión actual
            </button>
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="button" disabled={busy} onClick={onClose}>
            Cancelar
          </button>
          <button className="button primary" disabled={busy || conflict}>
            <Save size={16} />
            {busy ? 'Guardando…' : 'Guardar contacto'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
