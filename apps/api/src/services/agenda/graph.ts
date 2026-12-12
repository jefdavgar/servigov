import type { SesionAgenda } from '@servigov/contracts';
import { type AgendaProvider, type Persona } from './provider';

/*
 * ADAPTADOR ESQUELETO · Microsoft 365 (Microsoft Graph).
 *
 * Supuesto (docs/agendamiento.md): la Alcaldía trabaja con Microsoft 365 (Outlook y Teams). Cada
 * franja es un evento en un calendario compartido de quien dicta las sesiones, y cada persona
 * agendada entra como asistente (recibe la invitación de Outlook y el enlace de Teams si es virtual).
 *
 * Forma: ENVUELVE al proveedor local. El local sigue siendo la fuente de verdad de cupos y reglas
 * (así la pantalla nunca depende de la red); este adaptador solo ESPEJA cada cambio en el calendario.
 * Si el espejo falla, la sesión queda agendada en el portal y se registra el error (no se pierde el agendamiento).
 *
 * Variables (sin valores en el repo; ver .env.example):
 *   AGENDA_PROVIDER=graph
 *   AGENDA_GRAPH_TENANT_ID, AGENDA_GRAPH_CLIENT_ID, AGENDA_GRAPH_CLIENT_SECRET   (app registrada en Entra ID, permiso de aplicación Calendars.ReadWrite)
 *   AGENDA_GRAPH_CALENDAR_USER   (correo o id del buzón dueño del calendario de las sesiones)
 */

export interface GraphConfig {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  calendarUser: string;
}

type Registro = (obj: object, msg: string) => void;

export function createGraphAgenda(local: AgendaProvider, cfg: GraphConfig, log: Registro): AgendaProvider {
  // Mientras el espejo no esté implementado, todo se guarda local y se avisa una sola vez por proceso.
  let avisado = false;
  const aviso = () => {
    if (avisado) return;
    avisado = true;
    log({ calendarUser: cfg.calendarUser }, 'AGENDA_PROVIDER=graph: adaptador esqueleto, las sesiones solo se guardan en el portal (falta implementar el espejo en Outlook)');
  };

  /**
   * TODO(graph) 1: token de aplicación.
   *   POST https://login.microsoftonline.com/{tenantId}/oauth2/v2.0/token
   *   grant_type=client_credentials, scope=https://graph.microsoft.com/.default, client_id, client_secret
   *   Guardar el token hasta unos minutos antes de que venza (expires_in).
   */

  /**
   * TODO(graph) 2: crear el evento de la sesión; devolver su id (se guarda en `agenda_sesiones.externo_id`).
   *   POST https://graph.microsoft.com/v1.0/users/{calendarUser}/events
   *   { subject: 'Sesión N de 3 · Cuidadores de la Confianza',
   *     start: { dateTime: '<fecha>T<hora>:00', timeZone: 'SA Pacific Standard Time' }, end: (+90 min),
   *     attendees: [{ emailAddress: { address, name }, type: 'required' }],
   *     isOnlineMeeting: true, onlineMeetingProvider: 'teamsForBusiness' }   // solo si el canal es virtual
   *   Un evento por persona y sesión es lo más simple; si prefieres un evento por franja con varios
   *   asistentes, busca primero el evento de esa franja (GET .../events?$filter=...) y agrega al asistente.
   */
  const espejoCrear = async (_p: Persona, _s: SesionAgenda): Promise<string | null> => {
    aviso();
    return null;
  };

  /** TODO(graph) 3: mover el evento (PATCH .../events/{externoId} con start y end nuevos). */
  const espejoMover = async (_p: Persona, _s: SesionAgenda): Promise<void> => {
    aviso();
  };

  /** TODO(graph) 4: cancelar el evento (POST .../events/{externoId}/cancel con un comentario, o DELETE). */
  const espejoCancelar = async (_p: Persona, _s: SesionAgenda): Promise<void> => {
    aviso();
  };

  /** El espejo nunca tumba el agendamiento: se registra (sin datos de la persona) y la sesión queda en el portal. */
  const seguro = async (fn: () => Promise<unknown>, accion: string): Promise<void> => {
    try {
      await fn();
    } catch (err) {
      log({ accion, err: err instanceof Error ? err.message : 'error' }, 'No se pudo reflejar la sesión en el calendario; queda agendada en el portal');
    }
  };

  return {
    ...local,
    nombre: 'graph',
    async reservar(p, r) {
      const s = await local.reservar(p, r);
      await seguro(() => espejoCrear(p, s), 'crear');
      return s;
    },
    async reprogramar(p, sesion, nueva) {
      const s = await local.reprogramar(p, sesion, nueva);
      await seguro(() => espejoMover(p, s), 'mover');
      return s;
    },
    async cancelar(p, sesion) {
      const s = await local.cancelar(p, sesion);
      await seguro(() => espejoCancelar(p, s), 'cancelar');
      return s;
    },
    // Disponibilidad: TODO(graph) 5, opcional: restar las franjas en que quien dicta tiene otro compromiso
    //   POST https://graph.microsoft.com/v1.0/users/{calendarUser}/calendar/getSchedule (availabilityView).
  };
}
