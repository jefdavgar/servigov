import { z } from 'zod';

/*
 * Forma normalizada de lo que trae Croma (SUIT y SIGEP II), igual para la variante
 * `real` y la `guardada`. Campos en español y camelCase, salvo `as_of`, que conserva el
 * nombre de Croma: dice qué tan al día está el dato (null = ficha de ejemplo, sin fecha).
 */

/** Código DANE de municipio (5 dígitos). Bogotá = 11001. */
export const CodigoDane = z.string().regex(/^\d{5}$/, 'Código DANE de 5 dígitos');
export const BOGOTA_DANE = '11001';
/** Departamento de Bogotá tal como lo escribe SIGEP II. */
export const BOGOTA_SIGEP = 'BOGOTÁ. D.C.';

const AsOf = z.string().min(1).nullable();

/** Enlace a la ficha del trámite en gov.co, el portal del Estado. */
export const EnlaceGovCo = z.url().refine((u) => /^https:\/\/([a-z0-9-]+\.)*gov\.co(\/|$)/i.test(u), {
  message: 'El enlace oficial debe estar en gov.co',
});

export const EnLinea = z.enum(['totalmente', 'parcialmente', 'no']);
export type EnLinea = z.infer<typeof EnLinea>;

export const TipoCanal = z.enum(['presencial', 'en_linea', 'telefonico', 'correo', 'otro']);
export type TipoCanal = z.infer<typeof TipoCanal>;

export const Canal = z.strictObject({
  tipo: TipoCanal,
  detalle: z.string().trim().min(1),
});
export type Canal = z.infer<typeof Canal>;

export const Costos = z.strictObject({
  /** null cuando la ficha no lo dice con claridad. */
  gratuito: z.boolean().nullable(),
  detalle: z.array(z.string().trim().min(1)),
});
export type Costos = z.infer<typeof Costos>;

export const EntidadRef = z.strictObject({
  nombre: z.string().trim().min(1),
  /** Código de la entidad en SUIT (`entity_code`); null en las fichas de ejemplo. */
  codigo: z.string().min(1).nullable(),
});

export const Municipio = z.strictObject({
  codigoDane: CodigoDane,
  nombre: z.string().trim().min(1),
});

/** Lo que devuelve una búsqueda: sin requisitos, costos ni canales (eso está en la ficha). */
export const TramiteResumen = z.strictObject({
  /** Número único SUIT (`44` = T44 en gov.co) o `ejemplo-…` en las fichas guardadas de ejemplo. */
  id: z.string().min(1),
  fuente: z.literal('suit'),
  nombre: z.string().trim().min(1),
  entidad: EntidadRef,
  municipio: Municipio.nullable(),
  proposito: z.string().trim().min(1).nullable(),
  resultado: z.string().trim().min(1).nullable(),
  tiempoDeObtencion: z.string().trim().min(1).nullable(),
  enLinea: EnLinea.nullable(),
  enlaces: z.strictObject({
    govco: EnlaceGovCo,
    enLinea: z.url().nullable(),
    entidad: z.url().nullable(),
  }),
  /** Cuándo la entidad actualizó la ficha en SUIT (`modified_at`). */
  actualizadoEn: z.string().min(1).nullable(),
  as_of: AsOf,
  /** true = ficha inventada con forma SUIT para la demo; se reemplaza con datos de Croma. */
  ejemplo: z.boolean(),
});
export type TramiteResumen = z.infer<typeof TramiteResumen>;

