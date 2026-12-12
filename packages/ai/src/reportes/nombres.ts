/*
 * Reglas deterministas para reportes «me pasó esto». Cédulas, teléfonos, correos y placas los
 * tapa la API antes de llamar a la IA; aquí van los nombres propios del ciudadano (red de
 * seguridad del triage, también cuando la IA falla) y el riesgo por palabras clave.
 */

export const NOMBRE_TAPADO = '[nombre]';

/** Palabra que activa la regla, sin importar mayúsculas (la `i` no sirve: el nombre sí exige mayúscula). */
const ci = (w: string): string =>
  [...w].map((c) => (/\p{L}/u.test(c) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : c === '.' ? '\\.' : c === ' ' ? '\\s+' : c)).join('');

const DISPARADORES = [
  'señorita', 'señora', 'señor', 'srta', 'sra', 'sr', 'doña', 'don', 'ciudadana', 'ciudadano', 'usuaria', 'usuario',
  'se llamaba', 'se llama', 'llamada', 'llamado', 'de nombre', 'mi nombre es', 'su nombre es', 'nombre es', 'nombre:',
].map(ci);

/** Una a cuatro palabras con mayúscula inicial, con «de», «del» o «de la» entre apellidos. */
const NOMBRE = String.raw`\p{Lu}\p{Ll}+(?:\s+(?:(?:de|del|de la)\s+)?\p{Lu}\p{Ll}+){0,3}`;
const REGLA_NOMBRE = new RegExp(String.raw`(?<!\p{L})((?:${DISPARADORES.join('|')})\.?\s+)(${NOMBRE})(?!\p{L})`, 'gu');

/** Tapa los nombres propios que siguen a «señora», «don», «se llama»… */
export const taparNombres = (texto: string): string => texto.replace(REGLA_NOMBRE, (_m, disparador: string) => `${disparador}${NOMBRE_TAPADO}`);

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CONECTORES = new Set(['de', 'del', 'la', 'las', 'los', 'y']);

/**
 * Tapa en `texto` cada nombre ya identificado (completo y cada palabra con mayúscula de 3 letras
 * o más): si el modelo tapó «María Pérez» una vez, «doña María» más adelante también se tapa.
 */
export const taparNombresConocidos = (texto: string, nombres: readonly string[]): string => {
  const piezas = new Set<string>();
  for (const n of nombres) {
    const limpio = n.trim();
    if (limpio.length >= 3) piezas.add(limpio);
    for (const w of limpio.split(/\s+/)) if (w.length >= 3 && /^\p{Lu}/u.test(w) && !CONECTORES.has(w.toLowerCase())) piezas.add(w);
  }
  // Primero los más largos, para no dejar apellidos sueltos.
  return [...piezas]
    .sort((a, b) => b.length - a.length)
    .reduce((t, p) => t.replace(new RegExp(String.raw`(?<!\p{L})${escapar(p)}(?!\p{L})`, 'gu'), NOMBRE_TAPADO), texto);
};

export const sinTildes = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

const RIESGO = [
  /amenaz/, /\barma\b/, /cuchill/, /pistola/, /revolver/, /navaja/, /golpe/, /\bpeg(ar|arme|arle|o|ó)\b/, /pegarme/, /agredi/, /agresion fisica/,
  /\bmatar/, /\bmuerte\b/, /suicid/, /quitarse la vida/, /herid/, /sangr/, /\bacos/, /\babus/, /violencia/, /empujo/, /esperar afuera/,
];

/** Amenaza o riesgo para alguien: el reporte va primero en la bandeja aunque la IA diga que no. */
export const riesgoPorReglas = (texto: string): boolean => {
  const t = sinTildes(texto);
  return RIESGO.some((r) => r.test(t));
};
