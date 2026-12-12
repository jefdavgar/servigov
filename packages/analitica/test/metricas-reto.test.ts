import { MetricasRetoResponse } from '@servigov/contracts';
import { describe, expect, it } from 'vitest';
import { AnaliticaMemoria, parametrosMetricas, type OpcionesTableroPrograma } from '../src';

/*
 * Métricas del reto con eventos hechos a mano. Corte: 2026-12-12 15:00 UTC.
 * - semanas móviles: s0 = (12-05 15:00, ahora], s1 = (11-28 15:00, 12-05 15:00], s2 = (11-21 15:00, 11-28 15:00]
 * - 30 días: (11-12 15:00, ahora] · certificado vigente: último en (2025-12-12 15:00, ahora]
 * - vence en 60 días: último certificado en (2025-12-12 15:00, 2026-02-10 15:00]
 */
const AHORA = '2026-12-12T15:00:00.000Z';
let n = 0;
const ev = (tipo: string, userId: string, entityId: string, creadoEn: string, payload: Record<string, unknown> = {}) => ({
  id: `m-${String(++n).padStart(4, '0')}`,
  userId,
  entityId,
  tipo,
  creadoEn,
  payload,
});
const acceso = (u: string, en: string, e = 'm-a') => ev('acceso_activado', u, e, en);
const sesion = (u: string, en: string, sesionId: string, tipo: string, e = 'm-a') => ev('sesion_iniciada', u, e, en, { sesionId, tipo, dispositivo: 'movil' });
const califica = (u: string, en: string, puntaje: number, e = 'm-a') => ev('sesion_calificada', u, e, en, { sesionId: `c-${u}-${en}`, tipo: 'practica', puntaje });
const cert = (u: string, en: string, e = 'm-a') => ev('certificado_emitido', u, e, en, { certificateId: `c-${u}-${en}`, routeId: 'r1', validadoPor: 'mentora-1' });

const EVENTOS = [
  // u1: activa las 3 semanas seguidas; primera lección 2 h después de activar; último certificado por vencer
  acceso('u1', '2026-11-01T14:00:00.000Z'),
  sesion('u1', '2026-11-01T16:00:00.000Z', 's-u1-0', 'leccion'), // fuera de 30 días
  sesion('u1', '2026-11-25T14:00:00.000Z', 's-u1-1', 'clase'), // s2
  sesion('u1', '2026-12-01T14:00:00.000Z', 's-u1-2', 'leccion'), // s1
  sesion('u1', '2026-12-01T14:00:05.000Z', 's-u1-2', 'leccion'), // mismo sesionId: cuenta una vez
  sesion('u1', '2026-12-08T14:00:00.000Z', 's-u1-3', 'practica'), // s0
  califica('u1', '2026-12-08T14:10:00.000Z', 5),
  califica('u1', '2026-12-01T14:10:00.000Z', 4),
  califica('u1', '2025-12-01T14:10:00.000Z', 1), // de 2025: no cuenta
  cert('u1', '2025-01-01T14:00:00.000Z'),
  cert('u1', '2026-01-15T14:00:00.000Z'), // el último manda: vigente y por vencer
  // u2: primera lección a los 4 días; vuelve esta semana; certificado vencido
  acceso('u2', '2026-12-01T14:00:00.000Z'),
  sesion('u2', '2026-12-05T14:00:00.000Z', 's-u2-1', 'leccion'), // s1 (antes de las 15:00)
  sesion('u2', '2026-12-10T14:00:00.000Z', 's-u2-2', 'practica'), // s0
  califica('u2', '2026-12-10T14:10:00.000Z', 3),
  cert('u2', '2025-12-10T14:00:00.000Z'),
  // u3: empezó tarde (19 días); solo la semana pasada; certificado vigente sin riesgo de vencer
  acceso('u3', '2026-10-01T14:00:00.000Z'),
  sesion('u3', '2026-10-20T14:00:00.000Z', 's-u3-1', 'leccion'), // fuera de 30 días
  sesion('u3', '2026-12-02T14:00:00.000Z', 's-u3-2', 'practica'), // s1
  califica('u3', '2026-12-02T14:10:00.000Z', 2),
  cert('u3', '2026-06-01T14:00:00.000Z'),
  // u4: sesión justo en el límite (12-05 15:00 es de s1, no de s0) y otra después del corte
  acceso('u4', '2026-12-01T14:00:00.000Z'),
  sesion('u4', '2026-12-05T15:00:00.000Z', 's-u4-1', 'practica'),
  sesion('u4', '2026-12-13T14:00:00.000Z', 's-u4-2', 'leccion'),
  // u5: certificado en el último instante de «por vencer»; u6: en el último instante de «vencido»
  sesion('u5', '2026-12-09T14:00:00.000Z', 's-u5-1', 'leccion'), // sin acceso_activado: no cuenta como activo
  cert('u5', '2026-02-10T15:00:00.000Z'),
  cert('u6', '2025-12-12T15:00:00.000Z'),
  // otra entidad que el tablero no pide
  acceso('z1', '2026-03-01T14:00:00.000Z', 'm-z'),
  sesion('z1', '2026-12-09T14:00:00.000Z', 's-z1-1', 'leccion', 'm-z'),
  cert('z1', '2026-07-01T14:00:00.000Z', 'm-z'),
];

