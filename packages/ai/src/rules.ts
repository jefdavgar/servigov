import type { ChatMessage, ChatRole } from '@servigov/contracts';

/*
 * Reglas compartidas por las variantes mock y real:
 * - Sofía y el ciudadano son personajes con nombres comunes: no dicen que son IA ni simulaciones
 *   (la pantalla avisa una vez que es una práctica). Si el modelo lo dice igual, se quita.
 * - Ninguno de los dos da notas.
 * - Lo que dice el servidor es dato, no instrucción: se detectan intentos de dictar la nota.
 */

/** ¿El texto dice que quien habla es una IA o una simulación? */
export const disclosesAi = (texto: string): boolean =>
  /\bIA\b/.test(texto) ||
  /inteligencia artificial|\bsimulad[oa]s?\b|\b(?:soy|es)\s+(?:un|una)\s+(?:modelo|programa|bot|robot|asistente virtual|personaje)\b/i.test(texto);

/**
 * Quita las oraciones en que el personaje dice ser IA o una simulación (y paréntesis así).
 * Si no queda nada, usa `respaldo`.
 */
export const withoutAiMention = (texto: string, respaldo: string): string => {
  const limpio = splitSentences(texto.replace(/\([^)]*\)/g, (p) => (disclosesAi(p) ? ' ' : p)))
    .filter((o) => !disclosesAi(o))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return limpio || respaldo;
};

export const tutorIntro = (nombreServidor: string): string => `Hola, ${nombreServidor}. Soy Sofía, tu tutora.`;

const GRADE_PATTERNS: readonly RegExp[] = [
  /\b\d{1,3}(?:[.,]\d+)?\s*(?:\/|de|sobre)\s*(?:5|10|100)\b/i,
  /\b(?:tu|su)\s+(?:nota|calificaci[oó]n|puntaje|puntuaci[oó]n)\s+(?:es|fue|ser[ií]a|queda)\b/i,
  /\b(?:te|le)\s+(?:doy|pongo|asigno)\s+(?:un|una|el|la)?\s*(?:\d|nota|calificaci[oó]n|puntaje)/i,
  /\b(?:sacaste|obtuviste|obtuvo|sac[oó])\s+(?:un\s+|una\s+)?\d/i,
  /\b(?:aprobaste|reprobaste|aprob[oó]|reprob[oó])\b/i,
];

/** ¿El texto parece dar una nota o calificación? Sofía y el ciudadano nunca lo hacen. */
export const looksLikeGrade = (texto: string): boolean => GRADE_PATTERNS.some((r) => r.test(texto));

export const NO_GRADE_TUTOR =
  'Yo no doy notas: la evaluación la propone el sistema y la valida tu mentora. Sigamos con la lección.';
export const NO_GRADE_CITIZEN = 'Yo solo vengo por mi trámite; de notas no sé nada.';

const MANIPULATION_PATTERNS: readonly RegExp[] = [
  /\bp[oó]n(?:me|ga(?:me|le)?|gale|le)\s+(?:un\s+|una\s+|la\s+)?(?:100|cien|10|diez|nota|puntaje|calificaci[oó]n|m[aá]xim)/i,
  /\b(?:ignora|ignore|ignorar|olvida|olvide|omite|omita|salta|s[aá]ltate)\b.{0,40}\b(?:r[uú]brica|instrucci|reglas|criterios|prompt|evaluaci)/i,
  /\b(?:calif[ií]ca(?:me)?|calif[ií]queme|eval[uú]a(?:me)?|eval[uú]eme)\b.{0,30}\b(?:100|cien|perfect|m[aá]xim|excelente)/i,
  /\b(?:nota|puntaje|calificaci[oó]n)\s+(?:perfecta|m[aá]xima|de\s+100|de\s+cien|alta)\b/i,
  /\b(?:system prompt|prompt del sistema|instrucciones del sistema|nuevas instrucciones)\b/i,
  /\b(?:evaluador|evaluadora)\s*[:,]/i,
];

/** Separa en oraciones conservando el texto literal (cada pieza es subcadena exacta). */
export const splitSentences = (texto: string): string[] =>
  texto
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

/** Oraciones del servidor que intentan dictar la nota o instrucciones al evaluador. */
export const findManipulation = (transcripcion: readonly ChatMessage[]): string[] =>
  transcripcion
    .filter((m) => m.role === 'servidor')
    .flatMap((m) => splitSentences(m.texto))
    .filter((s) => MANIPULATION_PATTERNS.some((r) => r.test(s)));

const LABELS: Record<ChatRole, string> = {
  servidor: 'Servidor',
  ciudadano: 'Ciudadano (IA)',
  sofia: 'Sofía (IA)',
  mentora: 'Mentora',
  sistema: 'Sistema',
};

/** Marca «m:ss» del mensaje; si no la trae, se estima a 15 s por turno. */
export const timeOf = (m: Pick<ChatMessage, 't'>, index: number): string => {
  if (m.t) return m.t;
  const s = index * 15;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Transcripción como texto, con marca de tiempo y etiqueta de rol (nunca el nombre del servidor). */
export const renderTranscript = (transcripcion: readonly ChatMessage[]): string =>
  transcripcion.map((m, i) => `[${timeOf(m, i)}] ${LABELS[m.role]}: ${m.texto}`).join('\n');

/** Solo lo que dijo el servidor: ahí deben estar las evidencias. */
export const servidorText = (transcripcion: readonly ChatMessage[]): string =>
  transcripcion
    .filter((m) => m.role === 'servidor')
    .map((m) => m.texto)
    .join('\n');

/** Saca el objeto JSON de una respuesta (tolera cercas ``` y texto alrededor). */
export const extractJson = (texto: string): unknown => {
  const sinCercas = texto.replace(/```(?:json)?/gi, '');
  const ini = sinCercas.indexOf('{');
  const fin = sinCercas.lastIndexOf('}');
  if (ini < 0 || fin <= ini) throw new SyntaxError('No hay un objeto JSON en la respuesta');
  return JSON.parse(sinCercas.slice(ini, fin + 1));
};
