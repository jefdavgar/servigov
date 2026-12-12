import type { AdminLearnerRouteResponse, Unit } from '@servigov/contracts';
import { api } from '../api';

/*
 * El panel no tiene un endpoint de unidades ni de rutas de la entidad (pendiente en la API:
 * `AdminRouteResponse.catalogo` y `AdminCasesResponse.unidades`). Mientras tanto se toman de
 * la ruta de un servidor de la entidad (`GET /admin/servidores/:userId/ruta`, admin o mentora)
 * y, si no, de la ruta propia.
 */

/** Ruta de algún servidor de la entidad, o null si el rol o la API no lo permiten. */
export async function sampleLearnerRoute(): Promise<AdminLearnerRouteResponse | null> {
  if (!api.adminLearnerRoute) return null;
  try {
    const { usuarios } = await api.adminListUsers({ rol: 'servidor' });
    for (const s of usuarios.slice(0, 3)) {
      try {
        return await api.adminLearnerRoute(s.id);
      } catch {
        /* siguiente servidor */
      }
    }
  } catch {
    /* sin permiso para listar servidores */
  }
  return null;
}

/** Unidades de la entidad con su título (vacío si no hay de dónde sacarlas). */
export async function unitCatalog(known?: Unit[]): Promise<Unit[]> {
  if (known && known.length > 0) return known;
  const sample = await sampleLearnerRoute();
  if (sample) return sample.unidades.map((u) => u.unidad);
  try {
    return (await api.myRoute()).unidades.map((u) => u.unidad);
  } catch {
    return [];
  }
}
