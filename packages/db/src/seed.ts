import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import type { Db } from './client';
import * as s from './schema';
import { sembrarAgenda } from './seed-agenda';
import { HABILIDAD_UNIDADES_DEMO, PROGRAMA_SEED, seedPrograma } from './seed-programa';

/*
 * Semillas de demo. TODO es ficticio: entidad, personas, correos y casos.
 * Los ids son fijos para que el front y las pruebas puedan referirse a ellos.
 */

export const SEED = {
  entity: '00000000-0000-4000-8000-000000000001',
  otherEntity: '00000000-0000-4000-8000-000000000002',
  users: {
    laura: '00000000-0000-4000-8000-000000000101',
    andres: '00000000-0000-4000-8000-000000000102',
    marta: '00000000-0000-4000-8000-000000000103',
    carlos: '00000000-0000-4000-8000-000000000104',
    diana: '00000000-0000-4000-8000-000000000105',
    /** Mentora de otra entidad (pruebas de alcance). */
    julia: '00000000-0000-4000-8000-000000000106',
    /** Enlace de la entidad de Laura (programa). */
    enlace: PROGRAMA_SEED.enlace.id,
  },
  emails: {
    laura: 'laura.gomez@tramites.example',
    andres: 'andres.rincon@tramites.example',
    marta: 'marta.pena@tramites.example',
    carlos: 'carlos.ruiz@tramites.example',
    diana: 'diana.castro@tramites.example',
    julia: 'julia.mora@movilidad.example',
    enlace: PROGRAMA_SEED.enlace.email,
  },
  route: '00000000-0000-4000-8000-000000000201',
  /** Ruta «Cuidadores de la Confianza» (unidades actuales + las del programa). */
  programRoute: PROGRAMA_SEED.route,
  units: [
    '00000000-0000-4000-8000-000000000301',
    '00000000-0000-4000-8000-000000000302',
    '00000000-0000-4000-8000-000000000303',
    '00000000-0000-4000-8000-000000000304',
    '00000000-0000-4000-8000-000000000305',
  ],
  /** Ids de `content/casos`. */
  cases: {
    empatia: 'caso-prac-01',
    claridad: 'caso-prac-02',
    informacion: 'caso-prac-03',
    cierre: 'caso-prac-04',
  },
} as const;

/** `…-0000000004UN`: U = unidad (1-5), N = lección (1-4). */
export const lessonId = (unit: number, n: number) => `00000000-0000-4000-8000-0000000004${unit}${n}`;

const U = SEED.units;

const unitsData = [
  { id: U[0], titulo: 'Escuchar y reconocer la emoción', criterioPrincipal: 'empatia', obligatoria: true },
  { id: U[1], titulo: 'Lenguaje claro', criterioPrincipal: 'claridad', obligatoria: true },
  { id: U[2], titulo: 'Información correcta del trámite', criterioPrincipal: 'informacion_correcta', obligatoria: true },
  { id: U[3], titulo: 'Cierre y seguimiento', criterioPrincipal: 'cierre', obligatoria: false },
  { id: U[4], titulo: 'Conversaciones difíciles', criterioPrincipal: 'empatia', obligatoria: false },
] as const;

/*
 * Casos de práctica: se cargan de `content/casos/practica-*.json` (los edita el rol contenido
 * y los usa `packages/ai` por id). Su `unitId` de contenido se asigna a la unidad de la ruta.
 */
const CONTENT_UNIT: Record<string, string> = {
  'unidad-empatia': U[0],
  'unidad-claridad': U[1],
  'unidad-informacion': U[2],
  'unidad-cierre': U[3],
};
const CASES_DIR = fileURLToPath(new URL('../../../content/casos', import.meta.url));

interface CaseFile {
  id: string;
  tipo: string;
  unitId: string;
  titulo: string;
  personaSimulada: string;
  situacion: string;
  objetivo: string;
  vozId?: string | null;
}

export function loadPracticeCases() {
  return readdirSync(CASES_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(CASES_DIR, f), 'utf8')) as CaseFile)
    .filter((c) => c.tipo === 'practica' && CONTENT_UNIT[c.unitId])
    .map((c) => ({
      id: c.id,
      unitId: CONTENT_UNIT[c.unitId]!,
      titulo: c.titulo,
      personaSimulada: c.personaSimulada,
      situacion: c.situacion,
      objetivo: c.objetivo,
      vozId: c.vozId ?? null,
    }));
}

