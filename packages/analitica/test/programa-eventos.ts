/**
 * Eventos del programa «Cuidadores de la Confianza» (ids ficticios). Corte: 2026-12-12 15:00 UTC.
 * Los resultados esperados se calculan a mano en `programa.test.ts`.
 *
 * Ventanas con ahora = 2026-12-12T15:00:00Z y año 2026:
 * - últimos 30 días: (2026-11-12T15:00Z, ahora]
 * - últimos 12 meses: (2025-12-12T15:00Z, ahora]
 * - año: [2026-01-01T05:00Z (medianoche en Bogotá), ahora]
 */
export const AHORA = '2026-12-12T15:00:00.000Z';

let n = 0;
const ev = (tipo: string, userId: string, entityId: string, creadoEn: string, payload: Record<string, unknown> = {}) => ({
  // Ids con relleno: el desempate por `evento_id` compara texto.
  id: `p-${String(++n).padStart(4, '0')}`,
  userId,
  entityId,
  tipo,
  creadoEn,
  payload,
});
const sesion = (u: string, e: string, en: string, sesionId: string) => ev('sesion_iniciada', u, e, en, { sesionId, tipo: 'leccion', dispositivo: 'movil' });
const califica = (u: string, e: string, en: string, puntaje: number) => ev('sesion_calificada', u, e, en, { sesionId: `s-${u}-${en}`, tipo: 'leccion', puntaje });
const nivel = (u: string, e: string, en: string, habilidad: string, n: number) => ev('nivel_subido', u, e, en, { habilidad, nivel: n });
const cert = (u: string, e: string, en: string) => ev('certificado_emitido', u, e, en, { certificateId: `c-${u}-${en}`, routeId: 'r1', validadoPor: 'm1' });
const apoyo = (u: string, e: string, en: string, ayudo: number | null) => ev('apoyo_usado', u, e, en, { ejercicio: 'respiracion', completado: true, ayudo });
const reporte = (u: string, e: string, en: string, reportId: string, riesgo: boolean) => ev('reporte_enviado', u, e, en, { reportId, categoria: 'otro', riesgo });

