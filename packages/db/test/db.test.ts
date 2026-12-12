import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Attempt, Case, Lesson, User } from '@servigov/contracts';
import { createDb, createRepos, seed, SEED, type DbHandle, type Repos } from '../src';

let h: DbHandle;
let repos: Repos;

beforeAll(async () => {
  h = createDb();
  await h.migrate();
  await seed(h.db);
  repos = createRepos(h.db);
});
afterAll(() => h.close());

describe('db', () => {
  it('migra y siembra la demo con formas válidas del contrato', async () => {
    const laura = await repos.findUserByEmail('  LAURA.GOMEZ@tramites.example ');
    expect(laura && User.parse(laura)).toMatchObject({ rol: 'servidor', mentorId: SEED.users.marta });
    const roles = (await repos.listUsers(SEED.entity)).map((u) => u.rol).sort();
    expect(roles).toEqual(['admin', 'contenido', 'contenido', 'enlace', 'mentora', 'servidor', 'servidor']);

    const content = await repos.routeContent(SEED.route);
    expect(content).toHaveLength(5);
    expect(content.filter((u) => u.obligatoria)).toHaveLength(3);
    const tipos = new Set(content.flatMap((u) => u.lecciones.map((l) => Lesson.parse(l).tipo)));
    expect([...tipos].sort()).toEqual(['clase', 'practica', 'quiz', 'video']);
    expect(content.flatMap((u) => u.casos.map((c) => Case.parse(c)))).toHaveLength(4);
  });

  it('el código se consume una sola vez', async () => {
    const code = await repos.createLoginCode(SEED.users.laura, 'hash', new Date(Date.now() + 60_000));
    expect(await repos.consumeLoginCode(code.id, new Date())).toBe(true);
    expect(await repos.consumeLoginCode(code.id, new Date())).toBe(false);
    expect(await repos.registerFailedCode(code.id)).toBe(1);
  });

  it('un intento solo cambia de estado desde el estado esperado y no acepta mensajes fuera de curso', async () => {
    const a = await repos.createAttempt({ userId: SEED.users.laura, caseId: SEED.cases.empatia, modo: 'chat', transcripcion: [] });
    expect(Attempt.parse(a).estado).toBe('en_curso');
    const msg = { id: 'm1', role: 'servidor' as const, isAi: false, texto: 'Hola', creadoEn: new Date().toISOString() };
    expect((await repos.appendMessages(a.id, [msg]))?.transcripcion).toHaveLength(1);
    expect(await repos.setAttemptState(h.db, a.id, 'en_revision', 'validado')).toBeNull();
    expect((await repos.setAttemptState(h.db, a.id, 'en_curso', 'propuesta_ia'))?.estado).toBe('propuesta_ia');
    expect(await repos.appendMessages(a.id, [msg])).toBeNull();
    await repos.addAttemptFlags(h.db, a.id, ['evaluacion_invalida']);
    await repos.addAttemptFlags(h.db, a.id, ['evaluacion_invalida']);
    expect((await repos.getAttemptRow(a.id))?.banderas).toEqual(['evaluacion_invalida']);
    await repos.clearAttemptFlag(h.db, a.id, 'evaluacion_invalida');
    expect((await repos.getAttemptRow(a.id))?.banderas).toEqual([]);
  });

  it('la base rechaza un intento sin lección ni caso', async () => {
    await expect(
      h.db.insert((await import('../src/schema')).attempts).values({ userId: SEED.users.laura, modo: 'chat' }),
    ).rejects.toThrow();
  });
});
