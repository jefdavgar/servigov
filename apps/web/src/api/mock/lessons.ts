/*
 * Contenido ficticio de las lecciones del cliente simulado, con la misma forma que las
 * semillas de la API (`packages/db`): video `{ url, duracionSeg, pausas }`, clase `{ guion }`,
 * quiz `{ preguntas }`. Los campos extra (capítulos, claves, idea clave, frases, respuestas
 * rápidas, retroalimentación) son opcionales: la pantalla funciona sin ellos.
 */

export interface MockQuestion {
  id: string;
  texto: string;
  opciones: string[];
  correcta: number;
  /** Lo que dice Sofía si acierta y si no. */
  bien: string;
  mal: string;
}

const EMPATIA_PREGUNTAS: MockQuestion[] = [
  {
    id: 'q-1',
    texto: 'Una ciudadana dice: «Es la segunda vez que me cambian la cita». ¿Qué dices primero?',
    opciones: ['Revisemos el sistema', 'Lamento que le haya pasado dos veces; sé que le costó venir', 'Eso no depende de mí'],
    correcta: 1,
    bien: 'Correcto. Nombras lo que le pasó antes de buscar la solución.',
    mal: 'Todavía no. Primero muéstrale que entendiste lo que perdió.',
  },
  {
    id: 'q-2',
    texto: '¿Qué sigue después de nombrar la emoción?',
    opciones: ['Ofrecer una solución concreta, con fecha', 'Explicar la norma completa', 'Pasarla a otra ventanilla'],
    correcta: 0,
    bien: 'Así es. Una solución con fecha baja la tensión.',
    mal: 'Mejor una solución concreta con fecha; la norma completa la confunde.',
  },
  {
    id: 'q-3',
    texto: 'Si no sabes la respuesta del trámite, ¿qué haces?',
    opciones: ['Dar un plazo aproximado', 'Decirle que pregunte en otra entidad', 'Decirle qué vas a averiguar y cuándo le respondes'],
    correcta: 2,
    bien: 'Perfecto. Un compromiso claro vale más que un plazo inventado.',
    mal: 'Mejor dile qué vas a averiguar y cuándo le respondes.',
  },
];

const video = (pregunta: string, opciones: string[], correcta: number, claves: string[]) => ({
  url: null,
  duracionSeg: 252,
  capitulos: [
    { t: '0:00', titulo: 'Por qué importa' },
    { t: '1:10', titulo: 'Un caso real' },
    { t: '2:30', titulo: 'La frase clave' },
    { t: '3:40', titulo: 'Tu turno' },
  ],
  pausas: [{ id: 'p-1', segundo: 96, pregunta, opciones, correcta }],
  claves,
});

const clase = (guion: string[], ideaClave: string, si: string, evita: string) => ({
  duracionSeg: 180,
  guion,
  ideaClave,
  frases: { si, evita },
  pasos: ['Idea clave', 'Ejemplo en ventanilla', 'Mini reto con tu voz'],
  respuestasRapidas: ['Le diría que entiendo su molestia', 'Prefiero ver un ejemplo'],
});