const ENTIDADES = [
  { entityId: 'm-a', nombre: 'Entidad A', servidores: 10 },
  { entityId: 'm-b', nombre: 'Entidad B (sin servidores)', servidores: 0 },
  { entityId: 'm-c', nombre: 'Entidad C (sin actividad)', servidores: 5 },
];
const base: OpcionesTableroPrograma = { anio: 2026, ahora: AHORA, entidades: ENTIDADES, puntos: 3 };

const cargar = async () => {
  const a = new AnaliticaMemoria();
  const r = await a.registrarLote(EVENTOS);
  expect(r.descartados).toEqual([]);
  return a;
};

describe('ventanas de las métricas del reto', () => {
  it('semanas móviles contra el corte y límite de «vence en 60 días»', () => {
    const { parametros: p } = parametrosMetricas(base);
    const iso = (ms: number) => new Date(ms).toISOString();
    expect([p.desde7, p.desde14, p.desde21, p.desde30, p.desde12m, p.venceHasta].map(iso)).toEqual([
      '2026-12-05T15:00:00.000Z',
      '2026-11-28T15:00:00.000Z',
      '2026-11-21T15:00:00.000Z',
      '2026-11-12T15:00:00.000Z',
      '2025-12-12T15:00:00.000Z',
      '2026-02-10T15:00:00.000Z',
    ]);
  });
});

