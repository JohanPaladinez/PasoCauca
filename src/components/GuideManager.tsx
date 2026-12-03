import { useState } from 'react';
import { api, send } from '../lib/api';
import { useResource } from '../lib/hooks';
import { cardText, recordsOf, sheetLabels, type Matrix, type Cell } from '../lib/clinical-content';
import { ErrorBox, Loading, Modal, SearchInput } from './ui';
type EditableMatrix = Matrix & { version: number };
export function GuideManager() {
  const { data, error, loading, reload, setData } = useResource<EditableMatrix>('/manage/matrix');
  const [section, setSection] = useState('Tamizaje'),
    [search, setSearch] = useState(''),
    [edit, setEdit] = useState<{ index?: number; row: Cell[]; version: number } | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const sheet = data?.sheets.find((s) => s.name === section);
  const start = section === 'Inicio' ? 3 : 4;
  const headers = section === 'Inicio' ? ['Campo', 'Contenido'] : (sheet?.rows[3] ?? []);
  async function save(remove = false) {
    if (!edit || !data) return;
    setBusy(true);
    setMessage('');
    try {
      const next = await api<EditableMatrix>(
        '/manage/matrix',
        send('PATCH', {
          version: edit.version,
          sheet: section,
          ...(edit.index !== undefined ? { index: edit.index } : {}),
          row: remove ? null : edit.row,
        }),
      );
      setData(next);
      setEdit(null);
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
          <h2>Guías y ayuda de enfermería</h2>
          <p>
            Administra las fichas que aparecen en Tamizaje y en la ayuda de cada etapa. Los videos
            se gestionan en su propia sección.
          </p>
        </div>
      </div>
      <ErrorBox message={error || (!edit ? message : '')} />
      {loading ? (
        <Loading />
      ) : (
        <>
          <div className="management-toolbar">
            <label>
              Sección
              <select
                value={section}
                onChange={(e) => {
                  setSection(e.target.value);
                  setSearch('');
                }}
              >
                {data?.sheets
                  .filter((s) => !['Bibliografia', 'Videos demostrativos'].includes(s.name))
                  .map((s) => (
                    <option key={s.name} value={s.name}>
                      {sheetLabels[s.name] ?? s.name}
                    </option>
                  ))}
              </select>
            </label>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Buscar ficha para editar…"
            />
            <button
              className="button"
              onClick={() => {
                setMessage('');
                setEdit({
                  row: headers.map((_, i) =>
                    i === 0 && section !== 'Inicio' ? `CUSTOM-${crypto.randomUUID()}` : '',
                  ),
                  version: data!.version,
                });
              }}
            >
              Agregar ficha
            </button>
          </div>
          {sheet &&
            recordsOf(sheet)
              .filter((r) => r.row.join(' ').toLowerCase().includes(search.toLowerCase()))
              .map((r) => (
                <div key={r.index} className="admin-article">
                  <h3>{cardText(r).title}</h3>
                  <button
                    className="button small"
                    onClick={() => {
                      setMessage('');
                      setEdit({
                        index: r.index + start,
                        row: headers.map((_, i) => r.row[i] ?? null),
                        version: data!.version,
                      });
                    }}
                  >
                    Editar
                  </button>
                </div>
              ))}
        </>
      )}
      {edit && (
        <Modal
          title={edit.index === undefined ? 'Agregar ficha' : 'Editar ficha'}
          onClose={() => {
            if (!busy) setEdit(null);
          }}
        >
          <form
            className="policy-form"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {headers.map((h, i) =>
              i === 0 && section !== 'Inicio' ? null : (
                <label key={i}>
                  {String(h ?? `Campo ${i + 1}`)}
                  <textarea
                    rows={i === 2 ? 2 : 3}
                    maxLength={8000}
                    disabled={busy}
                    value={String(edit.row[i] ?? '')}
                    onChange={(e) =>
                      setEdit({
                        ...edit,
                        row: edit.row.map((v, j) => (j === i ? e.target.value : v)),
                      })
                    }
                  />
                </label>
              ),
            )}
            <ErrorBox message={message} />
            {message && (
              <button
                type="button"
                className="button"
                onClick={() => {
                  void reload();
                  setEdit(null);
                }}
              >
                Cerrar y recargar versión actual
              </button>
            )}
            <div className="modal-actions">
              {edit.index !== undefined && (
                <button
                  type="button"
                  className="button danger"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('¿Eliminar esta ficha de la guía?')) void save(true);
                  }}
                >
                  Eliminar ficha
                </button>
              )}
              <button className="button primary" disabled={busy}>
                {busy ? 'Guardando…' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
