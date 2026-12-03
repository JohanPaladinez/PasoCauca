import { useMemo, useState } from 'react';
import { Building2, ExternalLink, MapPin, Phone, Settings2, Stethoscope } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { MedicalContact } from '@paso/contracts';
import { useAuth } from '../auth/AuthContext';
import { Empty, ErrorBox, Loading, PageHeader, SearchInput } from '../components/ui';
import { useResource } from '../lib/hooks';

export function normalizeContactSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es-CO');
}

export function MedicalContacts() {
  const { user } = useAuth();
  const { data: contacts, loading, error, reload } = useResource<MedicalContact[]>('/contacts');
  const [search, setSearch] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [city, setCity] = useState('');
  const specialties = useMemo(
    () =>
      [...new Set(contacts?.map((contact) => contact.specialty) ?? [])].sort((a, b) =>
        a.localeCompare(b, 'es'),
      ),
    [contacts],
  );
  const cities = useMemo(
    () =>
      [...new Set(contacts?.map((contact) => contact.city) ?? [])].sort((a, b) =>
        a.localeCompare(b, 'es'),
      ),
    [contacts],
  );
  const filtered = (contacts ?? []).filter((contact) => {
    const text = normalizeContactSearch(
      `${contact.name} ${contact.specialty} ${contact.institution} ${contact.city} ${contact.department}`,
    );
    return (
      text.includes(normalizeContactSearch(search.trim())) &&
      (!specialty || contact.specialty === specialty) &&
      (!city || contact.city === city)
    );
  });
  const hasFilters = Boolean(search || specialty || city);

  function clearFilters() {
    setSearch('');
    setSpecialty('');
    setCity('');
  }

  return (
    <div className="medical-contacts-page">
      <PageHeader
        eyebrow="CONTACTOS EN COLOMBIA"
        title="Directorio médico"
        description="Encuentra profesionales de diferentes especialidades y sus canales de contacto."
        action={
          user?.role === 'admin' && (
            <Link to="/admin#medical-contacts" className="button">
              <Settings2 size={16} /> Administrar contactos
            </Link>
          )
        }
      />
      <ErrorBox message={error} />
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
            <div className="medical-contacts-filters panel padded">
              <div className="medical-contacts-search">
                <span className="medical-contacts-filter-label">Buscar contacto</span>
                <SearchInput
                  value={search}
                  onChange={setSearch}
                  placeholder="Buscar por nombre, especialidad o institución…"
                />
              </div>
              <label>
                Especialidad
                <select value={specialty} onChange={(event) => setSpecialty(event.target.value)}>
                  <option value="">Todas las especialidades</option>
                  {specialties.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              <label>
                Ciudad
                <select value={city} onChange={(event) => setCity(event.target.value)}>
                  <option value="">Todas las ciudades</option>
                  {cities.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="medical-contacts-results" aria-live="polite">
              <span>
                {filtered.length}{' '}
                {filtered.length === 1 ? 'contacto disponible' : 'contactos disponibles'}
              </span>
              {hasFilters && (
                <button className="text-link" onClick={clearFilters}>
                  Limpiar filtros
                </button>
              )}
            </div>
            {filtered.length ? (
              <div className="medical-contacts-grid">
                {filtered.map((contact) => (
                  <MedicalContactCard key={contact.id} contact={contact} />
                ))}
              </div>
            ) : (
              <div className="panel">
                <Empty
                  title={hasFilters ? 'Sin coincidencias' : 'Aún no hay contactos'}
                  description={
                    hasFilters
                      ? 'Prueba con otra búsqueda, especialidad o ciudad.'
                      : 'Los contactos que agregue el administrador aparecerán aquí.'
                  }
                  action={
                    hasFilters && (
                      <button className="button small" onClick={clearFilters}>
                        Limpiar filtros
                      </button>
                    )
                  }
                />
              </div>
            )}
            {Boolean(contacts?.length) && (
              <p className="medical-contacts-note">
                Los teléfonos corresponden a canales de atención o citas de los profesionales e
                instituciones. Consulta la fuente de cada contacto para confirmar la sede y
                disponibilidad.
              </p>
            )}
          </>
        )
      )}
    </div>
  );
}

function MedicalContactCard({ contact }: { contact: MedicalContact }) {
  return (
    <article className="panel medical-contact-card">
      <div className="medical-contact-heading">
        <span className="medical-contact-icon">
          <Stethoscope size={21} />
        </span>
        <div>
          <span className="medical-contact-specialty">{contact.specialty}</span>
          <h2>{contact.name}</h2>
        </div>
      </div>
      <div className="medical-contact-details">
        <p>
          <Building2 size={16} aria-hidden="true" />
          <span>{contact.institution}</span>
        </p>
        <p>
          <MapPin size={16} aria-hidden="true" />
          <span>
            <strong>
              {contact.city}, {contact.department}
            </strong>
            <br />
            {contact.address}
          </span>
        </p>
      </div>
      <div className="medical-contact-actions">
        <a
          className="button small"
          href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`}
          aria-label={`Llamar a ${contact.name}: ${contact.phone}`}
        >
          <Phone size={15} /> {contact.phone}
        </a>
        {contact.sourceUrl.startsWith('https://') && (
          <a className="text-link" href={contact.sourceUrl} target="_blank" rel="noreferrer">
            Ver fuente <ExternalLink size={13} />
          </a>
        )}
      </div>
    </article>
  );
}
