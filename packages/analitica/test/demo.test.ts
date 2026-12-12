import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AnalyticsEvent } from '@servigov/contracts';
import { describe, expect, it } from 'vitest';
import { AnaliticaClickHouse, AnaliticaMemoria, borrarDemo, cargarDemo, DEMO_PREFIJO, generarDemo, leerNombresEntidades, type ClickHouseLike } from '../src';

const ahora = new Date('2026-12-12T15:00:00.000Z');
const demo = generarDemo({ semilla: 7, ahora });

/** Todos los valores de texto que parecen ids (para revisar el prefijo). */
const ids = (e: AnalyticsEvent): string[] => [
  e.id,
  e.userId,
  e.entityId,
  ...Object.entries(e.payload)
    .filter(([k, v]) => /Id$|^validadoPor$/.test(k) && typeof v === 'string')
    .map(([, v]) => v as string),
];

describe('generarDemo', () => {
  it('~2.000 servidores en 61 entidades y 20 puntos', () => {
    expect(demo.entidades).toHaveLength(61);
    expect(demo.puntos).toBe(20);
    expect(demo.entidades.reduce((s, e) => s + e.servidores, 0)).toBe(2000);
    expect(Math.min(...demo.entidades.map((e) => e.servidores))).toBeGreaterThanOrEqual(6);
    // Con content/programa/entidades.json usa esos nombres; sin él, «Entidad NN».
    const nombres = leerNombresEntidades();
    expect(demo.entidades[0]).toMatchObject({ entityId: 'demo-ent-01', nombre: nombres?.[0] ?? 'Entidad 01' });
    expect(demo.entidades[60]!.nombre).toBe(nombres?.[60] ?? 'Entidad 61');
  });

  it('determinista con la semilla; otra semilla da otros datos', () => {
    expect(generarDemo({ semilla: 7, ahora })).toEqual(demo);
    expect(generarDemo({ semilla: 8, ahora }).entidades).not.toEqual(demo.entidades);
    // Las entidades no dependen de la fecha (los denominadores no cambian de un día a otro)
    expect(generarDemo({ semilla: 7, ahora: new Date('2027-02-01T12:00:00Z') }).entidades).toEqual(demo.entidades);
  });

  it('eventos válidos, todos los ids con prefijo demo- y dentro del último año', () => {
    expect(demo.eventos.length).toBeGreaterThan(10_000);
    const desde = ahora.getTime() - 366 * 24 * 3600 * 1000;
    for (const e of demo.eventos) {
      AnalyticsEvent.parse(e);
      for (const id of ids(e)) expect(id.startsWith(DEMO_PREFIJO)).toBe(true);
      const t = Date.parse(e.creadoEn);
      expect(t).toBeLessThanOrEqual(ahora.getTime());
      // Los certificados ya vencidos (recertificación) pueden tener hasta ~20 meses (y su acceso y primera lección, un poco más).
      expect(t).toBeGreaterThan(['certificado_emitido', 'acceso_activado', 'sesion_iniciada'].includes(e.tipo) ? desde - 240 * 24 * 3600 * 1000 : desde);
    }
    expect(new Set(demo.eventos.map((e) => e.id)).size).toBe(demo.eventos.length);
    const tipos = new Set(demo.eventos.map((e) => e.tipo));
    for (const t of ['acceso_activado', 'sesion_iniciada', 'sesion_calificada', 'nivel_subido', 'certificado_emitido', 'apoyo_usado', 'reporte_enviado', 'reporte_convertido']) {
      expect(tipos).toContain(t);
    }
  });

  it('distribución realista: entidades en meta, en camino y rezagadas', async () => {
    const a = new AnaliticaMemoria();
    expect((await a.registrarLote(demo.eventos)).descartados).toEqual([]);
    const t = await a.tableroPrograma({ anio: 2026, ahora, entidades: demo.entidades, puntos: demo.puntos, datosDeEjemplo: true });
    const cuenta = (estado: string) => t.entidades.filter((e) => e.estado === estado).length;
    expect(cuenta('en_meta')).toBeGreaterThanOrEqual(8);
    expect(cuenta('en_camino')).toBeGreaterThanOrEqual(8);
    expect(cuenta('rezagada')).toBeGreaterThanOrEqual(8);
    expect(t.totales.accesoPct).toBeGreaterThan(50);
    expect(t.totales.accesoPct).toBeLessThan(90);
    expect(t.totales.usoPct).toBeGreaterThan(30);
    expect(t.totales.recurrenciaPct).toBeGreaterThan(20);
    expect(t.totales.satisfaccion).toBeGreaterThan(3.4);
    expect(t.totales.satisfaccion).toBeLessThan(4.7);
    expect(t.apoyoEnVivo.usos).toBeGreaterThan(100);
    expect(t.reportes.conRiesgo).toBeGreaterThan(0);
    expect(t.habilidades.every((h) => h.porNivel[1] > 0 && h.porNivel[2] > 0)).toBe(true);
  });

  it('métricas del reto con datos de ejemplo: todo tiene valor y es coherente', async () => {
    const a = new AnaliticaMemoria();
    await a.registrarLote(demo.eventos);
    const o = { anio: 2026, ahora, entidades: demo.entidades, puntos: demo.puntos, datosDeEjemplo: true };
    const m = await a.metricasReto(o);
    const t = m.totales;
    expect(m.datosDeEjemplo).toBe(true);
    expect(t.acceso.activaronPct).toBeGreaterThan(50);
    expect(t.acceso.primeraLeccionHoras).toBeGreaterThan(0);
    expect(t.acceso.primeraLeccionHoras).toBeLessThan(24 * 30);
    expect(t.acceso.empezaron7dPct).toBeGreaterThan(40);
    expect(t.uso.activos30dPct).toBeGreaterThan(t.uso.activos7dPct!);
    expect(t.uso.leccionesPorSemana).toBeGreaterThan(0);
    expect(t.uso.practicasPorSemana).toBeGreaterThan(0);
    expect(t.recurrencia.volvioPct).toBeGreaterThan(10);
    expect(t.recurrencia.rachaPct).toBeGreaterThan(0);
    expect(t.recurrencia.rachaPct!).toBeLessThan(t.recurrencia.volvioPct!);
    expect(t.satisfaccion.promedio).toBeGreaterThan(3.4);
    expect(t.satisfaccion.satisfechosPct).toBeGreaterThan(40);
    expect(t.recertificacion.porVencer).toBeGreaterThan(0);
    expect(t.recertificacion.vencidos).toBeGreaterThan(0);
    expect(t.recertificacion.porVencer).toBeLessThanOrEqual(t.recertificacion.vigentes);
    // Los vigentes del tablero del programa son los mismos de la recertificación.
    expect(t.recertificacion.vigentes).toBe((await a.tableroPrograma(o)).totales.graduadosVigentes);
  });

  it('usa los nombres que se le den (o los de content/programa/entidades.json)', () => {
    const d = generarDemo({ semilla: 7, ahora, nombres: ['Secretaría A', 'Secretaría B'] });
    expect(d.entidades.slice(0, 3).map((e) => e.nombre)).toEqual(['Secretaría A', 'Secretaría B', 'Entidad 03']);
  });
});

