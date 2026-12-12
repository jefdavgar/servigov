import type { CriterionId } from '@servigov/contracts';

/** Eventos de ejemplo (ids ficticios). Resultados esperados calculados a mano en las pruebas. */
const C: CriterionId[] = ['empatia', 'claridad', 'informacion_correcta', 'cierre'];
const ia = (vals: number[]) => C.map((criterio, i) => ({ criterio, puntaje: vals[i]! }));
const rev = (iaVals: (number | null)[], mentora: number[]) =>
  C.map((criterio, i) => ({ criterio, ia: iaVals[i] ?? null, mentora: mentora[i]! }));

let n = 0;
const ev = (tipo: string, userId: string, entityId: string, creadoEn: string, payload: Record<string, unknown>) => ({
  id: `ev-${++n}`,
  userId,
  entityId,
  tipo,
  creadoEn,
  payload,
});

export const EVENTOS = [
  ev('ruta_asignada', 'u1', 'ent-a', '2026-12-01T10:00:00.000Z', { routeId: 'r1' }),
  ev('ruta_asignada', 'u2', 'ent-a', '2026-12-01T10:00:00.000Z', { routeId: 'r1' }),
  ev('ruta_asignada', 'u3', 'ent-a', '2026-12-01T10:00:00.000Z', { routeId: 'r2' }),
  ev('ruta_asignada', 'u4', 'ent-b', '2026-12-01T10:00:00.000Z', { routeId: 'r1' }),
  ev('leccion_completada', 'u1', 'ent-a', '2026-12-01T12:00:00.000Z', { routeId: 'r1', unitId: 'unidad-empatia', lessonId: 'l1' }),
  // a1: propuesta 75, la mentora confirma a los 30 min
  ev('practica_enviada', 'u1', 'ent-a', '2026-12-02T10:00:00.000Z', { attemptId: 'a1', routeId: 'r1', unitId: 'unidad-empatia', caseId: 'c1', puntajesIa: ia([80, 70, 60, 90]), totalIa: 75, confianza: 0.8 }),
  ev('practica_validada', 'u1', 'ent-a', '2026-12-02T10:30:00.000Z', { attemptId: 'a1', routeId: 'r1', unitId: 'unidad-empatia', mentorId: 'm1', decision: 'confirma', puntajes: rev([80, 70, 60, 90], [80, 70, 60, 90]), totalIa: 75, totalFinal: 75 }),
  // a2: la IA puso 81, la mentora ajusta a 68 a las 2 h (información correcta 85 → 50)
  ev('practica_enviada', 'u2', 'ent-a', '2026-12-03T09:00:00.000Z', { attemptId: 'a2', routeId: 'r1', unitId: 'unidad-claridad', caseId: 'c2', puntajesIa: ia([90, 80, 85, 70]), totalIa: 81, confianza: 0.55 }),
  ev('practica_validada', 'u2', 'ent-a', '2026-12-03T11:00:00.000Z', { attemptId: 'a2', routeId: 'r1', unitId: 'unidad-claridad', mentorId: 'm1', decision: 'ajusta', puntajes: rev([90, 80, 85, 70], [70, 80, 50, 70]), totalIa: 81, totalFinal: 68 }),
  // a3: evaluación inválida, la mentora califica sola
  ev('evaluacion_invalida', 'u3', 'ent-a', '2026-12-04T08:00:00.000Z', { attemptId: 'a3', routeId: 'r2', unitId: 'unidad-cierre', caseId: 'c3' }),
  ev('practica_validada', 'u3', 'ent-a', '2026-12-04T09:00:00.000Z', { attemptId: 'a3', routeId: 'r2', unitId: 'unidad-cierre', mentorId: 'm2', decision: 'ajusta', puntajes: rev([null, null, null, null], [60, 65, 70, 55]), totalIa: null, totalFinal: 63 }),
  // a4 (otra entidad): confirma a los 10 min
  ev('practica_enviada', 'u4', 'ent-b', '2026-12-05T10:00:00.000Z', { attemptId: 'a4', routeId: 'r1', unitId: 'unidad-empatia', caseId: 'c1', puntajesIa: ia([70, 70, 70, 70]), totalIa: 70, confianza: 0.9 }),
  ev('practica_validada', 'u4', 'ent-b', '2026-12-05T10:10:00.000Z', { attemptId: 'a4', routeId: 'r1', unitId: 'unidad-empatia', mentorId: 'm3', decision: 'confirma', puntajes: rev([70, 70, 70, 70], [70, 70, 70, 70]), totalIa: 70, totalFinal: 70 }),
  ev('certificado_emitido', 'u1', 'ent-a', '2026-12-06T10:00:00.000Z', { certificateId: 'cert1', routeId: 'r1', validadoPor: 'm1' }),
  ev('certificado_emitido', 'u4', 'ent-b', '2027-01-02T10:00:00.000Z', { certificateId: 'cert2', routeId: 'r1', validadoPor: 'm3' }),
];

/** Copia repetida del evento ev-7 (re-copiar no duplica) y uno inválido con correo. */
export const REPETIDO = { ...EVENTOS[6]! };
export const CON_CORREO = { id: 'ev-x', userId: 'u9', entityId: 'ent-a', tipo: 'ruta_asignada', creadoEn: '2026-12-01T10:00:00.000Z', payload: { routeId: 'r1', email: 'persona@example.org' } };
