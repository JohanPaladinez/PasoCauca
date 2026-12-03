export type Cell = string | number | null;
export interface MatrixSheet {
  name: string;
  rows: Cell[][];
}
export interface Matrix {
  title: string;
  source: string;
  sheets: MatrixSheet[];
}
export interface ClinicalRecord {
  sheet: string;
  row: Cell[];
  headers: Cell[];
  index: number;
}

export const sheetLabels: Record<string, string> = {
  Inicio: 'Presentación y uso previsto',
  Tamizaje: 'Tamizaje e historia',
  'Preguntas sistemas': 'Anamnesis por sistemas',
  Dermatologica: 'Valoración dermatológica',
  Neurologica: 'Valoración neurológica',
  Circulatoria: 'Valoración circulatoria',
  Musculoesqueletica: 'Valoración musculoesquelética',
  'Riesgo ulceracion': 'Riesgo de ulceración',
  'Escalas validadas': 'Escalas validadas',
  'Seguimiento remision': 'Seguimiento y remisión',
  Educacion: 'Educación y autocuidado',
  'Videos demostrativos': 'Videos demostrativos',
  'Reglas ingenieria': 'Reglas y diccionario',
  'Validacion integral': 'Validación integral',
};

export function recordsOf(sheet: MatrixSheet): ClinicalRecord[] {
  const intro = sheet.name === 'Inicio';
  return sheet.rows
    .slice(intro ? 3 : 4)
    .map((row, index) => ({
      sheet: sheet.name,
      row,
      index,
      headers: intro ? ['Campo', 'Contenido'] : (sheet.rows[3] ?? []),
    }))
    .filter(({ row }) => row.some((v) => v !== null && v !== ''));
}

// Each technique has one presentation location: the corresponding assessment step.
export function helpStep(sheet: string, id: string): number | undefined {
  if (sheet === 'Tamizaje' || sheet === 'Preguntas sistemas') return 0;
  if (sheet === 'Dermatologica') return ['D12', 'D13', 'D14'].includes(id) ? 1 : 2;
  if (sheet === 'Neurologica') return 3;
  if (sheet === 'Circulatoria') return id === 'V10' ? 1 : 4;
  if (sheet === 'Musculoesqueletica') return ['M09', 'M10'].includes(id) ? 1 : 5;
  if (sheet === 'Videos demostrativos') {
    if (id === 'VD01') return 0;
    if (id === 'VD15') return 1;
    if (id === 'VD02') return 2;
    if (['VD03', 'VD04', 'VD05'].includes(id)) return 3;
    if (['VD06', 'VD07', 'VD08'].includes(id)) return 4;
    if (['VD09', 'VD10', 'VD11', 'VD12', 'VD14'].includes(id)) return 5;
    if (id === 'VD13') return 6;
  }
  if (sheet === 'Escalas validadas') {
    if (['EV01', 'EV02'].includes(id)) return 3;
    if (['EV06', 'EV07'].includes(id)) return 4;
    if (id === 'EV04') return 1;
  }
  if (
    sheet === 'Seguimiento remision' &&
    ['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07'].includes(id)
  )
    return 1;
  if (sheet === 'Reglas ingenieria' && ['L01', 'L15', 'L16', 'L18'].includes(id)) return 6;
  return undefined;
}

export function directorySheets(matrix: Matrix): MatrixSheet[] {
  return matrix.sheets
    .filter((s) => !['Bibliografia','Reglas ingenieria','Validacion integral'].includes(s.name))
    .map((s) => {
      const start = s.name === 'Inicio' ? 3 : 4;
      return {
        ...s,
        rows: [
          ...s.rows.slice(0, start),
          ...s.rows.slice(start).filter((row) => helpStep(s.name, String(row[0])) === undefined),
        ],
      };
    })
    .filter((s) => recordsOf(s).length > 0);
}

const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
export function cardText(record: ClinicalRecord) {
  const { row, headers, sheet } = record;
  const value = (names: string[]) => {
    for (const name of names) {
      const index = headers.findIndex((h) => h === name);
      if (index >= 0 && row[index] !== null && row[index] !== '') return String(row[index]);
    }
    return '';
  };
  const title =
    sheet === 'Inicio'
      ? String(row[0] ?? 'Información general')
      : value([
          'Variable o hallazgo',
          'Hallazgo o escenario',
          'Título',
          'Título del video',
          'Variable o salida',
          'Tema',
          'Nivel',
          'Prueba, escala o clasificación',
          'Ítem a validar',
        ]) || String(row[2] ?? row[1] ?? 'Registro');
  const description =
    sheet === 'Inicio'
      ? String(row[1] ?? '')
      : value([
          'Pregunta o instrucción para el profesional',
          'Mensaje para paciente o cuidador',
          'Definición',
          'Objetivo demostrativo',
          'Finalidad',
          'Criterio',
          'Observaciones y redacción sugerida',
          'Estado',
        ]);
  const category =
    sheet === 'Inicio'
      ? ''
      : value(['Sección', 'Categoría', 'Módulo', 'Módulo o sección', 'Prioridad']);
  return {
    title,
    description: normalize(description) === normalize(title) ? '' : description,
    category:
      !category ||
      normalize(category) === normalize(title) ||
      normalize(category) === normalize(description)
        ? ''
        : category,
  };
}
