import { ProgramDashboardResponse } from '@servigov/contracts';
import { describe, expect, it } from 'vitest';
import { AnaliticaMemoria, metaDeEntidad, ventanasPrograma, type OpcionesTableroPrograma } from '../src';
import { AHORA, ENTIDADES_PROGRAMA, EVENTOS_PROGRAMA } from './programa-eventos';

const cargar = async () => {
  const a = new AnaliticaMemoria();
  const r = await a.registrarLote(EVENTOS_PROGRAMA);
  expect(r.descartados).toEqual([]);
  return a;
};
const base: OpcionesTableroPrograma = { anio: 2026, ahora: AHORA, entidades: ENTIDADES_PROGRAMA, puntos: 20 };
const fila = (t: ProgramDashboardResponse, id: string) => t.entidades.find((e) => e.entityId === id)!;

describe('eventos del programa → fila', () => {
  it('guarda en columnas lo que el tablero necesita (y nada personal)', async () => {
    const a = await cargar();
    const filas = await a.filasDeEntidad('ent-a');
    const porTipo = (tipo: string) => filas.filter((f) => f.tipo === tipo);
    expect(porTipo('sesion_iniciada')[0]).toMatchObject({ sesion_id: 's-a3-1', sesion_tipo: 'leccion', dispositivo: 'movil' });
    expect(porTipo('sesion_calificada')[0]).toMatchObject({ sesion_tipo: 'leccion', puntaje: 2 });
    expect(porTipo('nivel_subido')[0]).toMatchObject({ habilidad: 'tecnica', nivel: 3 });
    expect(porTipo('apoyo_usado').map((f) => [f.ejercicio, f.completado, f.ayudo])).toContainEqual(['respiracion', 1, null]);
    expect(porTipo('reporte_enviado')[0]).toMatchObject({ report_id: 'rep-1', categoria: 'otro', riesgo: 1 });
    expect(porTipo('reporte_convertido')[0]).toMatchObject({ report_id: 'rep-2', case_id: 'caso-9' });
    expect(porTipo('acceso_activado')[0]).toMatchObject({ sesion_id: '', puntaje: null, nivel: null, riesgo: null });
  });

  it('repaso y actividades también se guardan', async () => {
    const a = new AnaliticaMemoria();
    const r = await a.registrarLote([
      { id: 'r-1', userId: 'u', entityId: 'e', tipo: 'repaso_completado', creadoEn: AHORA, payload: { unitId: 'un-1', aciertos: 2, total: 3 } },
      { id: 'r-2', userId: 'u', entityId: 'e', tipo: 'actividad_asistida', creadoEn: AHORA, payload: { activityId: 'act-1' } },
    ]);
    expect(r.aceptados).toBe(2);
    const [rep, act] = await a.filasDeEntidad('e');
    expect(rep).toMatchObject({ unit_id: 'un-1', aciertos: 2, total_preguntas: 3 });
    expect(act).toMatchObject({ activity_id: 'act-1' });
  });
});

describe('ventanas y meta', () => {
  it('año en hora de Bogotá; corte = ahora dentro del año', () => {
    const v = ventanasPrograma(2026, new Date(AHORA));
    expect(new Date(v.inicio).toISOString()).toBe('2026-01-01T05:00:00.000Z');
    expect(new Date(v.corte).toISOString()).toBe(AHORA);
    expect(new Date(v.desde30).toISOString()).toBe('2026-11-12T15:00:00.000Z');
    expect(new Date(v.desde12m).toISOString()).toBe('2025-12-12T15:00:00.000Z');
    expect(v.fraccion).toBeCloseTo(345.4167 / 365, 4);
  });

  it('año pasado: corte al cierre del año y fracción 1; año futuro: fracción 0', () => {
    const pasado = ventanasPrograma(2025, new Date(AHORA));
    expect(new Date(pasado.corte).toISOString()).toBe('2026-01-01T04:59:59.999Z');
    expect(pasado.fraccion).toBe(1);
    const futuro = ventanasPrograma(2027, new Date(AHORA));
    expect(futuro.fraccion).toBe(0);
    expect(new Date(futuro.corte).toISOString()).toBe(AHORA);
  });

  it('meta = techo del 10 % sin errores de coma flotante', () => {
    expect([0, 1, 9, 10, 11, 30, 70, 2000].map(metaDeEntidad)).toEqual([0, 1, 1, 1, 2, 3, 7, 200]);
  });
});