/** Contenido por id de lección (los títulos y tipos están en `data.ts`). */
export const LESSON_CONTENT: Record<string, Record<string, unknown>> = {
  'l-1': video(
    'La persona habla rápido y con prisa. ¿Qué haces primero?',
    ['La interrumpo para ganar tiempo', 'Repito con mis palabras lo que necesita', 'Le paso un formulario'],
    1,
    ['Escuchas hasta el final antes de responder.', 'Repites con tus palabras lo que necesita.', 'Confirmas que entendiste bien.'],
  ),
  'l-2': clase(
    [
      'Hola, soy Sofía, tu tutora con inteligencia artificial. Hoy vemos cómo repetir con tus palabras lo que te piden. Son 3 minutos.',
      'Cuando repites lo que entendiste, la persona sabe que la escuchaste y corrige a tiempo si algo no es así.',
      'Te pongo un caso: un ciudadano dice que necesita un certificado para el colegio de su hija. ¿Qué le dirías primero?',
    ],
    'Repite con tus palabras antes de responder.',
    '«Entiendo: necesita el certificado para la matrícula de su hija, ¿cierto?»',
    '«Ajá, ajá… a ver, ¿qué es lo que quiere?»',
  ),
  'l-3': { preguntas: EMPATIA_PREGUNTAS.slice(0, 3) },
  'l-5': video(
    'La ciudadana dice que le cambiaron la cita dos veces. ¿Qué dices primero?',
    ['Déjeme revisar el sistema', 'Lamento que le haya pasado dos veces', 'Eso no depende de mí'],
    1,
    ['Primero nombras la emoción y lo que perdió.', 'Después ofreces una solución concreta, con fecha.', 'Cierras diciendo qué pasa si algo cambia.'],
  ),
  'l-6': clase(
    [
      '¡Hola! Soy Sofía, tu tutora con inteligencia artificial. Hoy vemos cómo nombrar la emoción del ciudadano. Son 5 minutos.',
      'Cuando alguien llega molesto, lo primero no es la solución: es mostrarle que entendiste qué le pasó.',
      'Te pongo un caso: a una ciudadana le cambiaron la cita dos veces. ¿Qué le dirías primero?',
    ],
    'Nombra la emoción antes de dar la solución.',
    '«Veo que esto le ha costado tiempo y entiendo que esté molesta.»',
    '«Cálmese, eso no es culpa mía.»',
  ),
  'l-7': { preguntas: EMPATIA_PREGUNTAS },
  'l-9': clase(
    [
      'Hola, soy Sofía, tu tutora con IA. Hoy vemos qué hacer cuando no sabes la respuesta del trámite.',
      'Inventar un plazo para salir del paso genera otra visita y otra queja. Decir «lo confirmo» genera confianza.',
      'Un ciudadano te pregunta cuánto tarda un certificado y no lo sabes. ¿Qué le dices?',
    ],
    'Si no lo sabes, dilo y di cuándo lo confirmas.',
    '«No quiero darle un dato que no sea cierto: lo confirmo y le escribo hoy antes de las 4.»',
    '«Eso sale como en tres días, más o menos.»',
  ),
  'l-10': { preguntas: [EMPATIA_PREGUNTAS[2]!, EMPATIA_PREGUNTAS[1]!, EMPATIA_PREGUNTAS[0]!] },
  'l-12': clase(
    [
      'Hola, soy Sofía, tu tutora con IA. Hoy cerramos bien una atención.',
      'Un buen cierre deja claro qué sigue, cuándo y qué hacer si algo cambia.',
      'La persona ya tiene su cita. ¿Cómo cierras la conversación?',
    ],
    'Cierra con el siguiente paso y una pregunta.',
    '«Le queda la cita el jueves a las 9. ¿Le quedó alguna duda?»',
    '«Listo, siguiente.»',
  ),
  'l-14': video(
    'El ciudadano levanta la voz. ¿Qué haces?',
    ['Le pido que se calme', 'Bajo el tono y nombro lo que le molesta', 'Llamo al vigilante de una vez'],
    1,
    ['Bajas el tono de tu voz.', 'Nombras lo que le molesta.', 'Pones un límite claro si hay agresión.'],
  ),
};

/** Respuestas de Sofía en la clase por chat, en orden (la última cierra la clase). */
export const CLASS_REPLIES: string[] = [
  'Muy bien. Ahora hazlo más concreto: nombra lo que perdió. Por ejemplo: «entiendo que perdió el permiso del trabajo».',
  'Perfecto. La idea clave: primero nombras la emoción y lo que perdió, después ofreces la solución. Ya puedes practicar con una ciudadana simulada.',
];

/** Si la persona pide un ejemplo. */
export const CLASS_EXAMPLE =
  'Claro. Ciudadana: «me cambiaron la cita otra vez». Tú: «lamento que le haya pasado dos veces, sé que pidió permiso para venir». ¿Cómo lo dirías tú?';
