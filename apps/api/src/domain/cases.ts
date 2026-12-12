import type { AdminCaseDraft, PersonRef } from '@servigov/contracts';
import { BorradorCaso } from '@servigov/fuentes';

/*
 * Casos propuestos desde fichas SUIT: la IA (o el generador) propone y una persona de
 * contenido aprueba. Un borrador nunca aparece en la práctica.
 */

export const isPracticeVisible = (estado: 'borrador' | 'aprobado'): boolean => estado === 'aprobado';

export interface CaseDraftRow {
  id: string;
  unitId: string;
  titulo: string;
  personaSimulada: string;
  situacion: string;
  objetivo: string;
  vozId: string | null;
  estado: 'borrador' | 'aprobado';
  borrador: unknown;
  aprobadoEn: Date | null;
}

/** Fila con borrador → vista para contenido. El borrador se valida con el esquema de `packages/fuentes`. */
export function caseDraftView(input: { row: CaseDraftRow; creadoPor: PersonRef | null; aprobadoPor: PersonRef | null }): AdminCaseDraft {
  const { row } = input;
  const b = BorradorCaso.parse(row.borrador);
  return {
    caso: { id: row.id, unitId: row.unitId, titulo: row.titulo, personaSimulada: row.personaSimulada, situacion: row.situacion, objetivo: row.objetivo, vozId: row.vozId },
    estado: row.estado,
    canal: b.caso.canal,
    datosCorrectos: b.caso.datosCorrectos,
    fuente: { tramite: b.fuente.tramite, entidad: b.fuente.entidad, enlace: b.fuente.enlace, asOf: b.fuente.as_of, ejemplo: b.fuente.ejemplo },
    advertencias: b.advertencias,
    propuestoPor: b.propuestoPor,
    creadoPor: input.creadoPor,
    aprobadoPor: row.estado === 'aprobado' ? input.aprobadoPor : null,
    aprobadoEn: row.estado === 'aprobado' && row.aprobadoEn ? row.aprobadoEn.toISOString() : null,
  };
}
