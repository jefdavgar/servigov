import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CriterionId, Skill, SkillLevel } from '@servigov/contracts';
import type { Db } from './client';
import * as s from './schema';

/*
 * Semillas del programa «Cuidadores de la Confianza». Lee `content/programa/{unidades,puntos,
 * entidades}.json` (los escribe el frente de contenido, formato en docs/specs.md) y, si un archivo
 * no existe, usa el fixture pequeño de `src/fixtures/` con el mismo formato. Todo es de ejemplo.
 * Los ids salen de un hash de la clave: estables entre siembras.
 */

const CONTENT_DIR = fileURLToPath(new URL('../../../content/programa/', import.meta.url));
const FIXTURES_DIR = fileURLToPath(new URL('./fixtures/', import.meta.url));

export const PROGRAMA_SEED = {
  /** Ruta del programa: las unidades actuales más las del programa (nadie inscrito por defecto). */
  route: '00000000-0000-4000-8000-000000000202',
  enlace: { id: '00000000-0000-4000-8000-000000000107', email: 'paula.ortiz@tramites.example', nombre: 'Paula Ortiz' },
  /** Segunda persona de contenido: cuatro ojos (quien crea un borrador no lo aprueba). */
  contenido2: { id: '00000000-0000-4000-8000-000000000108', email: 'camila.ortiz@tramites.example', nombre: 'Camila Ortiz' },
  /** Servidor de demo inscrito en la ruta del programa, con racha y avance de ejemplo. */
  demo: { id: '00000000-0000-4000-8000-000000000109', email: 'julian.pardo@tramites.example', nombre: 'Julián Pardo' },
} as const;

export interface UnidadPrograma {
  clave: string;
  habilidad: Skill;
  nivel: number;
  titulo: string;
  criterioPrincipal: CriterionId;
  resumen: string;
  preguntas: { enunciado: string; opciones: string[]; correcta: number }[];
}

