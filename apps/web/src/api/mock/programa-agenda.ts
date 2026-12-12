import {
  AGENDA_REGLA_TEXTO,
  agendaRegla,
  ApiError,
  calendarioSemana,
  CUPO_POR_FRANJA,
  fechaDeBogota,
  FRANJAS_HORA,
  inicioSesion,
  lunesDe,
  resumirSesiones,
  SESIONES_REQUERIDAS,
  siguienteNumero,
  sumarDiasFecha,
  esDiaDeSesion,
  type AgendaHora,
  type AgendaRuleCode,
  type ApiClient,
  type ServidorSesiones,
  type SesionAgenda,
} from '@servigov/contracts';
import { ENTITY, type MockDb, type MockUser } from './data';

/*
 * Agendamiento de las 3 sesiones (frente web), mismo comportamiento que la API: las reglas salen
 * de `@servigov/contracts` y los cupos de otras personas son datos de ejemplo deterministas.
 */

/** Festivos cercanos a la demo (la API usa `content/programa/festivos.json`). */
const FESTIVOS: ReadonlySet<string> = new Set(['2026-12-08', '2026-12-25', '2027-01-01', '2027-01-11', '2027-03-22', '2027-03-25', '2027-03-26']);

const STATUS: Record<AgendaRuleCode, number> = {
  franja_invalida: 400,
  dia_no_habil: 400,
  en_el_pasado: 409,
  mismo_dia: 409,
  fuera_de_orden: 409,
  sin_cupo: 409,
  ya_completo: 409,
  no_encontrada: 404,
  sesion_pasada: 409,
};
const falla = (code: AgendaRuleCode): never => {
  throw new ApiError(STATUS[code], code, AGENDA_REGLA_TEXTO[code]);
};

