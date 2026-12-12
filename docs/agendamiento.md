# Agendamiento de las 3 sesiones

Cada servidor tiene **3 sesiones de 1,5 horas** (presencial o virtual). Se agendan en `/app/sesiones` («Mis sesiones»); el enlace de la entidad las ve en `/admin/sesiones` («Sesiones de mi entidad») y el admin ve todas las entidades.

## Supuestos

- **Horario**: 7:00 a 16:30, hora de Bogotá (UTC-5 fijo), **lunes a viernes**, sin festivos (los de `content/programa/festivos.json`; si falta, los calculados de Colombia). Es distinto de la racha, que cuenta lunes a sábado.
- **Franjas** (inicio): 7:00, 8:30, 10:00, 11:30, 13:30 y 15:00. Cada una dura 90 min; 13:00 a 13:30 queda libre para almorzar y la última termina a las 16:30. Se pueden cambiar en `FRANJAS_HORA` (`packages/contracts/src/agenda.ts`).
- **Cupos**: 20 personas por franja, de todas las entidades juntas (son los cupos de quien dicta). `AGENDA_CUPO` lo cambia. Es un supuesto: no sabemos cuántas personas cabe en cada sesión.
- **Reglas** (en este orden): franja válida, día hábil, no en el pasado (una franja que ya empezó cuenta como pasada), una sola sesión por día, la sesión N+1 va después de la N (y la N antes de la N+1) y cupo libre.
- **Números**: una sesión nueva toma el menor número libre (1, 2, 3). Si se cancela la 1 teniendo la 2, la nueva es la 1 y debe quedar antes de la 2. Reprogramar conserva el número.
- **Lo ya pasado no se toca**: no se cancela ni se reprograma una sesión cuya franja ya empezó.
- La pantalla mira hasta 12 semanas adelante y nunca antes de la semana de hoy.
- Cancelar deja la fila como `cancelada` (historial) y libera cupo, día y número.
- No hay recordatorios ni correos de la sesión todavía (con el adaptador externo, la invitación de calendario hace de recordatorio).
- Las sesiones no cambian la nota, la validación humana ni el certificado: son solo agenda.
- **Sistema de agendamiento de la Alcaldía: no sabemos cuál es.** Se supone **Microsoft 365 (Outlook y Teams)**, por ser el más probable en entidades públicas distritales. Por eso el adaptador esqueleto es de Microsoft Graph. Si resulta ser Google Workspace u otro, solo se escribe otro adaptador de la misma interfaz.
- Las semillas (`db:seed`) agendan a Laura Gómez 1 sesión y a Julián Pardo 2 (solo en demo) a partir de mañana; Andrés Rincón queda sin agendar para que la vista del enlace muestre «quién falta». Paula Ortiz es la enlace de esa entidad.

## Contrato de la interfaz

`apps/api/src/services/agenda/provider.ts`:

```ts
interface AgendaProvider {
  readonly nombre: string;      // «local», «graph»
  readonly capacidad: number;   // personas por franja
  disponibilidad(desde: string, hasta: string): Promise<{ fecha; hora; ocupados }[]>; // solo franjas con alguien
  reservar(persona, { numero, fecha, hora }): Promise<SesionAgenda>;
  reprogramar(persona, sesion, { fecha, hora }): Promise<SesionAgenda>;
  cancelar(persona, sesion): Promise<SesionAgenda>;
  listarPorServidor(userId): Promise<SesionAgenda[]>;
  listarPorEntidad(entityId | null): Promise<SesionAgenda[]>; // null = todas
}
```

Reparto de trabajo:

- **La API aplica las reglas** con `agendaRegla` de `@servigov/contracts`, igual para cualquier proveedor. La pantalla usa la misma función para apagar lo que no se puede elegir y el cliente simulado también.
- **El proveedor guarda y cuenta cupos**, y es atómico donde puede: si otra persona se llevó el último cupo, lanza `AgendaConflictoError('sin_cupo')` (también `mismo_dia`, `ya_completo`); la API lo vuelve 409 con ese código.
- `listarPorServidor` y `listarPorEntidad` devuelven solo las `agendada`.

### Endpoints (`packages/contracts/src/endpoints.ts`)

