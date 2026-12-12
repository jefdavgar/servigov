import { sql } from 'drizzle-orm';
import type { Db } from './client';
import * as s from './schema';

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
  },
  emails: {
    laura: 'laura.gomez@tramites.example',
    andres: 'andres.rincon@tramites.example',
    marta: 'marta.pena@tramites.example',
    carlos: 'carlos.ruiz@tramites.example',
    diana: 'diana.castro@tramites.example',
    julia: 'julia.mora@movilidad.example',
  },
  route: '00000000-0000-4000-8000-000000000201',
  units: [
    '00000000-0000-4000-8000-000000000301',
    '00000000-0000-4000-8000-000000000302',
    '00000000-0000-4000-8000-000000000303',
    '00000000-0000-4000-8000-000000000304',
    '00000000-0000-4000-8000-000000000305',
  ],
  cases: {
    predial: '00000000-0000-4000-8000-000000000501',
    residencia: '00000000-0000-4000-8000-000000000502',
    subsidio: '00000000-0000-4000-8000-000000000503',
    peticion: '00000000-0000-4000-8000-000000000504',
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

const casesData = [
  {
    id: SEED.cases.predial,
    unitId: U[0],
    titulo: 'El recibo del predial no llega',
    personaSimulada: 'Rosa, 58 años, ciudadana simulada con IA; molesta porque es la tercera vez que viene.',
    situacion: 'Necesita el recibo del impuesto predial de su casa en Kennedy y no le ha llegado por correo.',
    objetivo: 'Reconocer su molestia y explicarle cómo obtener el recibo sin volver a la ventanilla.',
    vozId: null,
  },
  {
    id: SEED.cases.residencia,
    unitId: U[1],
    titulo: 'Certificado de residencia en línea',
    personaSimulada: 'Don Efraín, 71 años, ciudadano simulado con IA; poco acostumbrado a las plataformas.',
    situacion: 'Le pidieron un certificado de residencia en Suba y no entiende los pasos de la página.',
    objetivo: 'Explicar el paso a paso con palabras sencillas y comprobar que entendió.',
    vozId: null,
  },
  {
    id: SEED.cases.subsidio,
    unitId: U[2],
    titulo: 'Requisitos de un apoyo para persona mayor',
    personaSimulada: 'Gloria, 66 años, ciudadana simulada con IA; trae información de un vecino.',
    situacion: 'Pregunta por un apoyo económico ficticio para personas mayores en Bosa y trae requisitos equivocados.',
    objetivo: 'Dar los requisitos correctos según la ficha del trámite y corregir con respeto.',
    vozId: null,
  },
  {
    id: SEED.cases.peticion,
    unitId: U[3],
    titulo: 'Derecho de petición sin respuesta',
    personaSimulada: 'Jhon, 34 años, ciudadano simulado con IA; impaciente por la demora.',
    situacion: 'Radicó un derecho de petición en Chapinero hace semanas y no ha recibido respuesta.',
    objetivo: 'Explicar el estado, acordar el siguiente paso y cerrar con un compromiso claro.',
    vozId: null,
  },
] as const;

const caseByUnit = new Map<string, string>(casesData.map((c) => [c.unitId, c.id]));

function lessonsFor(unitIndex: number) {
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
export async function seed(db: Db): Promise<void> {
  await db.execute(
    sql`truncate table events, certificates, human_reviews, ai_evaluations, attempts, enrollments, cases, lessons, route_units, units, routes, login_codes, users, entities cascade`,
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
    unitsData.map((x, i) => ({ id: x.id, titulo: x.titulo, criterioPrincipal: x.criterioPrincipal, orden: i + 1 })),
  );
  await db
    .insert(s.routeUnits)
    .values(unitsData.map((x, i) => ({ routeId: SEED.route, unitId: x.id, orden: i + 1, obligatoria: x.obligatoria })));
  await db.insert(s.cases).values(casesData.map((c) => ({ ...c })));
  await db.insert(s.lessons).values(unitsData.flatMap((_, i) => lessonsFor(i)));

  await db.insert(s.enrollments).values([
    { userId: u.laura, routeId: SEED.route },
    { userId: u.andres, routeId: SEED.route },
  ]);
}
