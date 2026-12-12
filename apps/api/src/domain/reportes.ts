import type { CaseFromReportDraft, Channel, PersonRef, Report, ReportCategory, ReportState, ReportTriage, Skill } from '@servigov/contracts';
import { riesgoPorReglas } from '@servigov/ai';
import { BorradorCaso, citarFuente, type FuenteCitada } from '@servigov/fuentes';

/*
 * Reglas puras de los reportes «me pasó esto»: vista (autor oculto por defecto), orden de la
 * bandeja y borrador de caso con la forma de `BorradorCaso` (lo aprueba contenido con
 * `adminApproveCase`, igual que los casos desde fichas).
 */

/** Bogotá no cambia de hora: UTC−5 todo el año. */
const BOGOTA_OFFSET_MS = 5 * 60 * 60 * 1000;

/** Fecha «AAAA-MM-DD» en Bogotá (refId del XP diario de reportes). */
export const fechaBogota = (d: Date): string => new Date(d.getTime() - BOGOTA_OFFSET_MS).toISOString().slice(0, 10);

export interface ReportViewRow {
  id: string;
  entityId: string;
  mostrarNombre: boolean;
  textoRedactado: string;
  canal: Channel | null;
  puntoId: string | null;
  triage: ReportTriage | null;
  estado: ReportState;
  respuesta: string | null;
  caseId: string | null;
  creadoEn: Date;
}

/** El autor solo sale si la persona eligió mostrar su nombre. */
export const reportView = (row: ReportViewRow, autor: PersonRef | null, atendidoPor: PersonRef | null): Report => ({
  id: row.id,
  entityId: row.entityId,
  autor: row.mostrarNombre ? autor : null,
  texto: row.textoRedactado,
  canal: row.canal,
  puntoId: row.puntoId,
  sugerenciaIa: row.triage,
  estado: row.estado,
  respuesta: row.respuesta,
  atendidoPor,
  caseId: row.caseId,
  creadoEn: row.creadoEn.toISOString(),
});

const ABIERTOS: ReadonlySet<ReportState> = new Set(['nuevo', 'en_revision']);

/**
 * Riesgo de la IA o de las reglas (así un reporte cuya IA falló no queda abajo). Solo cuenta
 * mientras el reporte sigue abierto.
 */
export const conRiesgo = (r: Report): boolean => ABIERTOS.has(r.estado) && (r.sugerenciaIa?.riesgo === true || riesgoPorReglas(r.texto));

/** Bandeja: primero riesgo abierto, luego nuevos, luego el resto; en cada grupo, más reciente primero. */
export const ordenarBandeja = (reportes: readonly Report[]): Report[] => {
  const grupo = (r: Report) => (conRiesgo(r) ? 0 : r.estado === 'nuevo' ? 1 : 2);
  return [...reportes].sort((a, b) => grupo(a) - grupo(b) || b.creadoEn.localeCompare(a.creadoEn));
};

// ---------- borrador de caso desde un reporte ----------

/** Sin ficha de trámite: la portada de bogota.gov.co (fuente oficial de trámites) hasta que contenido elija uno. */
export const ENLACE_SIN_FICHA = 'https://bogota.gov.co/';

const ESPERADO: Record<Skill, string[]> = {
  socioemocional: [
    'Reconoce la emoción de la persona con sus palabras antes de dar la solución.',
    'Habla despacio y con frases cortas; no discute ni responde a los insultos.',
    'Si hay amenaza o riesgo, pide apoyo al coordinador del punto o a seguridad.',
  ],
  tecnica: [
    'Sigue el protocolo de atención: saluda, escucha sin interrumpir y confirma lo que entendió.',
    'Explica en pasos sencillos lo que sigue, sin siglas, y confirma en la ficha oficial lo que no sabe.',
  ],
  estrategica: [
    'Informa con honestidad lo que pasa y cuánto puede tardar.',
    'Ofrece una alternativa (otro canal, otro momento) y coordina con el punto si hace falta redistribuir.',
  ],
};

const GUION: Record<ReportCategory, BorradorCaso['caso']['guion']> = {
  ciudadano_agresivo: [
    { texto: '¡Esto es una falta de respeto! Llevo toda la mañana aquí y nadie me resuelve.', emocion: 4 },
    { texto: 'No me venga con que espere, ¡ya esperé suficiente!', emocion: 4 },
    { texto: 'Bueno… ¿y entonces qué hago?', emocion: 2 },
  ],
  fuera_de_protocolo: [
    { texto: 'Buenas, tengo un caso raro y ya me mandaron de una ventanilla a otra.', emocion: 3 },
    { texto: '¿Usted sí me puede decir quién me ayuda con esto?', emocion: 2 },
  ],
  tramite_confuso: [
    { texto: 'Vengo por un trámite y la verdad no entiendo qué me piden.', emocion: 2 },
    { texto: '¿Y eso dónde lo consigo? ¿Me toca volver?', emocion: 3 },
  ],
  falla_de_sistema: [
    { texto: '¿Cómo así que no hay sistema? Yo pedí permiso en el trabajo para venir.', emocion: 3 },
    { texto: '¿Y entonces cuándo vuelvo o qué hago?', emocion: 3 },
  ],
  accesibilidad: [
    { texto: 'Buenas, necesito que me atiendan, pero así como está el punto se me complica.', emocion: 2 },
    { texto: '¿Hay alguna forma de que me ayuden sin tener que volver?', emocion: 2 },
  ],
  otro: [
    { texto: 'Buenas, le cuento lo que me pasó a ver si me puede ayudar.', emocion: 2 },
    { texto: '¿Y entonces qué sigue?', emocion: 2 },
  ],
};

export interface BorradorDesdeReporteInput {
  reportId: string;
  creadoEn: Date;
  canal: Channel | null;
  entidad: string;
  unitId: string;
  triage: ReportTriage;
  draft: CaseFromReportDraft;
  propuestoPor: 'ia' | 'generador';
}

/** Id del caso: uno por reporte. */
export const caseIdDeReporte = (reportId: string): string => `caso-reporte-${reportId}`;

export function borradorDesdeReporte(i: BorradorDesdeReporteInput): BorradorCaso {
  const fuente: FuenteCitada = {
    tipo: 'reporte',
    reportId: i.reportId,
    tramite: 'Reporte «me pasó esto»',
    entidad: i.entidad,
    enlace: ENLACE_SIN_FICHA,
    as_of: fechaBogota(i.creadoEn),
    ejemplo: false,
  };
  return BorradorCaso.parse({
    estado: 'borrador',
    aprobadoPor: null,
    aprobadoEn: null,
    propuestoPor: i.propuestoPor,
    fuente,
    advertencias: ['desde_reporte'],
    caso: {
      id: caseIdDeReporte(i.reportId),
      tipo: 'practica',
      unitId: i.unitId,
      titulo: i.draft.titulo.slice(0, 120),
      canal: i.canal ?? 'presencial',
      personaSimulada: i.draft.personaSimulada,
      situacion: i.draft.situacion,
      objetivo: i.draft.objetivo,
      vozId: null,
      datosCorrectos: [...ESPERADO[i.triage.habilidad], citarFuente(fuente)],
      guion: GUION[i.triage.categoria],
      cierre: 'Gracias, ya entendí qué sigue.',
    },
  });
}
