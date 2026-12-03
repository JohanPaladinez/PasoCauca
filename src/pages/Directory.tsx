import { useMemo, useState } from 'react';
import { BookOpen, ChevronRight, ExternalLink } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import type { Article } from '@paso/contracts';
import { useAuth } from '../auth/AuthContext';
import { useResource } from '../lib/hooks';
import {
  cardText,
  directorySheets,
  recordsOf,
  sheetLabels,
  type Matrix,
  type ClinicalRecord,
} from '../lib/clinical-content';
import { articleHelpStep } from '../lib/clinical-help';
import {
  ClinicalNotice,
  Empty,
  ErrorBox,
  Loading,
  Modal,
  PageHeader,
  SearchInput,
} from '../components/ui';

export function Directory() {
  const { user } = useAuth();
  const { data: matrix, error, loading } = useResource<Matrix>('/content/matrix');
  const { data: articles } = useResource<Article[]>('/content/articles');
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState('sheet');
  const [detail, setDetail] = useState<ClinicalRecord | null>(null);
  const sheets = useMemo(() => (matrix ? directorySheets(matrix) : []), [matrix]);
  const sheet = sheets.find((s) => s.name === params.get('sheet')) ?? sheets[0];
  const records = useMemo(
    () =>
      (scope === 'all' ? sheets : sheet ? [sheet] : []).flatMap(recordsOf).filter((r) =>
        r.row.some((v) =>
          String(v ?? '')
            .toLocaleLowerCase()
            .includes(search.toLocaleLowerCase()),
        ),
      ),
    [sheets, sheet, scope, search],
  );
  const complementary = articles?.filter((a) => articleHelpStep(a.category) === undefined) ?? [];
  return (
    <>
      <PageHeader
        eyebrow="CONOCIMIENTO PARA EL CUIDADO"
        title={user?.role === 'admin' ? 'Directorio clínico' : 'Tamizaje'}
        description="Información para comprender el riesgo, la prevención y el seguimiento."
      />
      <ErrorBox message={error} />
      {loading ? (
        <Loading />
      ) : (
        <>
          <div className="directory-toolbar">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Buscar información de cuidado y seguimiento…"
            />
            <select
              aria-label="Alcance de búsqueda"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="sheet">En esta sección</option>
              <option value="all">En todas las secciones</option>
            </select>
          </div>
          <div className="directory-layout">
            <aside className="directory-nav">
              <span className="eyebrow">SECCIONES DE CONSULTA</span>
              {sheets.map((s) => (
                <button
                  key={s.name}
                  className={sheet?.name === s.name ? 'selected' : ''}
                  onClick={() => {
                    setParams({ sheet: s.name });
                    setScope('sheet');
                    setSearch('');
                  }}
                >
                  <span>{sheetLabels[s.name] ?? s.name}</span>
                </button>
              ))}
            </aside>
            <section className="directory-content">
              <div className="section-heading">
                <div>
                  <h2>
                    {scope === 'all'
                      ? 'Resultados de búsqueda'
                      : String(sheet?.rows[0]?.[0] ?? 'Información clínica')}
                  </h2>
                  {scope !== 'all' && sheet?.rows[1]?.[0] && <p>{String(sheet.rows[1][0])}</p>}
                </div>
              </div>
              <div className="evidence-list">
                {records.length ? (
                  records.map((r) => {
                    const text = cardText(r);
                    return (
                      <button
                        className="evidence-card evidence-card-clean"
                        key={`${r.sheet}-${r.index}`}
                        onClick={() => setDetail(r)}
                      >
                        <div className="evidence-card-copy">
                          {scope === 'all' ? (
                            <small>{sheetLabels[r.sheet]}</small>
                          ) : (
                            text.category && <small>{text.category}</small>
                          )}
                          <h3>{text.title}</h3>
                          {text.description && <p>{text.description}</p>}
                        </div>
                        <ChevronRight size={18} aria-hidden="true" />
                      </button>
                    );
                  })
                ) : (
                  <Empty
                    title="Sin coincidencias"
                    description="Prueba otra palabra o busca en todas las secciones."
                  />
                )}
              </div>
            </section>
          </div>
          {!!complementary.length && (
            <section className="articles-section">
              <div className="section-heading">
                <div>
                  <h2>Guías de consulta rápida</h2>
                </div>
              </div>
              <div className="article-grid">
                {complementary.map((a) => (
                  <article className="panel article-card" key={a.id}>
                    <BookOpen size={22} />
                    <h3>{a.title}</h3>
                    <p>{a.body}</p>

                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      )}
      <ClinicalNotice />
      {detail && (
        <Modal title={cardText(detail).title} onClose={() => setDetail(null)}>
          <dl className="record-details">
            {detail.headers.map((header, i) => {
              const value = detail.row[i];
              if (
                i === 0 || /Fuente|Cita|Enlace|Ingenier|Campo auxiliar|Responsable/.test(String(header)) ||
                value === null ||
                value === undefined ||
                value === '' ||
                String(value) === cardText(detail).title
              )
                return null;
              return (
                <div key={i}>
                  <dt>{String(header ?? `Campo ${i + 1}`)}</dt>
                  <dd>
                    {String(value)
                      .split(' | ')
                      .map((part, j) =>
                        /^https:\/\//.test(part) ? (
                          <a key={j} href={part} target="_blank" rel="noreferrer">
                            Abrir fuente
                            <ExternalLink size={13} />
                          </a>
                        ) : (
                          <span key={j}>{part}</span>
                        ),
                      )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </Modal>
      )}
    </>
  );
}
