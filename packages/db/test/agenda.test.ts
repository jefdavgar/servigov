import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { esDiaDeSesion, fechaDeBogota, FRANJAS_HORA } from '@servigov/contracts';
import { createDb, createRepos, seed, SEED, type DbHandle, type Repos } from '../src';

let h: DbHandle;
let repos: Repos;

beforeAll(async () => {
  h = createDb();
  await h.migrate();
  await seed(h.db, { demo: true });
  repos = createRepos(h.db);
});
afterAll(() => h.close());

describe('agenda: siembra de demo', () => {
  it('Laura tiene 1 sesión y Julián 2, en días de sesión futuros y franjas válidas; la entidad de Paula las ve', async () => {
    const laura = await repos.findUserByEmail('laura.gomez@tramites.example');
    const julian = await repos.findUserByEmail('julian.pardo@tramites.example');
    const paula = await repos.findUserByEmail('paula.ortiz@tramites.example');
    expect(paula?.rol).toBe('enlace');
    const deLaura = await repos.agendaDeServidor(laura!.id);
    const deJulian = await repos.agendaDeServidor(julian!.id);
    expect([deLaura.length, deJulian.length]).toEqual([1, 2]);
    const hoy = fechaDeBogota(new Date());
    for (const s of [...deLaura, ...deJulian]) {
      expect(s.fecha > hoy).toBe(true);
      expect(esDiaDeSesion(s.fecha, new Set())).toBe(true);
      expect(FRANJAS_HORA).toContain(s.hora);
      expect(s.entityId).toBe(paula!.entityId);
    }
    expect(deJulian.map((s) => s.numero)).toEqual([1, 2]);
    expect(deJulian[1]!.fecha > deJulian[0]!.fecha).toBe(true);
    expect((await repos.agendaDeEntidad(paula!.entityId)).length).toBe(3);
    expect((await repos.agendaServidores(paula!.entityId)).map((p) => p.nombre)).toEqual(['Andrés Rincón', 'Julián Pardo', 'Laura Gómez']);
  });

  it('reservar es atómico: cupo, un día por persona y un número por persona', async () => {
    const andres = (await repos.findUserByEmail('andres.rincon@tramites.example'))!;
    const nueva = (n: number, fecha: string, hora: string, capacidad = 1) => ({ userId: andres.id, entityId: SEED.entity, numero: n, fecha, hora, capacidad, now: new Date() });
    expect((await repos.agendaReservar(nueva(1, '2031-03-04', '07:00'))).ok).toBe(true);
    expect(await repos.agendaReservar(nueva(2, '2031-03-04', '08:30'))).toEqual({ ok: false, conflicto: 'mismo_dia' });
    expect(await repos.agendaReservar(nueva(1, '2031-03-05', '08:30'))).toEqual({ ok: false, conflicto: 'numero_ocupado' });
    const laura = (await repos.findUserByEmail('laura.gomez@tramites.example'))!;
    expect(await repos.agendaReservar({ ...nueva(2, '2031-03-04', '07:00'), userId: laura.id })).toEqual({ ok: false, conflicto: 'sin_cupo' });
  });
});
