export const stepHelp = [
  {
    title: 'Paciente y antecedentes',
    intro: 'Consulta las preguntas de apoyo antes de registrar antecedentes y autocuidado.',
    tips: [
      'Selecciona al paciente y comprueba su identificación.',
      'Diferencia «No» de «No sabe», «No evaluado» y «No disponible».',
    ],
  },
  {
    title: 'Reconocer señales de alarma',
    intro: 'Consulta cómo reconocer los hallazgos que requieren atención presencial.',
    tips: [
      'Revisa ambos pies y registra las señales de alarma por separado.',
      'Si identificas una alarma, utiliza «Ver y registrar alarma» sin esperar a completar las demás etapas.',
    ],
  },
  {
    title: 'Examinar piel y uñas',
    intro: 'Encuentra la técnica de inspección y el significado de los hallazgos dermatológicos.',
    tips: [
      'Registra los hallazgos de cada pie en su columna correspondiente.',
      'Consulta la ficha del hallazgo antes de elegir una respuesta.',
    ],
  },
  {
    title: 'Evaluar la sensibilidad protectora',
    intro: 'Consulta la preparación, los sitios y la forma de registrar cada prueba.',
    tips: [
      'Elige el método utilizado y registra cada sitio evaluado.',
      'Si cambias de método, vuelve a registrar los sitios de la nueva prueba.',
    ],
  },
  {
    title: 'Examinar la circulación',
    intro: 'Consulta aquí qué observar, cómo palpar los pulsos y cómo registrar los síntomas.',
    tips: [
      '«Pulso pedio» corresponde a «Pulso dorsal del pie» en las fichas de ayuda.',
      'Revisa las fichas de pulsos, claudicación, dolor en reposo, color y temperatura antes de completar cada pie.',
    ],
  },
  {
    title: 'Revisar movimiento y calzado',
    intro: 'Consulta cómo observar deformidades, movilidad, marcha y ajuste del calzado.',
    tips: [
      'Registra por separado los hallazgos del pie izquierdo y derecho.',
      'Usa las observaciones generales para añadir el contexto que no tenga un campo específico.',
    ],
  },
  {
    title: 'Revisar y guardar el resultado',
    intro: 'Comprueba la información antes de cerrar la valoración.',
    tips: [
      'Revisa los hallazgos que explican el resultado y los datos por completar.',
      'Puedes volver a una etapa para corregir sus respuestas y obtener nuevamente el resultado.',
      'Pulsa «Finalizar valoración» y confirma la autorización del paciente para incorporarla al historial. En esta demo, el registro se guarda en este navegador, incluso sin conexión después de la primera carga.',
    ],
  },
];

export function articleHelpStep(category: string): number | undefined {
  const text = category
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/alarma|infeccion/.test(text)) return 1;
  if (/dermat/.test(text)) return 2;
  if (/neurolog|sensib/.test(text)) return 3;
  if (/circulator|vascular/.test(text)) return 4;
  if (/muscul|calzado|marcha/.test(text)) return 5;
  if (/tamizaje|antecedente|anamnesis/.test(text)) return 0;
  return undefined;
}