| Endpoint | Quién | Qué hace |
|---|---|---|
| `GET /api/me/agenda/semana?desde=` | servidor | Lunes a viernes de la semana con cupos libres por franja |
| `GET /api/me/agenda` | servidor | Sus sesiones agendadas |
| `POST /api/me/agenda` `{ fecha, hora }` | servidor | Agenda la siguiente sesión (201) |
| `PUT /api/me/agenda/:id` `{ fecha, hora }` | servidor | Reprograma la suya |
| `POST /api/me/agenda/:id/cancelar` | servidor | Cancela la suya |
| `GET /api/entidad/agenda?entityId=` | enlace, admin | Resumen, por servidor y por día. El enlace solo su entidad (otra entidad: 403); el admin todas o una con `entityId` |

Códigos de error: `dia_no_habil`, `en_el_pasado`, `mismo_dia`, `fuera_de_orden`, `sin_cupo`, `ya_completo`, `sesion_pasada`, `no_encontrada`, `datos_invalidos` (hora que no es una franja).

## Implementación local (por defecto)

`services/agenda/local.ts` usa la tabla `agenda_sesiones` (migración `0006_agenda`, repos en `packages/db/src/agenda.ts`). Fecha y hora van como texto de Bogotá. El cupo, un día por persona y un número por persona se verifican dentro de una transacción con candados (`pg_advisory_xact_lock`) y respaldados por índices únicos parciales. No necesita nada del entorno.

## Conectar el sistema real

1. Elegir el adaptador: `AGENDA_PROVIDER=graph` y las cuatro variables `AGENDA_GRAPH_*`. Sin todas, la API avisa en el registro y sigue con la local.
2. El adaptador de `services/agenda/graph.ts` **envuelve al local**: el portal sigue siendo la fuente de verdad de cupos y reglas (la pantalla nunca depende de la red) y el adaptador **espeja** cada cambio en el calendario de Outlook. Si el espejo falla, la sesión queda agendada en el portal.
3. Hoy es un esqueleto: guarda solo en el portal y avisa una vez. Pendiente, marcado como `TODO(graph)` en el archivo:
   1. Token de aplicación (`client_credentials`, `https://graph.microsoft.com/.default`; permiso `Calendars.ReadWrite` consentido por el administrador del tenant).
   2. `POST /users/{calendarUser}/events` al reservar, con el asistente y, si es virtual, reunión de Teams; guardar el id del evento con `repos.agendaGuardarExterno`.
   3. `PATCH` del evento al reprogramar (`repos.agendaExterno` da su id).
   4. Cancelar el evento al cancelar.
   5. Opcional: `getSchedule` para restar franjas en que quien dicta tiene otro compromiso.
4. Si el sistema fuera otro (Google Calendar, Bookings, un sistema propio): crear `services/agenda/<nombre>.ts` con la misma forma, elegirlo en `services/agenda/index.ts` y agregar su valor a `AGENDA_PROVIDER` en `apps/api/src/env.ts`. Nada de pantallas ni contratos cambia.
5. Si el sistema real fuera la fuente de verdad de cupos (la dicta otra área), implementar `disponibilidad` contra él en lugar de contar en la tabla local.

## Variables de entorno (`.env.example`, sin valores)

| Variable | Para qué |
|---|---|
| `AGENDA_PROVIDER` | `local` (por defecto) o `graph` |
| `AGENDA_CUPO` | Personas por franja (por defecto 20) |
| `AGENDA_GRAPH_TENANT_ID` | Tenant de Microsoft Entra ID |
| `AGENDA_GRAPH_CLIENT_ID` | Aplicación registrada |
| `AGENDA_GRAPH_CLIENT_SECRET` | Secreto de la aplicación (solo en Secret Manager, nunca en el repo) |
| `AGENDA_GRAPH_CALENDAR_USER` | Buzón dueño del calendario de las sesiones |

## Pruebas

- Reglas puras: `apps/api/test/domain/agenda.test.ts`.
- API (permisos, flujo de las 3 sesiones, cupo, entidad): `apps/api/test/agenda.test.ts`.
- Base y siembra: `packages/db/test/agenda.test.ts`.
- Pantallas y cliente simulado: `apps/web/test/agenda.test.tsx`.
