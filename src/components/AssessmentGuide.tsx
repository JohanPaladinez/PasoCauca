import { useState, type ComponentProps } from 'react';
import { BookOpen, ChevronDown, ChevronRight, CircleHelp, PlayCircle, Search, X } from 'lucide-react';
import type { AssessmentHelp } from './AssessmentHelp';
import { StageVideos } from './Videos';
import { ErrorBox } from './ui';
import { cardText, helpStep, recordsOf, type ClinicalRecord } from '../lib/clinical-content';
import { articleHelpStep, stepHelp } from '../lib/clinical-help';

const normalize = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function RecordContent({ record }: { record: ClinicalRecord }) {
  return (
    <dl className="guide-definition">
      {record.headers.map((header, index) => {
        const label = String(header ?? '');
        const value = record.row[index];
        if (
          index < 3 ||
          /Fuente|Cita|Enlace|Campo auxiliar|Tipo de entrada|Estado|Responsable|Ingenier|Decisión de expertos/.test(label) ||
          value === null || value === undefined || value === '' || value === 'No aplica'
        ) return null;
        return <div key={index}><dt>{label}</dt><dd>{String(value)}</dd></div>;
      })}
    </dl>
  );
}

export function AssessmentGuide({
  step, matrix, articles, loading, error, retry,
}: ComponentProps<typeof AssessmentHelp>) {
  const [open, setOpen] = useState(true);
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'guides' | 'videos'>('guides');
  const [showAll, setShowAll] = useState(false);
  const help = stepHelp[step];
  const query = normalize(search.trim());
  const records = matrix?.sheets.flatMap(recordsOf).filter(
    (record) => record.sheet !== 'Videos demostrativos' &&
      helpStep(record.sheet, String(record.row[0])) === step,
  ) ?? [];
  const entries = [
    ...records.map((record) => {
      const text = cardText(record);
      return {
        id: `${record.sheet}-${record.index}`,
        title: record.sheet === 'Circulatoria' && record.row[0] === 'V04'
          ? 'Pulso pedio · pulso dorsal del pie' : text.title,
        description: text.description,
        searchable: `${text.title} ${record.row.join(' ')} ${record.row[0] === 'V04' ? 'pulso pedio' : ''}`,
        content: <RecordContent record={record} />,
      };
    }),
    ...(articles ?? []).filter((article) => articleHelpStep(article.category) === step).map((article) => ({
      id: article.id, title: article.title, description: '',
      searchable: `${article.title} ${article.body}`,
      content: <p className="guide-article-body">{article.body}</p>,
    })),
  ];
  const matches = entries.filter((entry) => normalize(entry.searchable).includes(query));
  const visible = query || showAll ? matches : matches.slice(0, 4);

  return (
    <section className="assessment-guide" aria-label={`Ayuda: ${help.title}`}>
      <button type="button" className="guide-toggle" aria-expanded={open}
        aria-controls={`stage-guide-${step}`} onClick={() => setOpen(!open)}>
        <span className="guide-book"><BookOpen size={23} strokeWidth={1.7} aria-hidden="true" /></span>
        <span className="guide-toggle-copy">
          <strong>Ayuda para esta etapa</strong><small>{help.title}</small>
        </span>
        <span className="guide-toggle-action">{open ? 'Ocultar ayuda' : 'Consultar ayuda'}</span>
        <ChevronDown className="guide-toggle-chevron" size={19} aria-hidden="true" />
      </button>
      {open && (
        <div id={`stage-guide-${step}`} className="guide-body">
          <p className="guide-intro">{help.intro}</p>
          <ul className="guide-tips">{help.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
          <div className="guide-view-switch" role="group" aria-label="Tipo de ayuda">
            <button type="button" aria-pressed={view === 'guides'} onClick={() => setView('guides')}>
              <BookOpen size={16} aria-hidden="true" />Guías de consulta
              {!loading && entries.length > 0 && <span>{entries.length}</span>}
            </button>
            <button type="button" aria-pressed={view === 'videos'} onClick={() => setView('videos')}>
              <PlayCircle size={17} aria-hidden="true" />Videos
            </button>
          </div>
          {view === 'guides' ? (
            <div className="guide-consultation">
              <ErrorBox message={error} />
              {error && <button type="button" className="button small" onClick={retry}>Volver a cargar la ayuda</button>}
              {loading && <p role="status">Cargando las fichas de esta etapa…</p>}
              {entries.length > 0 && (
                <label className="guide-search">
                  <Search size={18} aria-hidden="true" />
                  <input type="search" value={search} aria-label="Buscar una técnica o un término en esta etapa"
                    placeholder="¿Qué necesitas consultar?"
                    onChange={(event) => setSearch(event.target.value)} />
                  {search && <button type="button" aria-label="Limpiar búsqueda" onClick={() => setSearch('')}><X size={16} /></button>}
                </label>
              )}
              <div className="guide-list-heading">
                <span>{query ? `${matches.length} resultado${matches.length === 1 ? '' : 's'}` : 'Abre una ficha cuando la necesites'}</span>
                <CircleHelp size={15} aria-hidden="true" />
              </div>
              <div className="guide-topics">
                {visible.map((entry) => (
                  <details className="guide-topic" key={entry.id}>
                    <summary>
                      <span className="guide-topic-icon"><BookOpen size={17} strokeWidth={1.6} aria-hidden="true" /></span>
                      <span className="guide-topic-copy"><strong>{entry.title}</strong>
                        {entry.description && <small>{entry.description}</small>}
                      </span>
                      <span className="guide-topic-arrow"><ChevronRight size={18} aria-hidden="true" /></span>
                    </summary>
                    <div className="guide-topic-content">{entry.content}</div>
                  </details>
                ))}
              </div>
              {query && matches.length === 0 && (
                <p className="guide-empty" role="status">No hay coincidencias en esta etapa. Prueba con otro término.</p>
              )}
              {!query && matches.length > 4 && (
                <button type="button" className="guide-show-more" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
                  {showAll ? 'Mostrar menos fichas' : `Ver las ${matches.length} fichas de esta etapa`}
                  <ChevronDown size={16} aria-hidden="true" style={showAll ? {transform:'rotate(180deg)'} : undefined} />
                </button>
              )}
            </div>
          ) : <StageVideos step={step} />}
        </div>
      )}
    </section>
  );
}

