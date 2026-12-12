import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PuntoAtencion, Unit } from '@servigov/contracts';
import { createDb, createRepos, seed, SEED, type DbHandle, type Repos } from '../src';
import { cargarUnidades } from '../src/seed-programa';

let h: DbHandle;
let repos: Repos;

beforeAll(async () => {
  h = createDb();
  await h.migrate();
  await seed(h.db);
  repos = createRepos(h.db);
});
afterAll(() => h.close());

describe('programa (semillas y repositorios)', () => {
  it('las unidades actuales traen habilidad y nivel; la ruta del programa suma clase + quiz por unidad', async () => {
    const base = await repos.routeContent(SEED.route);
    expect(base.map((u) => [Unit.parse(u.unidad).habilidad, u.unidad.nivel])).toEqual([
      ['socioemocional', 1],
      ['tecnica', 1],
      ['tecnica', 1],
      ['tecnica', 2],
      ['socioemocional', 2],
    ]);
    const programa = await repos.routeContent(SEED.programRoute);
    const nuevas = programa.slice(base.length);
    expect(nuevas).toHaveLength(cargarUnidades().length);
    for (const u of nuevas) {
      expect(u.obligatoria).toBe(false);
      expect(u.lecciones.map((l) => l.tipo)).toEqual(['clase', 'quiz']);
      expect((u.lecciones[1]!.contenido['preguntas'] as unknown[]).length).toBeGreaterThan(0);
    }
  });

  it('puntos y enlace de ejemplo', async () => {
    expect((await repos.listPuntos()).map((p) => PuntoAtencion.parse(p))).not.toHaveLength(0);
    expect(await repos.findUserByEmail(SEED.emails.enlace)).toMatchObject({ rol: 'enlace', entityId: SEED.entity });
  });

  it('XP idempotente por refId', async () => {
    const x = { userId: SEED.users.andres, motivo: 'leccion_completada' as const, xp: 10, refId: 'l1', creadoEn: new Date() };
    expect(await repos.addXp(h.db, x)).toBe(true);
    expect(await repos.addXp(h.db, x)).toBe(false);
    expect(await repos.addXp(h.db, { ...x, motivo: 'quiz_perfecto', xp: 5 })).toBe(true);
    expect(await repos.xpTotal(SEED.users.andres)).toBe(15);
  });

  it('repasos: rondas una sola vez y se completan una sola vez', async () => {
    const fechas = [new Date('2026-12-09T05:00:00Z'), new Date('2026-12-17T05:00:00Z'), new Date('2027-01-13T05:00:00Z')];
    expect(await repos.ensureRepasos(h.db, SEED.users.andres, SEED.units[0], fechas)).toBe(3);
    expect(await repos.ensureRepasos(h.db, SEED.users.andres, SEED.units[0], fechas)).toBe(0);
    const [r] = await repos.repasosPendientes(SEED.users.andres, new Date('2026-12-10T05:00:00Z'));
    expect(r).toMatchObject({ habilidad: 'socioemocional', r: { ronda: 1 } });
    expect(await repos.completeRepaso(h.db, r!.r.id, { aciertos: 1, total: 1, hechoEn: new Date() })).toBe(true);
    expect(await repos.completeRepaso(h.db, r!.r.id, { aciertos: 1, total: 1, hechoEn: new Date() })).toBe(false);
  });
});