/** uuid estable a partir de una clave (formato v5 sobre sha1). */
export function idEstable(clave: string): string {
  const h = createHash('sha1').update(`servigov:programa:${clave}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** `content/programa/<archivo>` si existe; si no, el fixture. Acepta un arreglo o `{ <clave>: [...] }`. */
function cargar(archivo: string, clave: string): { origen: string; items: Record<string, unknown>[] } {
  const enContenido = `${CONTENT_DIR}${archivo}`;
  const origen = existsSync(enContenido) ? enContenido : `${FIXTURES_DIR}${archivo}`;
  const raw = JSON.parse(readFileSync(origen, 'utf8')) as unknown;
  const items = Array.isArray(raw) ? raw : (raw as Record<string, unknown> | null)?.[clave];
  if (!Array.isArray(items)) throw new Error(`${origen}: se esperaba un arreglo (o { "${clave}": [...] })`);
  return { origen, items: items as Record<string, unknown>[] };
}

const texto = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;

export function cargarUnidades(): UnidadPrograma[] {
  const { origen, items } = cargar('unidades.json', 'unidades');
  return items.map((u, i) => {
    const fail = (msg: string): never => {
      throw new Error(`${origen} [${i}]: ${msg}`);
    };
    const preguntas = Array.isArray(u['preguntas']) ? (u['preguntas'] as Record<string, unknown>[]) : fail('faltan preguntas');
    return {
      clave: texto(u['clave']) ? u['clave'] : fail('falta clave'),
      habilidad: Skill.safeParse(u['habilidad']).data ?? fail('habilidad inválida'),
      nivel: SkillLevel.safeParse(u['nivel']).data ?? fail('nivel inválido (1-3)'),
      titulo: texto(u['titulo']) ? u['titulo'] : fail('falta título'),
      criterioPrincipal: CriterionId.safeParse(u['criterioPrincipal']).data ?? fail('criterioPrincipal inválido'),
      resumen: texto(u['resumen']) ? u['resumen'] : fail('falta resumen'),
      preguntas: preguntas.map((p, j) => {
        const opciones = Array.isArray(p['opciones']) && p['opciones'].every(texto) ? (p['opciones'] as string[]) : fail(`pregunta ${j}: opciones inválidas`);
        const correcta = typeof p['correcta'] === 'number' && Number.isInteger(p['correcta']) && p['correcta'] >= 0 && p['correcta'] < opciones.length ? p['correcta'] : fail(`pregunta ${j}: correcta inválida`);
        return { enunciado: texto(p['enunciado']) ? p['enunciado'] : fail(`pregunta ${j}: falta enunciado`), opciones, correcta };
      }),
    };
  });
}

/** Habilidad y nivel de las 5 unidades de la demo, en su orden. */
export const HABILIDAD_UNIDADES_DEMO: readonly { habilidad: Skill; nivel: number }[] = [
  { habilidad: 'socioemocional', nivel: 1 },
  { habilidad: 'tecnica', nivel: 1 },
  { habilidad: 'tecnica', nivel: 1 },
  { habilidad: 'tecnica', nivel: 2 },
  { habilidad: 'socioemocional', nivel: 2 },
];

/** Entidades, puntos, unidades del programa (clase + quiz), su ruta y el usuario enlace. */
export async function seedPrograma(db: Db, opts: { entityId: string; baseUnits: readonly { id: string; obligatoria: boolean }[]; ahora?: Date; demo?: boolean }) {
  const entidades = cargar('entidades.json', 'entidades').items.filter((e) => texto(e['nombre']));
  if (entidades.length) {
    await db.insert(s.entities).values(
      entidades.map((e) => {
        const codigo = texto(e['codigoSigep']) ? e['codigoSigep'] : null;
        return { id: idEstable(`entidad:${codigo ?? e['nombre']}`), nombre: e['nombre'] as string, codigoSigep: codigo };
      }),
    ).onConflictDoNothing();
  }

  const puntos = cargar('puntos.json', 'puntos').items.filter((p) => texto(p['nombre']));
  if (puntos.length) {
    await db.insert(s.puntos).values(
      puntos.map((p) => ({
        id: idEstable(`punto:${p['nombre']}`),
        nombre: p['nombre'] as string,
        tipo: (p['tipo'] === 'supercade' || p['tipo'] === 'cade' ? p['tipo'] : 'otro') as 'supercade' | 'cade' | 'otro',
        localidad: texto(p['localidad']) ? p['localidad'] : null,
      })),
    ).onConflictDoNothing();
  }

  const unidades = cargarUnidades();
  const ordenadas = unidades.toSorted((a, b) => a.nivel - b.nivel || a.habilidad.localeCompare(b.habilidad));
  if (ordenadas.length) {
    await db.insert(s.units).values(
      ordenadas.map((u, i) => ({ id: idEstable(`unidad:${u.clave}`), titulo: u.titulo, criterioPrincipal: u.criterioPrincipal, orden: 100 + i, habilidad: u.habilidad, nivel: u.nivel })),
    );
    await db.insert(s.lessons).values(
      ordenadas.flatMap((u) => {
        const unitId = idEstable(`unidad:${u.clave}`);
        return [
          { id: idEstable(`leccion:${u.clave}:clase`), unitId, tipo: 'clase' as const, titulo: `${u.titulo}: clase con Sofía`, orden: 1, contenido: { resumen: u.resumen, guion: [u.resumen] } },
          {
            id: idEstable(`leccion:${u.clave}:quiz`),
            unitId,
            tipo: 'quiz' as const,
            titulo: `${u.titulo}: quiz`,
            orden: 2,
            contenido: { preguntas: u.preguntas.map((p, j) => ({ id: `${u.clave}-q${j + 1}`, texto: p.enunciado, opciones: p.opciones, correcta: p.correcta })) },
          },
        ];
      }),
    );
  }

  await db.insert(s.routes).values({ id: PROGRAMA_SEED.route, entityId: opts.entityId, nombre: 'Cuidadores de la Confianza', canal: 'presencial', diagnosticoActivo: false, umbral: 70 });
  await db.insert(s.routeUnits).values([
    ...opts.baseUnits.map((u, i) => ({ routeId: PROGRAMA_SEED.route, unitId: u.id, orden: i + 1, obligatoria: u.obligatoria })),
    ...ordenadas.map((u, i) => ({ routeId: PROGRAMA_SEED.route, unitId: idEstable(`unidad:${u.clave}`), orden: opts.baseUnits.length + i + 1, obligatoria: false })),
  ]);

  const e = PROGRAMA_SEED.enlace;
  await db.insert(s.users).values({ id: e.id, entityId: opts.entityId, email: e.email, nombre: e.nombre, rol: 'enlace', canal: 'presencial' });
  const c2 = PROGRAMA_SEED.contenido2;
  await db.insert(s.users).values({ id: c2.id, entityId: opts.entityId, email: c2.email, nombre: c2.nombre, rol: 'contenido', canal: 'virtual' });
  if (opts.demo) await sembrarDemo(db, opts.entityId, ordenadas, opts.ahora ?? new Date());
}

/**
 * Julián Pardo (servidor de ejemplo): inscrito en la ruta del programa, 3 unidades técnicas de nivel 1
 * logradas por quiz, racha de 4 días hábiles y un repaso que vence hoy. La racha se calcula desde la
 * fecha de la siembra: correr `db:seed` el día de la demo.
 */
async function sembrarDemo(db: Db, entityId: string, unidades: UnidadPrograma[], ahora: Date): Promise<void> {
  const d = PROGRAMA_SEED.demo;
  const [punto] = await db.select({ id: s.puntos.id }).from(s.puntos).limit(1);
  await db.insert(s.users).values({ id: d.id, entityId, email: d.email, nombre: d.nombre, rol: 'servidor', canal: 'presencial', puntoId: punto?.id ?? null, ultimoIngresoEn: ahora, datosAutorizadosEn: ahora });
  await db.insert(s.enrollments).values({ userId: d.id, routeId: PROGRAMA_SEED.route });
  await db.insert(s.events).values({ userId: d.id, tipo: 'ruta_asignada', payload: { routeId: PROGRAMA_SEED.route } });

  // Días hábiles hacia atrás (lunes a sábado), a media mañana de Bogotá (15:00 UTC).
  const dias: Date[] = [];
  for (let k = 1; dias.length < 4 && k < 15; k++) {
    const f = new Date(ahora.getTime() - k * 86_400_000);
    f.setUTCHours(15, 0, 0, 0);
    if (f.getUTCDay() !== 0) dias.push(f);
  }
  const tecnicas = unidades.filter((u) => u.habilidad === 'tecnica' && u.nivel === 1).slice(0, 3);
  const xp: (typeof s.xpLedger.$inferInsert)[] = [];
  for (const [i, u] of tecnicas.entries()) {
    const cuando = dias[Math.min(i, dias.length - 1)] ?? ahora;
    const respuestas = Object.fromEntries(u.preguntas.map((_, j) => [`${u.clave}-q${j + 1}`, true]));
    await db.insert(s.lessonProgress).values([
      { userId: d.id, lessonId: idEstable(`leccion:${u.clave}:clase`), completadaEn: cuando, creadoEn: cuando, actualizadoEn: cuando },
      { userId: d.id, lessonId: idEstable(`leccion:${u.clave}:quiz`), respuestas, completadaEn: cuando, creadoEn: cuando, actualizadoEn: cuando },
    ]);
    xp.push({ userId: d.id, motivo: 'leccion_completada', xp: 10, refId: `demo:${u.clave}:clase`, creadoEn: cuando });
    xp.push({ userId: d.id, motivo: 'leccion_completada', xp: 10, refId: `demo:${u.clave}:quiz`, creadoEn: cuando });
    xp.push({ userId: d.id, motivo: 'quiz_perfecto', xp: 5, refId: `demo:${u.clave}:quiz`, creadoEn: cuando });
  }
  const ultimo = dias[dias.length - 1];
  if (ultimo) xp.push({ userId: d.id, motivo: 'leccion_completada', xp: 10, refId: 'demo:racha', creadoEn: ultimo });
  if (xp.length) await db.insert(s.xpLedger).values(xp);
  const primera = tecnicas[0];
  if (primera) await db.insert(s.repasos).values({ userId: d.id, unitId: idEstable(`unidad:${primera.clave}`), ronda: 1, venceEn: ahora });
}