export const EVENTOS_PROGRAMA = [
  // ---- ent-a: 30 servidores (meta 3) ----
  ...['a1', 'a2', 'a3', 'a4', 'a5', 'a6'].map((u) => ev('acceso_activado', u, 'ent-a', '2026-02-01T14:00:00.000Z')),
  // a1: dos semanas distintas → recurrente; la sesión repetida (otro evento, mismo sesionId) cuenta una vez
  sesion('a1', 'ent-a', '2026-12-01T14:00:00.000Z', 's-a1-1'),
  sesion('a1', 'ent-a', '2026-12-01T14:00:05.000Z', 's-a1-1'),
  sesion('a1', 'ent-a', '2026-12-09T14:00:00.000Z', 's-a1-2'),
  // a2: dos sesiones en la misma semana ISO (lunes 7 y jueves 10) → activa, no recurrente
  sesion('a2', 'ent-a', '2026-12-08T14:00:00.000Z', 's-a2-1'),
  sesion('a2', 'ent-a', '2026-12-10T14:00:00.000Z', 's-a2-2'),
  // a3: una sesión justo antes de la ventana (no cuenta) y otra dentro
  sesion('a3', 'ent-a', '2026-11-12T14:00:00.000Z', 's-a3-1'),
  sesion('a3', 'ent-a', '2026-11-12T16:00:00.000Z', 's-a3-2'),
  // a4: domingo 6-dic 22:00 en Bogotá (lunes 7 en UTC) y lunes 7 → dos semanas en Bogotá → recurrente
  sesion('a4', 'ent-a', '2026-12-07T03:00:00.000Z', 's-a4-1'),
  sesion('a4', 'ent-a', '2026-12-07T14:00:00.000Z', 's-a4-2'),
  // a5: con acceso y sin sesiones. a6: solo una sesión después del corte
  sesion('a6', 'ent-a', '2026-12-13T14:00:00.000Z', 's-a6-1'),
  // x1: sesión sin evento de acceso → no cuenta como activo
  sesion('x1', 'ent-a', '2026-12-02T14:00:00.000Z', 's-x1-1'),
  // satisfacción del año: 5 y 4 → 4,5 (la de 2025 no cuenta)
  califica('a1', 'ent-a', '2026-12-01T14:05:00.000Z', 5),
  califica('a2', 'ent-a', '2026-06-01T14:05:00.000Z', 4),
  califica('a3', 'ent-a', '2025-12-20T14:05:00.000Z', 2),
  // graduados vigentes: a1 (dos certificados, cuenta una vez) y a2 (dentro de los 12 meses); a3 vencido
  cert('a1', 'ent-a', '2026-03-01T14:00:00.000Z'),
  cert('a1', 'ent-a', '2026-05-01T14:00:00.000Z'),
  cert('a2', 'ent-a', '2025-12-13T00:00:00.000Z'),
  cert('a3', 'ent-a', '2025-11-01T14:00:00.000Z'),
  // niveles: último por persona y habilidad
  nivel('a1', 'ent-a', '2026-05-01T14:00:00.000Z', 'tecnica', 2),
  nivel('a1', 'ent-a', '2026-09-01T14:00:00.000Z', 'tecnica', 3),
  nivel('a2', 'ent-a', '2026-04-01T14:00:00.000Z', 'tecnica', 3),
  nivel('a2', 'ent-a', '2026-10-01T14:00:00.000Z', 'tecnica', 2),
  nivel('a1', 'ent-a', '2026-06-01T14:00:00.000Z', 'socioemocional', 2),
  // mismo instante: desempata el evento_id mayor (el 3)
  nivel('a3', 'ent-a', '2026-07-01T14:00:00.000Z', 'estrategica', 2),
  nivel('a3', 'ent-a', '2026-07-01T14:00:00.000Z', 'estrategica', 3),
  // x1 sin acceso: no entra en la distribución
  nivel('x1', 'ent-a', '2026-07-01T14:00:00.000Z', 'tecnica', 2),
  // apoyo en vivo del año: 3 usos, 2 respondieron, 1 dijo «sí»
  apoyo('a1', 'ent-a', '2026-11-20T14:00:00.000Z', 3),
  apoyo('a2', 'ent-a', '2026-11-21T14:00:00.000Z', 1),
  apoyo('a3', 'ent-a', '2026-11-22T14:00:00.000Z', null),
  apoyo('a4', 'ent-a', '2025-10-22T14:00:00.000Z', 3),
  // reportes: 3 enviados (1 con riesgo), 1 convertido en caso
  reporte('a1', 'ent-a', '2026-11-01T14:00:00.000Z', 'rep-1', true),
  reporte('a2', 'ent-a', '2026-11-02T14:00:00.000Z', 'rep-2', false),
  reporte('a2', 'ent-a', '2026-11-03T14:00:00.000Z', 'rep-3', false),
  ev('reporte_convertido', 'contenido-1', 'ent-a', '2026-11-04T14:00:00.000Z', { reportId: 'rep-2', caseId: 'caso-9' }),

  // ---- ent-b: 10 servidores (meta 1) ----
  ev('acceso_activado', 'b1', 'ent-b', '2026-03-01T14:00:00.000Z'),
  ev('acceso_activado', 'b2', 'ent-b', '2026-03-01T14:00:00.000Z'),
  sesion('b1', 'ent-b', '2026-12-11T14:00:00.000Z', 's-b1-1'),
  cert('b1', 'ent-b', '2026-02-01T14:00:00.000Z'),
  cert('b3', 'ent-b', '2026-07-01T14:00:00.000Z'),

  // ---- ent-z: no está en la lista de entidades del tablero (no debe contar) ----
  ev('acceso_activado', 'z1', 'ent-z', '2026-03-01T14:00:00.000Z'),
  sesion('z1', 'ent-z', '2026-12-11T14:00:00.000Z', 's-z1-1'),
  cert('z1', 'ent-z', '2026-07-01T14:00:00.000Z'),
];

export const ENTIDADES_PROGRAMA = [
  { entityId: 'ent-a', nombre: 'Entidad A', servidores: 30 },
  { entityId: 'ent-b', nombre: 'Entidad B', servidores: 10 },
  { entityId: 'ent-c', nombre: 'Entidad C (sin servidores)', servidores: 0 },
  { entityId: 'ent-d', nombre: 'Entidad D (sin acceso)', servidores: 20 },
];
