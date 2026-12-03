import { useState, type FormEvent } from 'react';
import { CheckCircle2, ExternalLink, FileClock, Plus, Save, Settings2 } from 'lucide-react';
import type { Article, AuditEntry, ClinicalPolicy } from '@paso/contracts';
import { api, send } from '../lib/api';
import { date, useResource } from '../lib/hooks';
import { ErrorBox, Loading, Modal, PageHeader } from '../components/ui';
import { MedicalContactManager } from '../components/MedicalContactManager';
import { useSearchParams } from 'react-router-dom';
import { GuideManager } from '../components/GuideManager';
import { VideoManager } from '../components/Videos';
import { PatientManager } from '../components/PatientManager';
export function Admin() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'patients';
  return (
    <>
      <PageHeader
        eyebrow="GESTIÓN DEL ESPACIO"
        title="Administración"
        description="Organiza los pacientes, el equipo y los recursos de enfermería."
      />
      <nav className="management-tabs" aria-label="Gestión">
        {[
          ['patients', 'Pacientes'],
          ['contacts', 'Contactos'],
          ['guides', 'Guías y teleapoyo'],
          ['videos', 'Videos'],
          ['settings', 'Configuración y actividad'],
        ].map(([key, label]) => (
          <button
            key={key}
            className={tab === key ? 'active' : ''}
            onClick={() => setParams({ tab: key })}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === 'contacts' ? (
        <MedicalContactManager />
      ) : tab === 'guides' ? (
        <GuideManager />
      ) : tab === 'videos' ? (
        <VideoManager />
      ) : tab === 'settings' ? (
        <AdminSettings />
      ) : (
        <PatientManager />
      )}
    </>
  );
}
function AdminSettings() {
  const { data: articles, reload: reloadArticles } = useResource<Article[]>('/content/articles');
  const {
    data: policy,
    setData: setPolicy,
    error,
    loading,
  } = useResource<ClinicalPolicy>('/content/policy');
  const { data: audit, reload: reloadAudit } = useResource<AuditEntry[]>('/audit');
  const [edit, setEdit] = useState<Partial<Article> | null>(null),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [saveError, setSaveError] = useState('');
  async function savePolicy(e: FormEvent) {
    e.preventDefault();
    if (!policy) return;
    setBusy(true);
    setSaveError('');
    setNotice('');
    try {
      const { updatedAt: _, algorithmVersion: __, ...input } = policy;
      setPolicy(await api<ClinicalPolicy>('/content/policy', send('PATCH', input)));
      setNotice('Política actualizada. Los resultados anteriores conservan su versión.');
      await reloadAudit();
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <ErrorBox message={error || saveError} />
      {notice && (
        <div className="success-box">
          <CheckCircle2 size={18} />
          {notice}
        </div>
      )}
      {loading ? (
        <Loading />
      ) : (
        <div className="admin-grid">
          <section className="panel padded">
            <div className="section-heading">
              <div>
                <span className="eyebrow">DIRECTORIO</span>
                <h2>Contenido complementario</h2>
              </div>
              <button
                className="button small"
                onClick={() =>
                  setEdit({ title: '', category: 'Prevención', body: '', sourceUrl: '' })
                }
              >
                <Plus size={16} />
                Nuevo
              </button>
            </div>
            <p className="muted">Añade y actualiza las guías complementarias desde aquí.</p>
            {articles?.map((a) => (
              <div className="admin-article" key={a.id}>
                <div>
                  <h3>{a.title}</h3>
                  <small>
                    {a.category} · v{a.version} · {date(a.updatedAt)}
                  </small>
                </div>
                <button className="button small" onClick={() => setEdit(a)}>
                  Editar
                </button>
              </div>
            ))}
          </section>
          {policy && (
            <section className="panel padded">
              <span className="eyebrow">POLÍTICA LOCAL · V{policy.version}</span>
              <h2>Seguimiento y remisión</h2>
              <p className="muted">
                Los intervalos orientativos y la ruta local se guardan con versión y motivo de
                cambio.
              </p>
              <form className="policy-form" onSubmit={savePolicy}>
                {(['R0', 'R1', 'R2', 'R3'] as const).map((category) => (
                  <label key={category}>
                    {category} · Seguimiento orientativo
                    <input
                      required
                      minLength={3}
                      maxLength={200}
                      value={policy.followUp[category]}
                      onChange={(e) =>
                        setPolicy({
                          ...policy,
                          followUp: { ...policy.followUp, [category]: e.target.value },
                        })
                      }
                    />
                  </label>
                ))}
                <label>
                  Ruta institucional / destino de remisión
                  <textarea
                    required
                    minLength={10}
                    maxLength={1000}
                    rows={3}
                    value={policy.referralRoute}
                    onChange={(e) => setPolicy({ ...policy, referralRoute: e.target.value })}
                  />
                </label>
                <label>
                  Motivo del cambio
                  <textarea
                    required
                    minLength={10}
                    maxLength={1000}
                    rows={2}
                    value={policy.rationale}
                    onChange={(e) => setPolicy({ ...policy, rationale: e.target.value })}
                  />
                </label>
                <button className="button primary" disabled={busy}>
                  <Save size={17} />
                  {busy ? 'Guardando…' : 'Guardar nueva versión'}
                </button>
              </form>
            </section>
          )}
        </div>
      )}

      <section className="panel audit-panel">
        <header className="panel-header">
          <div>
            <span className="eyebrow">REGISTRO DE ACTIVIDAD</span>
            <h2>Auditoría</h2>
          </div>
          <FileClock size={23} />
        </header>
        {audit?.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Profesional</th>
                  <th>Acción</th>
                  <th>Referencia</th>
                </tr>
              </thead>
              <tbody>
                {audit.map((a) => (
                  <tr key={a.id}>
                    <td>{date(a.createdAt)}</td>
                    <td>{a.actorName}</td>
                    <td>{a.action}</td>
                    <td>
                      <code>{a.entityId.slice(0, 12)}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">Las acciones que se realicen en el prototipo aparecerán aquí.</p>
        )}
      </section>
      {edit && (
        <ArticleEditor
          article={edit}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            void reloadArticles();
            void reloadAudit();
          }}
        />
      )}
    </>
  );
}
function ArticleEditor({
  article,
  onClose,
  onSaved,
}: {
  article: Partial<Article>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(article),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(
        `/content/articles${article.id ? `/${article.id}` : ''}`,
        send(article.id ? 'PATCH' : 'POST', {
          title: form.title,
          category: form.category,
          body: form.body,
          sourceUrl: form.sourceUrl,
          ...(article.version ? { version: article.version } : {}),
        }),
      );
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={article.id ? 'Editar contenido clínico' : 'Agregar contenido clínico'}
      onClose={onClose}
    >
      <form className="policy-form" onSubmit={submit}>
        <label>
          Título
          <input
            required
            minLength={5}
            maxLength={180}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </label>
        <label>
          Categoría
          <input
            required
            minLength={2}
            maxLength={80}
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          />
        </label>
        <label>
          Contenido
          <textarea
            required
            minLength={10}
            maxLength={6000}
            rows={7}
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
          />
        </label>
        <label>
          Fuente verificable (HTTPS)
          <input
            required
            type="url"
            pattern="https://.*"
            value={form.sourceUrl}
            onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })}
          />
        </label>
        <ErrorBox message={error} />
        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar contenido'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