describe('AnaliticaMemoria.metricasReto', () => {
  it('cumple el contrato y respeta las entidades pedidas y los datos de ejemplo', async () => {
    const a = await cargar();
    const t = await a.metricasReto(base);
    expect(MetricasRetoResponse.parse(t)).toEqual(t);
    expect(t).toMatchObject({ fuente: 'memoria', anio: 2026, corte: AHORA, datosDeEjemplo: false });
    expect(t.entidades.map((e) => e.entityId)).toEqual(['m-a', 'm-b', 'm-c']);
    expect((await a.metricasReto({ ...base, datosDeEjemplo: true })).datosDeEjemplo).toBe(true);
  });

  it('acceso: activaron, horas hasta la primera lección y quienes empezaron en 7 días', async () => {
    const t = await (await cargar()).metricasReto(base);
    // 4 con acceso (u1-u4) de 10; primera lección: u1 2 h, u2 96 h, u3 456 h → 184,7 h; ≤ 7 días: u1 y u2 de 4
    expect(t.entidades[0]!.acceso).toEqual({ conAcceso: 4, activaronPct: 40, primeraLeccionHoras: 184.7, empezaron7dPct: 50 });
  });

  it('uso: activos de 7 y 30 días y lecciones y prácticas por semana', async () => {
    const t = await (await cargar()).metricasReto(base);
    expect(t.entidades[0]!.uso).toEqual({
      activos7d: 2, // u1 y u2 (u4 en el límite cuenta en la semana anterior; su sesión del 13 es posterior al corte)
      activos30d: 4, // u1, u2, u3, u4
      activos7dPct: 50,
      activos30dPct: 100,
      leccionesPorSemana: 0.7, // 3 (u1: clase + lección sin duplicar; u2: lección) / 4,3
      practicasPorSemana: 0.9, // 4 (u1, u2, u3, u4) / 4,3
    });
  });

  it('recurrencia: volvió la semana siguiente y racha de 3 semanas', async () => {
    const t = await (await cargar()).metricasReto(base);
    // semana anterior: u1, u2, u3, u4 · esta semana: u1 y u2 · las 3 semanas: solo u1
    expect(t.entidades[0]!.recurrencia).toEqual({ volvioPct: 50, rachaPct: 25 });
  });

  it('satisfacción: promedio del año y % de 4 o 5 (la calificación del 2025 no cuenta)', async () => {
    const t = await (await cargar()).metricasReto(base);
    expect(t.entidades[0]!.satisfaccion).toEqual({ promedio: 3.5, satisfechosPct: 50, calificaciones: 4 });
  });

  it('recertificación: el último certificado manda y los límites son exactos', async () => {
    const t = await (await cargar()).metricasReto(base);
    // vigentes: u1 (ene-26), u3 (jun-26), u5 (justo 10-feb-26) · por vencer: u1 y u5 · vencidos: u2 y u6 (justo 12-dic-25 15:00)
    expect(t.entidades[0]!.recertificacion).toEqual({ vigentes: 3, porVencer: 2, vencidos: 2 });
  });

  it('sin servidores o sin actividad: nulos, nunca NaN, y todo en cero', async () => {
    const t = await (await cargar()).metricasReto(base);
    const vacio = {
      acceso: { conAcceso: 0, activaronPct: null, primeraLeccionHoras: null, empezaron7dPct: null },
      uso: { activos7d: 0, activos30d: 0, activos7dPct: null, activos30dPct: null, leccionesPorSemana: null, practicasPorSemana: null },
      recurrencia: { volvioPct: null, rachaPct: null },
      satisfaccion: { promedio: null, satisfechosPct: null, calificaciones: 0 },
      recertificacion: { vigentes: 0, porVencer: 0, vencidos: 0 },
    };
    expect(t.entidades[1]).toEqual({ entityId: 'm-b', nombre: 'Entidad B (sin servidores)', servidores: 0, ...vacio });
    expect(t.entidades[2]).toEqual({ entityId: 'm-c', nombre: 'Entidad C (sin actividad)', servidores: 5, ...vacio, acceso: { ...vacio.acceso, activaronPct: 0 } });
  });

  it('totales sobre las entidades pedidas (m-z no cuenta)', async () => {
    const t = await (await cargar()).metricasReto(base);
    expect(t.totales).toMatchObject({
      entidades: 3,
      servidores: 15,
      acceso: { conAcceso: 4, activaronPct: 26.7 },
      uso: { activos7d: 2, activos30d: 4 },
      satisfaccion: { promedio: 3.5, calificaciones: 4 },
      recertificacion: { vigentes: 3, porVencer: 2, vencidos: 2 },
    });
  });

  it('año pasado: el corte cae al cierre de ese año', async () => {
    const t = await (await cargar()).metricasReto({ ...base, anio: 2025 });
    expect(t.corte).toBe('2026-01-01T04:59:59.999Z');
    expect(t.totales.acceso.conAcceso).toBe(0); // ningún acceso ocurrió antes del 2026
  });
});
