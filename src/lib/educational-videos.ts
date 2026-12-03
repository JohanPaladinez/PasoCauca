export interface EducationalVideo {
  id: string;
  title: string;
  publisher: string;
  description: string;
  steps: readonly number[];
  url: string;
  publisherUrl?: string;
  player?: { type: "youtube"; id: string } | { type: "mp4"; url: string };
}

export const educationalVideos: readonly EducationalVideo[] = [
  {
    id: "castilla-y-leon-prevencion",
    title: "Prevención y cuidado del pie diabético",
    publisher: "Escuela de Pacientes de Castilla y León",
    description: "Material para orientar la conversación sobre autocuidado y prevención.",
    steps: [0],
    url: "https://www.youtube.com/watch?v=q1fEjrRz1BE",
    publisherUrl: "https://www.saludcastillayleon.es/escueladepacientes/es/guias-recursos/prevencion-cuidado-pie-diabetico",
    player: { type: "youtube", id: "q1fEjrRz1BE" },
  },
  {
    id: "essalud-senales-de-alarma",
    title: "¿Cuáles son los signos de alarma del pie diabético?",
    publisher: "Centro Nacional de Telemedicina de EsSalud (Perú)",
    description: "Presenta cambios visibles y síntomas que se deben reconocer durante la revisión del pie.",
    steps: [1],
    url: "https://www.youtube.com/watch?v=TzANBdiW0nU",
  },
  {
    id: "udc-exploracion",
    title: "Protocolo de Exploración Pie Diabetico",
    publisher: "Facultade de Enfermaría e Podoloxía, Universidade da Coruña",
    description: "Demostración docente de la exploración del pie en una práctica de podología.",
    steps: [2],
    url: "https://www.youtube.com/watch?v=c9PoZ0RXcX4",
  },
  {
    id: "sergas-exploracion-neurovascular",
    title: "Exploración neurológica y vascular en el paciente diabético",
    publisher: "Servizo Galego de Saúde (SERGAS)",
    description: "Demostración de la exploración con monofilamento y la palpación de los pulsos del pie.",
    steps: [3, 4],
    url: "https://ulcerasfora.sergas.gal/Informacion/Video_Pe-diabetico?idioma=es",
    player: {
      type: "mp4",
      url: "https://multimediaext.sergas.es/asistenciaSanitaria/201411/Sergas_ProgramaUlcerasFora_PeDiabetico_Ames_Alta.mp4",
    },
  },
  {
    id: "san-cecilio-autocuidado",
    title: "Cuidados del pie diabético - #CuidaTuSalud",
    publisher: "Hospital Universitario Clínico San Cecilio",
    description: "Recomendaciones sobre la revisión diaria, el cuidado de la piel y las uñas y la elección del calzado.",
    steps: [2, 5],
    url: "https://www.youtube.com/watch?v=N_Fi9cMW5rU",
    publisherUrl: "https://www.husc.es/noticias/cuida-tu-salud-recomendaciones-para-el-cuidado-del-pie-diabetico",
  },
  {
    id: "incmnsz-revision-rapida",
    title: "Revisión de pies en 1 minuto",
    publisher: "CAIPaDi · Instituto Nacional de Ciencias Médicas y Nutrición Salvador Zubirán (México)",
    description: "Repaso breve de la exploración y la identificación del riesgo en el pie.",
    steps: [2, 6],
    url: "https://www.youtube.com/watch?v=dWaE1ObOaXU",
    publisherUrl: "https://www.incmnsz.mx/2021/Guia-rapida-prevencion-pie.pdf#page=4",
  },
  {
    id: "jubiz-valoracion-vascular",
    title: "Valoración vascular de paciente con diabetes palpación de los puntos distales",
    publisher: "Dra. Jubiz · Edu Essence",
    description: "Demostración de palpación de los pulsos distales del pie, incluida en la cartilla colombiana para profesionales de salud.",
    steps: [4],
    url: "https://www.youtube.com/watch?v=Y3Jmi86koHI",
    publisherUrl: "https://acmv.com.co/wp-content/uploads/2024/11/Cartilla-Diabetes-Azul-PROFESIONALES.pdf#page=5",
  },
  {
    id: "jubiz-valoracion-biomecanica",
    title: "Valoración biomecánica del pie en paciente diabético",
    publisher: "Dra. Jubiz · Edu Essence",
    description: "Demostración de la valoración biomecánica del pie, incluida en la cartilla colombiana para profesionales de salud.",
    steps: [5],
    url: "https://www.youtube.com/watch?v=Tqup2Hj-mGM",
    publisherUrl: "https://acmv.com.co/wp-content/uploads/2024/11/Cartilla-Diabetes-Azul-PROFESIONALES.pdf#page=5",
  },
];