/** Ficha completa: el resumen más requisitos, costos y canales. */
export const FichaTramite = z
  .strictObject({
    ...TramiteResumen.shape,
    requisitos: z.array(z.string().trim().min(1)),
    costos: Costos,
    canales: z.array(Canal),
    /** Texto completo de la ficha (markdown de Croma); null en las de ejemplo. */
    contenido: z.string().nullable(),
  })
  .superRefine((f, ctx) => {
    // Una ficha de ejemplo no finge estar al día ni lleva texto oficial.
    if (f.ejemplo && f.as_of !== null) {
      ctx.addIssue({ code: 'custom', message: 'Una ficha de ejemplo lleva as_of: null', path: ['as_of'] });
    }
    if (f.ejemplo && !f.id.startsWith('ejemplo-')) {
      ctx.addIssue({ code: 'custom', message: 'El id de una ficha de ejemplo empieza por «ejemplo-»', path: ['id'] });
    }
    if (f.ejemplo) {
      // Sin montos ni normas exactas en el contenido de ejemplo.
      const texto = [f.proposito, f.resultado, f.tiempoDeObtencion, ...f.requisitos, ...f.costos.detalle, ...f.canales.map((c) => c.detalle)]
        .filter(Boolean)
        .join(' ');
      if (/\$\s?\d|\d[\d.]*\s?(pesos|cop|smmlv|uvt)\b/i.test(texto)) {
        ctx.addIssue({ code: 'custom', message: 'Una ficha de ejemplo no lleva montos', path: ['costos'] });
      }
      if (/\b(ley|decreto|acuerdo|resoluci[oó]n)\s+(n[o°º.]*\s*)?\d/i.test(texto)) {
        ctx.addIssue({ code: 'custom', message: 'Una ficha de ejemplo no cita normas exactas', path: ['requisitos'] });
      }
    }
  });
export type FichaTramite = z.infer<typeof FichaTramite>;

/** Entidad del directorio SIGEP II, solo con datos institucionales (sin personas ni correos). */
export const Entidad = z.strictObject({
  /** `entity_id` de SIGEP II o `ejemplo-…`. */
  id: z.string().min(1),
  codigoSigep: z.string().min(1).nullable(),
  nombre: z.string().trim().min(1),
  nit: z.string().min(1).nullable(),
  orden: z.string().min(1).nullable(),
  sector: z.string().min(1).nullable(),
  naturalezaJuridica: z.string().min(1).nullable(),
  departamento: z.string().min(1).nullable(),
  municipio: z.string().min(1).nullable(),
  sitioWeb: z.url().nullable(),
  as_of: AsOf,
  ejemplo: z.boolean(),
});
export type Entidad = z.infer<typeof Entidad>;

/** Archivo de `content/fuentes/`: una ficha de trámite o la lista de entidades. */
export const ArchivoFuente = z.discriminatedUnion('clase', [
  z.strictObject({ clase: z.literal('tramite'), ficha: FichaTramite }),
  z.strictObject({ clase: z.literal('entidades'), entidades: z.array(Entidad).min(1) }),
]);
export type ArchivoFuente = z.infer<typeof ArchivoFuente>;

export interface Resultados<T> {
  as_of: string | null;
  /** Coincidencias totales según la fuente (Croma cuenta hasta 1000). */
  total: number;
  resultados: T[];
}

export const BuscarTramitesInput = z.object({
  texto: z.string().trim().max(300).default(''),
  /** Código DANE del municipio. Por defecto Bogotá. */
  municipio: CodigoDane.default(BOGOTA_DANE),
  pagina: z.number().int().min(1).max(1000).default(1),
  porPagina: z.number().int().min(1).max(50).default(10),
});
export type BuscarTramitesInput = z.input<typeof BuscarTramitesInput>;

export const BuscarEntidadesInput = z.object({
  texto: z.string().trim().max(200).default(''),
  departamento: z.string().trim().max(80).default(BOGOTA_SIGEP),
  pagina: z.number().int().min(1).max(1000).default(1),
  porPagina: z.number().int().min(1).max(100).default(20),
});
export type BuscarEntidadesInput = z.input<typeof BuscarEntidadesInput>;

/** Cliente de fuentes: lo mismo con Croma o con las copias guardadas. */
export interface Fuentes {
  readonly modo: 'real' | 'guardada';
  buscarTramites(input: BuscarTramitesInput): Promise<Resultados<TramiteResumen>>;
  /** null si la fuente no tiene ese trámite. */
  fichaTramite(id: string): Promise<FichaTramite | null>;
  buscarEntidades(input: BuscarEntidadesInput): Promise<Resultados<Entidad>>;
}

/** Minúsculas, sin tildes ni puntuación: para comparar textos y departamentos. */
export const normalizarTexto = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