function lessonsFor(unitIndex: number, caseByUnit: Map<string, string>) {
  const unit = unitsData[unitIndex]!;
  const n = unitIndex + 1;
  const out: (typeof s.lessons.$inferInsert)[] = [
    {
      id: lessonId(n, 1),
      unitId: unit.id,
      tipo: 'video',
      titulo: `${unit.titulo}: video corto`,
      orden: 1,
      contenido: {
        url: null,
        duracionSeg: 150,
        pausas: [
          {
            id: `u${n}-v-p1`,
            segundo: 60,
            pregunta: '¿Qué haces primero cuando la persona llega molesta?',
            opciones: ['Reconocer cómo se siente', 'Pedirle que se calme', 'Explicar el reglamento'],
            correcta: 0,
          },
        ],
      },
    },
  ];
  if (unitIndex < 3) {
    out.push(
      {
        id: lessonId(n, 2),
        unitId: unit.id,
        tipo: 'clase',
        titulo: `${unit.titulo}: clase con Sofía`,
        orden: 2,
        contenido: {
          guion: [
            'Hola, soy Sofía, tu tutora con inteligencia artificial.',
            'Hoy practicamos una idea: primero la persona, después el trámite.',
          ],
        },
      },
      {
        id: lessonId(n, 3),
        unitId: unit.id,
        tipo: 'quiz',
        titulo: `${unit.titulo}: quiz`,
        orden: 3,
        contenido: {
          preguntas: [
            {
              id: `u${n}-q1`,
              texto: '¿Cuál frase es más clara?',
              opciones: ['Debe allegar el soporte pertinente', 'Traiga una copia de su cédula'],
              correcta: 1,
            },
          ],
        },
      },
    );
  }
  const caseId = caseByUnit.get(unit.id);
  if (caseId) {
    out.push({
      id: lessonId(n, 4),
      unitId: unit.id,
      tipo: 'practica',
      titulo: `${unit.titulo}: práctica con ciudadano simulado`,
      orden: 4,
      contenido: { caseId },
    });
  }
  return out;
}

/** Borra todo y carga la demo. Idempotente. */
/** `demo`: agrega al servidor de ejemplo del programa con racha y avance (solo `db:seed`, no en pruebas). */
export async function seed(db: Db, opts: { demo?: boolean } = {}): Promise<void> {
  await db.execute(
    sql`truncate table lesson_progress, diagnostics, events, certificates, human_reviews, ai_evaluations, attempts, enrollments, cases, lessons, route_units, units, routes, login_codes, users, puntos, entities cascade`,
  );

  await db.insert(s.entities).values([
    { id: SEED.entity, nombre: 'Secretaría Distrital de Trámites (ficticia)', codigoSigep: 'FIC-0001' },
    { id: SEED.otherEntity, nombre: 'Instituto Distrital de Movilidad (ficticio)', codigoSigep: 'FIC-0002' },
  ]);

  const E = SEED.entity;
  const u = SEED.users;
  const m = SEED.emails;
  await db.insert(s.users).values([
    { id: u.marta, entityId: E, email: m.marta, nombre: 'Marta Peña', rol: 'mentora', canal: 'presencial' },
    { id: u.carlos, entityId: E, email: m.carlos, nombre: 'Carlos Ruiz', rol: 'admin', canal: 'presencial' },
    { id: u.diana, entityId: E, email: m.diana, nombre: 'Diana Castro', rol: 'contenido', canal: 'virtual' },
    { id: u.laura, entityId: E, email: m.laura, nombre: 'Laura Gómez', rol: 'servidor', canal: 'presencial', mentorId: u.marta },
    { id: u.andres, entityId: E, email: m.andres, nombre: 'Andrés Rincón', rol: 'servidor', canal: 'telefonico', mentorId: u.marta },
    { id: u.julia, entityId: SEED.otherEntity, email: m.julia, nombre: 'Julia Mora', rol: 'mentora', canal: 'presencial' },
  ]);

  await db.insert(s.routes).values({
    id: SEED.route,
    entityId: E,
    nombre: 'Atención a la ciudadanía · nivel 1',
    canal: 'presencial',
    diagnosticoActivo: true,
    umbral: 70,
  });

  await db.insert(s.units).values(
    unitsData.map((x, i) => ({ id: x.id, titulo: x.titulo, criterioPrincipal: x.criterioPrincipal, orden: i + 1, ...HABILIDAD_UNIDADES_DEMO[i] })),
  );
  await db
    .insert(s.routeUnits)
    .values(unitsData.map((x, i) => ({ routeId: SEED.route, unitId: x.id, orden: i + 1, obligatoria: x.obligatoria })));
  const cases = loadPracticeCases();
  if (cases.length === 0) throw new Error(`No hay casos de práctica en ${CASES_DIR}`);
  await db.insert(s.cases).values(cases);
  const caseByUnit = new Map(cases.map((c) => [c.unitId, c.id]));
  await db.insert(s.lessons).values(unitsData.flatMap((_, i) => lessonsFor(i, caseByUnit)));

  await db.insert(s.enrollments).values([
    { userId: u.laura, routeId: SEED.route },
    { userId: u.andres, routeId: SEED.route },
  ]);
  // Inscripción = evento `ruta_asignada` (denominador del avance en el tablero).
  await db.insert(s.events).values([
    { userId: u.laura, tipo: 'ruta_asignada', payload: { routeId: SEED.route } },
    { userId: u.andres, tipo: 'ruta_asignada', payload: { routeId: SEED.route } },
  ]);
  await seedPrograma(db, { entityId: E, baseUnits: unitsData.map((x) => ({ id: x.id, obligatoria: x.obligatoria })), demo: opts.demo ?? false });
  // Sesiones de ejemplo (3 de 1,5 h): Laura 1, Julián 2 (solo en demo); Andrés sin agendar para ver «quién falta».
  await sembrarAgenda(db, {
    entityId: E,
    ahora: new Date(),
    personas: [
      { userId: u.laura, sesiones: 1, franja: 2 },
      ...(opts.demo ? [{ userId: PROGRAMA_SEED.demo.id, sesiones: 2, franja: 1 }] : []),
    ],
  });
}