describe('AnaliticaMemoria.tableroPrograma', () => {
  it('cumple el contrato y lleva fuente, corte y datosDeEjemplo', async () => {
    const a = await cargar();
    const t = await a.tableroPrograma(base);
    expect(ProgramDashboardResponse.parse(t)).toEqual(t);
    expect(t).toMatchObject({ fuente: 'memoria', anio: 2026, corte: AHORA, metaAnual: 0.1, datosDeEjemplo: false });
    expect((await a.tableroPrograma({ ...base, datosDeEjemplo: true })).datosDeEjemplo).toBe(true);
    expect(t.entidades.map((e) => e.entityId)).toEqual(['ent-a', 'ent-b', 'ent-c', 'ent-d']);
  });

  it('entidad con datos: acceso, uso, recurrencia, sesiones, satisfacción, graduados y estado', async () => {
    const t = await (await cargar()).tableroPrograma(base);
    expect(fila(t, 'ent-a')).toEqual({
      entityId: 'ent-a',
      nombre: 'Entidad A',
      servidores: 30,
      accesoPct: 20, // 6 / 30
      usoPct: 66.7, // 4 activos / 6 con acceso
      recurrenciaPct: 50, // a1 y a4 / 4 activos
      sesionesPorSemana: 0.4, // 7 / 4 / 4,3
      satisfaccion: 4.5,
      graduadosVigentes: 2,
      meta: 3,
      avanceMetaPct: 66.7,
      estado: 'en_camino', // 2 ≥ 50 % de 3 × 0,946
    });
  });

  it('por encima de la meta: avance con tope 100 y en_meta', async () => {
    const t = await (await cargar()).tableroPrograma(base);
    expect(fila(t, 'ent-b')).toMatchObject({ accesoPct: 20, usoPct: 50, recurrenciaPct: 0, sesionesPorSemana: 0.2, satisfaccion: null, graduadosVigentes: 2, meta: 1, avanceMetaPct: 100, estado: 'en_meta' });
  });

  it('sin servidores: todo null, meta 0 y rezagada', async () => {
    const t = await (await cargar()).tableroPrograma(base);
    expect(fila(t, 'ent-c')).toEqual({
      entityId: 'ent-c', nombre: 'Entidad C (sin servidores)', servidores: 0,
      accesoPct: null, usoPct: null, recurrenciaPct: null, sesionesPorSemana: null, satisfaccion: null,
      graduadosVigentes: 0, meta: 0, avanceMetaPct: null, estado: 'rezagada',
    });
  });

  it('sin acceso: acceso 0 %, uso y recurrencia null, rezagada', async () => {
    const t = await (await cargar()).tableroPrograma(base);
    expect(fila(t, 'ent-d')).toMatchObject({ accesoPct: 0, usoPct: null, recurrenciaPct: null, sesionesPorSemana: null, graduadosVigentes: 0, meta: 2, avanceMetaPct: 0, estado: 'rezagada' });
  });

  it('totales sobre las entidades pedidas (ent-z no cuenta)', async () => {
    const t = await (await cargar()).tableroPrograma(base);
    expect(t.totales).toEqual({
      servidores: 60,
      accesoPct: 13.3, // 8 / 60
      usoPct: 62.5, // 5 / 8
      recurrenciaPct: 40, // 2 / 5
      sesionesPorSemana: 0.4, // 8 / 5 / 4,3
      satisfaccion: 4.5,
      graduadosVigentes: 4,
      meta: 6,
      avanceMetaPct: 66.7,
      entidades: 4,
      puntos: 20,
    });
  });

  it('habilidades por nivel (último nivel; sin evento = nivel 1 para quien tiene acceso)', async () => {
    const t = await (await cargar()).tableroPrograma(base);
    expect(t.habilidades).toEqual([
      { habilidad: 'tecnica', dominioPromedio: null, porNivel: [6, 1, 1] },
      { habilidad: 'socioemocional', dominioPromedio: null, porNivel: [7, 1, 0] },
      { habilidad: 'estrategica', dominioPromedio: null, porNivel: [7, 0, 1] },
    ]);
  });

  it('apoyo en vivo y reportes del año', async () => {
    const t = await (await cargar()).tableroPrograma(base);
    expect(t.apoyoEnVivo).toEqual({ usos: 3, ayudoPct: 50 });
    expect(t.reportes).toEqual({ nuevos: 2, convertidosEnCaso: 1, conRiesgo: 1 });
  });

  it('solo una entidad (vista del enlace): filas y totales de esa entidad', async () => {
    const t = await (await cargar()).tableroPrograma({ ...base, entidades: [ENTIDADES_PROGRAMA[1]!], puntos: 3 });
    expect(t.entidades.map((e) => e.entityId)).toEqual(['ent-b']);
    expect(t.totales).toMatchObject({ servidores: 10, graduadosVigentes: 2, meta: 1, avanceMetaPct: 100, entidades: 1, puntos: 3 });
    expect(t.apoyoEnVivo).toEqual({ usos: 0, ayudoPct: null });
    expect(t.reportes).toEqual({ nuevos: 0, convertidosEnCaso: 0, conRiesgo: 0 });
    expect(t.habilidades[0]!.porNivel).toEqual([2, 0, 0]);
  });

  it('sin entidades: totales en cero y nulls', async () => {
    const t = await (await cargar()).tableroPrograma({ ...base, entidades: [], puntos: 0 });
    expect(ProgramDashboardResponse.parse(t)).toEqual(t);
    expect(t.entidades).toEqual([]);
    expect(t.totales).toMatchObject({ servidores: 0, accesoPct: null, meta: 0, avanceMetaPct: null, entidades: 0 });
  });

  it('año en curso: el estado compara con lo esperado a la fecha', async () => {
    const a = new AnaliticaMemoria();
    const ent = [{ entityId: 'e', nombre: 'E', servidores: 40 }]; // meta 4
    // 2-jul-2026 ≈ mitad del año: esperado ≈ 2, en camino desde 1 graduado
    const mitad = { anio: 2026, ahora: '2026-07-02T17:00:00.000Z', entidades: ent, puntos: 0 };
    expect((await a.tableroPrograma(mitad)).entidades[0]!.estado).toBe('rezagada');
    await a.registrar({ id: 'c1', userId: 'u1', entityId: 'e', tipo: 'certificado_emitido', creadoEn: '2026-06-01T14:00:00.000Z', payload: { certificateId: 'c1', routeId: 'r', validadoPor: 'm' } });
    expect((await a.tableroPrograma(mitad)).entidades[0]!).toMatchObject({ graduadosVigentes: 1, avanceMetaPct: 25, estado: 'en_camino' });
    // El mismo graduado a final de año ya no alcanza (esperado ≈ 3,8)
    expect((await a.tableroPrograma({ ...mitad, ahora: AHORA })).entidades[0]!.estado).toBe('rezagada');
    // Primer día del año: nada esperado todavía
    expect((await a.tableroPrograma({ ...mitad, anio: 2027, ahora: '2027-01-01T05:00:00.000Z' })).entidades[0]!).toMatchObject({ graduadosVigentes: 1, estado: 'en_camino' });
  });

  it('año pasado: corte al 31-dic (las sesiones de diciembre de ese año cuentan)', async () => {
    const a = await cargar();
    const t = await a.tableroPrograma({ ...base, anio: 2025 });
    expect(t.corte).toBe('2026-01-01T04:59:59.999Z');
    // a3 calificó en dic-2025; a2 graduado el 13-dic-2025; a3 graduado en nov-2025 aún vigente
    expect(fila(t, 'ent-a')).toMatchObject({ satisfaccion: 2, graduadosVigentes: 2, accesoPct: 0 });
    expect(t.apoyoEnVivo.usos).toBe(1);
  });
});
