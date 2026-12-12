/*
 * Modelo de decisión con Jev: juicios sí/no con probabilidad, banderas deterministas y una
 * tabla de reglas en código. Adaptado de `src/lib/judge.ts` de croma-labs/croma-jev
 * (https://github.com/croma-labs/croma-jev), con esta licencia:
 *
 * MIT License
 *
 * Copyright (c) 2026 Croma
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 *
 * Cambios: nombres de Servigov, certeza fija por defecto (0,7), `Outcome.accion` y
 * `validarTrack` para la regla dura (ningún resultado aprueba, califica ni certifica).
 */

export type Reading = 'yes' | 'no' | 'open';
export type Facts = Record<string, string | number | boolean | null>;
export type State = Record<string, string>;
/** Probabilidad de «sí» (0-1) por juicio. */
export type Answers = Record<string, number>;

export interface Judgment {
  id: string;
  label: string;
  ask: string;
  yes: string;
  no: string;
}

/** Bandera calculada en código desde los hechos, sin Jev. Nunca queda «abierta». */
export interface Flag {
  id: string;
  label: string;
  test: (facts: Facts) => boolean;
}

/**
 * Lo único que puede hacer un resultado: ordenar la bandeja, sugerir algo que una persona
 * confirma, o dejarlo a una persona. No hay acción para aprobar, calificar ni certificar.
 */
export type Accion = 'ordenar_bandeja' | 'sugerir' | 'persona';
export const ACCIONES: readonly Accion[] = ['ordenar_bandeja', 'sugerir', 'persona'];

export interface Outcome {
  id: string;
  label: string;
  detail: string;
  accion: Accion;
}

export interface Rule {
  when: Record<string, 'yes' | 'no'>;
  then: string;
}

export interface Track {
  id: string;
  name: string;
  judgments: Judgment[];
  flags: Flag[];
  outcomes: Outcome[];
  rules: Rule[];
}

export const MODEL = 'jev-latest';
/** ≥ 0,7 = sí; ≤ 0,3 = no; en medio, abierto. */
export const CERTAINTY = 0.7;

export const PERSON: Outcome = {
  id: 'persona',
  label: 'Lo decide una persona',
  detail: 'Jev no está lo bastante seguro de alguna respuesta, o la combinación no tiene regla.',
  accion: 'persona',
};

export function read(probability: number, certainty: number = CERTAINTY): Reading {
  if (probability >= certainty) return 'yes';
  if (probability <= 1 - certainty) return 'no';
  return 'open';
}

export function readings(track: Track, answers: Answers | null, facts: Facts, certainty: number = CERTAINTY): Record<string, Reading> {
  const judged = track.judgments.map(({ id }) => [id, read(answers?.[id] ?? 0.5, certainty)] as const);
  const known = track.flags.map(({ id, test }) => [id, test(facts) ? 'yes' : 'no'] as const);
  return Object.fromEntries([...judged, ...known]);
}

/** Reglas en orden: la primera que aplica decide; si una tiene una condición abierta, decide una persona. */
export function settle(track: Track, answers: Answers | null, facts: Facts, certainty: number = CERTAINTY): Outcome {
  const seen = readings(track, answers, facts, certainty);

  for (const rule of track.rules) {
    const conditions = Object.entries(rule.when);
    if (conditions.some(([id]) => seen[id] === 'open')) return PERSON;
    if (conditions.every(([id, expected]) => seen[id] === expected)) {
      return track.outcomes.find((outcome) => outcome.id === rule.then) ?? PERSON;
    }
  }

  return PERSON;
}

/** Petición a `systemOne`: una pregunta `noul` por juicio. */
export function request(track: Track, state: State) {
  return {
    model: MODEL,
    state,
    questions: Object.fromEntries(
      track.judgments.map(({ id, ask, yes, no }) => [id, { type: 'noul' as const, instructions: ask, criteria: { true: yes, false: no } }]),
    ),
  };
}

/** Palabras que un resultado no puede usar: la mentora es quien aprueba, califica y certifica. */
const PROHIBIDO = /aprob|aprueb|califica|certific|nota|puntaje|valida|confirma|rechaz/i;

/** Regla dura, comprobada al crear cada track: solo ordenar o sugerir. */
export function validarTrack(track: Track): Track {
  for (const o of [...track.outcomes, PERSON]) {
    if (!ACCIONES.includes(o.accion)) throw new Error(`Track ${track.id}: acción no permitida en ${o.id}`);
    if (PROHIBIDO.test(o.id) || PROHIBIDO.test(o.label)) {
      throw new Error(`Track ${track.id}: el resultado «${o.id}» no puede aprobar, calificar ni certificar`);
    }
  }
  const ids = new Set([...track.judgments.map((j) => j.id), ...track.flags.map((f) => f.id)]);
  for (const r of track.rules) {
    for (const id of Object.keys(r.when)) if (!ids.has(id)) throw new Error(`Track ${track.id}: la regla usa «${id}», que no existe`);
    if (!track.outcomes.some((o) => o.id === r.then)) throw new Error(`Track ${track.id}: la regla lleva a «${r.then}», que no existe`);
  }
  return track;
}
