import { Case, Channel, Id } from '@servigov/contracts';
import { z } from 'zod';
import type { FichaTramite } from './esquemas';

/*
 * Ficha SUIT → borrador de caso de práctica con la forma de `content/casos`.
 * La IA (o este generador) propone y una persona de contenido valida: el borrador nace
 * en `borrador` y solo `aprobarBorrador` (con el id de la persona) lo vuelve publicable.
 * Determinista: la misma ficha y las mismas opciones dan el mismo borrador.
 */

const ScriptLine = z.strictObject({
  texto: z.string().trim().min(1),
  emocion: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
});

/** Misma forma que `CaseContent` de `@servigov/ai` (se comprueba en las pruebas). */
export const CasoContenido = z.strictObject({
  ...Case.shape,
  tipo: z.enum(['diagnostico', 'practica']),
  canal: Channel,
  datosCorrectos: z.array(z.string().trim().min(1)).min(1),
  guion: z.array(ScriptLine).min(1),
  cierre: z.string().trim().min(1),
});
export type CasoContenido = z.infer<typeof CasoContenido>;

export const FuenteSuit = z.strictObject({
  tipo: z.literal('suit'),
  fichaId: z.string().min(1),
  tramite: z.string().min(1),
  entidad: z.string().min(1),
  enlace: z.url(),
  as_of: z.string().nullable(),
  /** La ficha era de ejemplo: el caso no sirve para la demo final sin datos reales. */
  ejemplo: z.boolean(),
});

/**
 * Caso desde un reporte «me pasó esto» (texto ya sin datos personales). No hay ficha: `tramite`
 * nombra el origen y `enlace` va a la portada de bogota.gov.co hasta que contenido elija el trámite.
 */
export const FuenteReporte = z.strictObject({
  tipo: z.literal('reporte'),
  reportId: z.string().min(1),
  tramite: z.string().min(1),
  entidad: z.string().min(1),
  enlace: z.url(),
  as_of: z.string().nullable(),
  ejemplo: z.literal(false),
});

export const FuenteCitada = z.discriminatedUnion('tipo', [FuenteSuit, FuenteReporte]);
export type FuenteCitada = z.infer<typeof FuenteCitada>;

const BorradorBase = {
  /** Quién redactó la propuesta. Nunca una persona: eso es `aprobadoPor`. */
  propuestoPor: z.enum(['generador', 'ia']),
  fuente: FuenteCitada,
  advertencias: z.array(z.enum(['ficha_de_ejemplo', 'ficha_sin_requisitos', 'ficha_sin_canales', 'desde_reporte'])),
  caso: CasoContenido,
};

export const BorradorCaso = z.discriminatedUnion('estado', [
  z.strictObject({ estado: z.literal('borrador'), aprobadoPor: z.null(), aprobadoEn: z.null(), ...BorradorBase }),
  z.strictObject({ estado: z.literal('aprobado'), aprobadoPor: Id, aprobadoEn: z.iso.datetime({ offset: true }), ...BorradorBase }),
]);
export type BorradorCaso = z.infer<typeof BorradorCaso>;

export interface OpcionesCaso {
  /** Unidad de la ruta. Por defecto `unidad-informacion` (el caso entrena «información correcta»). */
  unitId?: string;
  canal?: Channel;
}

/** Nombres ficticios para el ciudadano simulado (se presenta siempre como IA). */
const PERSONAS = [
  'Marta Rodríguez, 58 años, pensionada; pregunta con calma pero quiere todo claro de una vez.',
  'Julián Pardo, 34 años, trabaja en turnos; tiene poco tiempo y se impacienta si le dan vueltas.',
  'Luz Dary Gómez, 47 años, comerciante; desconfía porque ya le dieron información distinta antes.',
  'Andrés Cifuentes, 26 años, primera vez que hace un trámite; usa el celular para todo.',
  'Carmen Ávila, 63 años, vive sola; prefiere que le expliquen paso a paso y sin siglas.',
] as const;

const hash = (s: string): number => [...s].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7);

const slug = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const minuscula = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
const sinPunto = (s: string): string => s.trim().replace(/[.;:]+$/, '');

/** Cita que acompaña los datos correctos: el evaluador y la mentora saben de dónde salen. */
export const citarFuente = (f: FuenteCitada): string =>
  f.tipo === 'reporte'
    ? `Fuente: reporte «me pasó esto» de un servidor de ${f.entidad} (${f.as_of ?? 'sin fecha'}), sin datos personales; sin ficha de trámite.`
    : `Fuente: ficha SUIT «${f.tramite}» de ${f.entidad} (${f.enlace}), ${f.as_of ? `datos al ${f.as_of}` : 'ficha de ejemplo sin fecha'}.`;

export const fuenteDeFicha = (ficha: FichaTramite): z.infer<typeof FuenteSuit> => ({
  tipo: 'suit',
  fichaId: ficha.id,
  tramite: ficha.nombre,
  entidad: ficha.entidad.nombre,
  enlace: ficha.enlaces.govco,
  as_of: ficha.as_of,
  ejemplo: ficha.ejemplo,
});