describe('leerNombresEntidades', () => {
  it('lista de textos, de objetos con nombre o { entidades: [...] }; null si no existe', () => {
    const dir = mkdtempSync(join(tmpdir(), 'servigov-nombres-'));
    const f = join(dir, 'entidades.json');
    writeFileSync(f, JSON.stringify(['A', 'B']));
    expect(leerNombresEntidades(f)).toEqual(['A', 'B']);
    writeFileSync(f, JSON.stringify([{ nombre: 'C' }, { id: 'x' }]));
    expect(leerNombresEntidades(f)).toEqual(['C']);
    writeFileSync(f, JSON.stringify({ entidades: [{ nombre: 'D' }] }));
    expect(leerNombresEntidades(f)).toEqual(['D']);
    writeFileSync(f, '{roto');
    expect(leerNombresEntidades(f)).toBeNull();
    expect(leerNombresEntidades(join(dir, 'no-existe.json'))).toBeNull();
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('cargarDemo / borrarDemo (ClickHouse simulado)', () => {
  const doble = () => {
    const comandos: string[] = [];
    const lotes: number[] = [];
    const client: ClickHouseLike = {
      command: async ({ query }) => void comandos.push(query),
      insert: async ({ values }) => void lotes.push(values.length),
      query: async () => ({ json: async <T,>() => [{ n: '123' }] as T[] }),
      close: async () => {},
    };
    return { client, comandos, lotes };
  };

  it('borra por prefijo (síncrono) antes de cargar e inserta por lotes', async () => {
    const d = doble();
    const r = await cargarDemo(new AnaliticaClickHouse(d.client), d.client, { demo, lote: 5000 });
    const borrado = d.comandos.find((c) => c.includes('DELETE'))!;
    expect(borrado).toBe(`ALTER TABLE servigov.eventos DELETE WHERE startsWith(entity_id, 'demo-') OR startsWith(evento_id, 'demo-') SETTINGS mutations_sync = 2`);
    expect(d.comandos.indexOf(borrado)).toBeGreaterThan(-1);
    expect(d.lotes.reduce((s, n) => s + n, 0)).toBe(demo.eventos.length);
    expect(Math.max(...d.lotes)).toBeLessThanOrEqual(5000);
    expect(r).toEqual({ insertados: demo.eventos.length, enClickHouse: 123 });
  });

  it('borrarDemo devuelve cuántos quedan con el prefijo', async () => {
    const d = doble();
    expect(await borrarDemo(d.client)).toEqual({ quedan: 123 });
    expect(d.comandos).toHaveLength(1);
  });
});
