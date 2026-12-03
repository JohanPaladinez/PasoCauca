import { StageVideos } from './Videos';
import { useState } from 'react';
import { BookOpen, ChevronDown } from 'lucide-react';
import type { Article } from '@paso/contracts';
import { cardText, helpStep, recordsOf, type Matrix } from '../lib/clinical-content';
import { articleHelpStep, stepHelp } from '../lib/clinical-help';
import { ErrorBox, SearchInput } from './ui';

export function AssessmentHelp({
  step,
  matrix,
  articles,
  loading,
  error,
  retry,
}: {
  step: number;
  matrix: Matrix | null;
  articles: Article[] | null;
  loading: boolean;
  error: string;
  retry: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [search, setSearch] = useState('');
  const help = stepHelp[step];
  const normalize = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const query = normalize(search.trim());
  const records =
    matrix?.sheets
      .flatMap(recordsOf)
      .filter(
        (r) => r.sheet !== 'Videos demostrativos' && helpStep(r.sheet, String(r.row[0])) === step,
      ) ?? [];
  const visible = records.filter((r) =>
    normalize(
      `${cardText(r).title} ${r.row.join(' ')} ${r.row[0] === 'V04' ? 'pulso pedio' : ''}`,
    ).includes(query),
  );
  const complementary = (articles ?? []).filter(
    (a) =>
      articleHelpStep(a.category) === step && normalize(`${a.title} ${a.body}`).includes(query),
  );
  return (
    <section className="assessment-help" aria-label={`Ayuda: ${help.title}`}>
      <button
        type="button"
        className="assessment-help-toggle"
        aria-expanded={open}
        aria-controls={`step-help-${step}`}
        onClick={() => setOpen(!open)}
      >
        <BookOpen size={21} aria-hidden="true" />
        <span>
          <strong>Ayuda para esta etapa</strong>
          <small>{help.title}</small>
        </span>
        <span className="assessment-help-toggle-label">{open ? 'Ocultar' : 'Consultar'}</span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      {open && (
        <div id={`step-help-${step}`} className="assessment-help-body">
          <p>{help.intro}</p>
          <ul>
            {help.tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
          <StageVideos step={step} />
          <ErrorBox message={error} />
          {error && (
            <button type="button" className="button small" onClick={retry}>
              Volver a cargar la ayuda
            </button>
          )}
          {loading && <p role="status">Cargando las fichas de esta etapa…</p>}
          {!!records.length && (
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Buscar una técnica o un término en esta etapa…"
            />
          )}
          <div className="assessment-help-topics">
            {visible.map((r) => (
              <details key={`${r.sheet}-${r.index}`}>
                <summary>
                  {r.sheet === 'Circulatoria' && r.row[0] === 'V04'
                    ? 'Pulso pedio · pulso dorsal del pie'
                    : cardText(r).title}
                </summary>

                <dl>
                  {r.headers.map((header, index) => {
                    const label = String(header ?? '');
                    const value = r.row[index];
                    if (
                      index < 3 ||
                      /Fuente|Cita|Enlace|Campo auxiliar|Tipo de entrada|Estado|Responsable|Ingenier|Decisión de expertos/.test(
                        label,
                      ) ||
                      value === null ||
                      value === undefined ||
                      value === '' ||
                      value === 'No aplica'
                    )
                      return null;
                    return (
                      <div key={index}>
                        <dt>{label}</dt>
                        <dd>{String(value)}</dd>
                      </div>
                    );
                  })}
                </dl>
              </details>
            ))}
            {complementary.map((a) => (
              <details key={a.id}>
                <summary>{a.title}</summary>
                <p>{a.body}</p>
              </details>
            ))}
          </div>
          {query && !visible.length && !complementary.length && (
            <p role="status">No hay coincidencias en esta etapa. Prueba con otro término.</p>
          )}
        </div>
      )}
    </section>
  );
}