/** Otras personas ya agendadas en la franja (ejemplo): algunas llenas, la mayoría con cupo. */
const BASE = (fecha: string, hora: string): number => {
  let h = 7;
  for (const c of `${fecha}|${hora}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 9 === 0 ? CUPO_POR_FRANJA : h % 13;
};

const estados = new WeakMap<MockDb, Map<string, SesionAgenda>>();

/** Sesiones de ejemplo: Laura 1, Andrés 2 y Paula 3, a partir de mañana. */
const sembrar = (): Map<string, SesionAgenda> => {
  const m = new Map<string, SesionAgenda>();
  const hoy = fechaDeBogota(new Date());
  const siguiente = (desde: string, n: number) => {
    let f = desde;
    for (let i = 0; i < n; ) {
      f = sumarDiasFecha(f, 1);
      if (esDiaDeSesion(f, FESTIVOS)) i++;
    }
    return f;
  };
  const poner = (userId: string, cuantas: number, franja: number) => {
    for (let k = 0; k < cuantas; k++) {
      const id = `ag-${userId}-${k + 1}`;
      m.set(id, {
        id,
        userId,
        entityId: ENTITY.id,
        numero: (k + 1) as SesionAgenda['numero'],
        fecha: siguiente(hoy, 1 + k * 3 + (franja % 2)),
        hora: FRANJAS_HORA[(franja + k * 2) % FRANJAS_HORA.length] as AgendaHora,
        estado: 'agendada',
        creadoEn: new Date().toISOString(),
      });
    }
  };
  poner('u-laura', 1, 2);
  poner('u-andres', 2, 1);
  poner('u-paula', 3, 3);
  return m;
};

export interface AgendaCtx {
  db: () => MockDb;
  me: (fallback?: string) => MockUser;
}

type Agenda = Pick<ApiClient, 'agendaSemana' | 'mySessions' | 'bookSession' | 'rescheduleSession' | 'cancelSession' | 'entitySessions'>;

export function programaAgendaMock({ db, me }: AgendaCtx): Agenda {
  const st = () => {
    let m = estados.get(db());
    if (!m) {
      m = sembrar();
      estados.set(db(), m);
    }
    return m;
  };
  const forbid = () => new ApiError(403, 'sin_permiso', 'Tu rol no tiene acceso a esta parte');
  const servidor = () => {
    const u = me('u-laura');
    if (u.rol !== 'servidor') throw forbid();
    return u;
  };
  const activas = () => [...st().values()].filter((s) => s.estado === 'agendada');
  const de = (userId: string) => activas().filter((s) => s.userId === userId).sort((a, b) => a.numero - b.numero);
  const ocupados = (fecha: string, hora: string) => BASE(fecha, hora) + activas().filter((s) => s.fecha === fecha && s.hora === hora).length;
  const propia = (id: string, userId: string) => {
    const todas = de(userId);
    const sesion = todas.find((s) => s.id === id);
    if (!sesion) return falla('no_encontrada');
    if (inicioSesion(sesion.fecha, sesion.hora).getTime() <= Date.now()) falla('sesion_pasada');
    return { sesion: sesion!, otras: todas.filter((s) => s.id !== id) };
  };

  return {
    agendaSemana: async (q) => {
      servidor();
      const hoy = fechaDeBogota(new Date());
      const lunes = lunesDe(q?.desde ?? hoy);
      return { hoy, lunes, requeridas: SESIONES_REQUERIDAS, dias: calendarioSemana({ desde: lunes, ahora: new Date(), festivos: FESTIVOS, ocupados }) };
    },

    mySessions: async () => ({ sesiones: structuredClone(de(servidor().id)), requeridas: SESIONES_REQUERIDAS }),

    bookSession: async (body) => {
      const u = servidor();
      const propias = de(u.id);
      const numero = siguienteNumero(propias);
      if (numero === null) return falla('ya_completo');
      const rule = agendaRegla({ ...body, numero, propias, festivos: FESTIVOS, ahora: new Date(), ocupados: ocupados(body.fecha, body.hora) });
      if (rule) falla(rule);
      const sesion: SesionAgenda = { id: `ag-${Date.now().toString(36)}${st().size}`, userId: u.id, entityId: u.entityId, numero: numero as SesionAgenda['numero'], ...body, estado: 'agendada', creadoEn: new Date().toISOString() };
      st().set(sesion.id, sesion);
      return { sesion: structuredClone(sesion) };
    },

    rescheduleSession: async (id, body) => {
      const u = servidor();
      const { sesion, otras } = propia(id, u.id);
      const misma = sesion.fecha === body.fecha && sesion.hora === body.hora;
      const rule = agendaRegla({ ...body, numero: sesion.numero, propias: otras, festivos: FESTIVOS, ahora: new Date(), ocupados: ocupados(body.fecha, body.hora) - (misma ? 1 : 0) });
      if (rule) falla(rule);
      Object.assign(sesion, body);
      return { sesion: structuredClone(sesion) };
    },

    cancelSession: async (id) => {
      const { sesion } = propia(id, servidor().id);
      sesion.estado = 'cancelada';
      return { sesion: structuredClone(sesion) };
    },

    entitySessions: async (q) => {
      const u = me('u-sergio');
      if (u.rol !== 'enlace' && u.rol !== 'admin') throw forbid();
      if (u.rol === 'enlace' && q?.entityId && q.entityId !== u.entityId) throw new ApiError(403, 'otra_entidad', 'Solo el equipo del programa consulta otras entidades');
      const servidores: ServidorSesiones[] = [...db().users.values()]
        .filter((x) => x.rol === 'servidor' && x.estadoAcceso !== 'por_activar')
        .sort((a, b) => a.nombre.localeCompare(b.nombre))
        .map((x) => ({
          id: x.id,
          nombre: x.nombre,
          email: x.email,
          entityId: x.entityId,
          entidad: ENTITY.nombre,
          sesiones: de(x.id).map((s) => ({ numero: s.numero, fecha: s.fecha, hora: s.hora })),
        }));
      return { entityId: u.rol === 'admin' ? (q?.entityId ?? null) : u.entityId, ...resumirSesiones(servidores), servidores, entidades: u.rol === 'admin' ? [{ id: ENTITY.id, nombre: ENTITY.nombre }] : [] };
    },
  };
}