/** Arma el borrador. `datosCorrectos` sale solo de la ficha y termina con la fuente citada. */
export const generarCasoDesdeFicha = (ficha: FichaTramite, opciones: OpcionesCaso = {}): BorradorCaso => {
  const fuente = fuenteDeFicha(ficha);
  const persona = PERSONAS[hash(ficha.id) % PERSONAS.length]!;
  const nombre = persona.split(',')[0]!;
  const tramite = minuscula(ficha.nombre);
  const canalesTexto = ficha.canales.map((c) => sinPunto(c.detalle)).slice(0, 3);

  const datosCorrectos = [
    ...(ficha.proposito ? [`El trámite sirve para: ${minuscula(sinPunto(ficha.proposito))}.`] : []),
    ...ficha.requisitos.map((r) => `Requisito: ${sinPunto(r)}.`),
    ...(ficha.costos.gratuito === true ? ['El trámite no tiene costo.'] : []),
    ...ficha.costos.detalle.map((c) => `Costo: ${sinPunto(c)}.`),
    ...canalesTexto.map((c) => `Canal: ${c}.`),
    ...(ficha.tiempoDeObtencion ? [`Tiempo de respuesta: ${minuscula(sinPunto(ficha.tiempoDeObtencion))}.`] : []),
    `Los requisitos vigentes se confirman en la ficha oficial del trámite en gov.co.`,
    citarFuente(fuente),
  ];

  const advertencias: BorradorCaso['advertencias'] = [];
  if (ficha.ejemplo) advertencias.push('ficha_de_ejemplo');
  if (ficha.requisitos.length === 0) advertencias.push('ficha_sin_requisitos');
  if (ficha.canales.length === 0) advertencias.push('ficha_sin_canales');

  const caso: CasoContenido = {
    id: `caso-suit-${slug(ficha.id)}`,
    tipo: 'practica',
    unitId: opciones.unitId ?? 'unidad-informacion',
    titulo: `Consulta sobre ${tramite}`.slice(0, 120),
    canal: opciones.canal ?? 'presencial',
    personaSimulada: persona,
    situacion: `${nombre} necesita hacer el trámite «${ficha.nombre}» ante ${ficha.entidad.nombre} y no sabe qué llevar, cuánto cuesta ni por dónde hacerlo.`,
    objetivo: `Explicar en lenguaje sencillo los requisitos, el costo y los canales de «${ficha.nombre}» tal como los publica la ficha oficial, sin inventar datos, y cerrar con el siguiente paso claro.`,
    vozId: null,
    datosCorrectos,
    guion: [
      { texto: `Buenas. Necesito hacer lo de ${tramite} y la verdad no sé ni por dónde empezar.`, emocion: 2 },
      { texto: '¿Qué papeles tengo que llevar? ¿Y eso cuesta algo?', emocion: 3 },
      { texto: '¿Y lo puedo hacer sin venir hasta acá otra vez?', emocion: 2 },
    ],
    cierre: 'Listo, ya me quedó claro qué sigue. Gracias.',
  };

  return BorradorCaso.parse({
    estado: 'borrador',
    aprobadoPor: null,
    aprobadoEn: null,
    propuestoPor: 'generador',
    fuente,
    advertencias,
    caso,
  });
};

// ---------- gancho para que Claude redacte la parte narrativa ----------

/** Lo único que puede reescribir la IA: la parte narrativa. Los datos correctos no se tocan. */
export const RedaccionCaso = z
  .object({
    titulo: z.string().trim().min(1).max(120),
    personaSimulada: z.string().trim().min(1).refine((p) => p.includes(','), 'Nombre ficticio seguido de coma'),
    situacion: z.string().trim().min(1),
    guion: z.array(ScriptLine).min(1).max(8),
    cierre: z.string().trim().min(1),
  })
  .partial();
export type RedaccionCaso = z.infer<typeof RedaccionCaso>;

/**
 * Implementación libre (por ejemplo, la API con Claude de `@servigov/ai`). Recibe la ficha
 * como dato, no como instrucciones.
 */
export interface RedactorDeCasos {
  redactar(entrada: { ficha: FichaTramite; borrador: BorradorCaso }): Promise<RedaccionCaso>;
}

/**
 * Pasa el borrador por el redactor. Se queda solo con los campos narrativos válidos;
 * `datosCorrectos`, fuente, id y unidad siguen saliendo de la ficha. Sigue en `borrador`.
 */
export const redactarConIa = async (
  ficha: FichaTramite,
  redactor: RedactorDeCasos,
  opciones: OpcionesCaso = {},
): Promise<BorradorCaso> => {
  const base = generarCasoDesdeFicha(ficha, opciones);
  const propuesta = RedaccionCaso.safeParse(await redactor.redactar({ ficha, borrador: base }));
  if (!propuesta.success) return base; // una redacción inválida no rompe: queda la determinista
  const { titulo, personaSimulada, situacion, guion, cierre } = propuesta.data;
  return BorradorCaso.parse({
    ...base,
    propuestoPor: 'ia',
    caso: {
      ...base.caso,
      ...(titulo ? { titulo } : {}),
      ...(personaSimulada ? { personaSimulada } : {}),
      ...(situacion ? { situacion } : {}),
      ...(guion ? { guion } : {}),
      ...(cierre ? { cierre } : {}),
    },
  });
};

// ---------- validación humana ----------

/** Una persona de contenido aprueba el borrador. Sin su id no hay aprobación. */
export const aprobarBorrador = (borrador: BorradorCaso, persona: { id: string; rol: string }, ahora: Date = new Date()): BorradorCaso => {
  if (persona.rol !== 'contenido') throw new Error('Solo una persona con rol contenido aprueba casos');
  if (borrador.estado !== 'borrador') throw new Error('El caso ya estaba aprobado');
  return BorradorCaso.parse({ ...borrador, estado: 'aprobado', aprobadoPor: persona.id, aprobadoEn: ahora.toISOString() });
};

/** JSON listo para `content/casos/`. Solo para casos aprobados por una persona. */
export const casoParaContenido = (borrador: BorradorCaso): CasoContenido => {
  if (borrador.estado !== 'aprobado') throw new Error('Un borrador sin aprobación humana no se publica en content/casos');
  return borrador.caso;
};
