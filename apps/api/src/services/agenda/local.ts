import { CUPO_POR_FRANJA, type SesionAgenda } from '@servigov/contracts';
import type { Repos } from '@servigov/db';
import { AgendaConflictoError, type AgendaProvider, type FranjaOcupada, type Persona } from './provider';

/** Proveedor por defecto: la base de datos del portal (Postgres, PGlite en local). Fuente de verdad de cupos. */
export function createLocalAgenda(repos: Repos, now: () => Date, capacidad: number = CUPO_POR_FRANJA): AgendaProvider {
  const resultado = (r: Awaited<ReturnType<Repos['agendaReservar']>>): SesionAgenda => {
    if (r.ok) return r.sesion;
    throw new AgendaConflictoError(r.conflicto === 'numero_ocupado' ? 'ya_completo' : r.conflicto);
  };
  return {
    nombre: 'local',
    capacidad,
    async disponibilidad(desde, hasta): Promise<FranjaOcupada[]> {
      return (await repos.agendaOcupacion(desde, hasta)).map((o) => ({ fecha: o.fecha, hora: o.hora, ocupados: o.n }));
    },
    async reservar(p: Persona, r) {
      return resultado(await repos.agendaReservar({ userId: p.userId, entityId: p.entityId, ...r, capacidad, now: now() }));
    },
    async reprogramar(_p, sesion, nueva) {
      return resultado(await repos.agendaMover(sesion.id, nueva.fecha, nueva.hora, capacidad));
    },
    async cancelar(_p, sesion) {
      const r = await repos.agendaCancelar(sesion.id);
      if (!r) throw new AgendaConflictoError('no_encontrada');
      return r;
    },
    listarPorServidor: (userId) => repos.agendaDeServidor(userId),
    listarPorEntidad: (entityId) => repos.agendaDeEntidad(entityId),
  };
}
