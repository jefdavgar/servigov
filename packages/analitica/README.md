# @servigov/analitica

Analítica del tablero `/admin` (D11/D13) sobre una **copia de solo lectura** de la tabla `events` de Postgres. Postgres sigue siendo la fuente de verdad: si la analítica se cae o se borra, se vuelve a copiar. Solo ids y puntajes; nunca correos ni nombres.

| Variante | Cuándo | Para qué |
|---|---|---|
| `memoria` | sin `CLICKHOUSE_URL` | pruebas y desarrollo |
| `clickhouse` | con `CLICKHOUSE_URL` | tablero en vivo |
| MotherDuck | con `MOTHERDUCK_TOKEN` | **solo exportar**: corte de una entidad para análisis puntual |

## Uso desde la API

```ts
import { createAnalitica, createExportador } from '@servigov/analitica';

const analitica = await createAnalitica({ env: process.env });

// Después de guardar en Postgres (best effort: un fallo aquí no rompe la petición)
await analitica.registrar({ id: ev.id, userId, entityId: user.entityId, tipo: 'practica_validada', creadoEn, payload });
await analitica.registrarLote(eventosDesdePostgres); // re-copia idempotente por `id`

// Tablero /admin
await analitica.avancePorRuta({ entityId });          // inscritos, lecciones, prácticas enviadas/validadas, certificados
await analitica.criteriosDebiles({ entityId });       // promedio de la nota de la MENTORA por criterio, más débil primero
await analitica.tiempoHastaValidacion({ entityId });  // minutos de la propuesta IA a la validación humana
await analitica.tasaDeAjuste({ entityId });           // % de propuestas que la mentora ajustó y delta promedio
await analitica.certificadosEmitidos({ entityId });   // por ruta y mes

// Corte para la entidad (Parquet local; si hay MOTHERDUCK_TOKEN, también a MotherDuck)
const { archivo, tabla } = await createExportador({ env: process.env, analitica }).exportar(entityId, { dir: 'cortes' });
```

Filtros (`FiltroTablero`): `entityId`, `routeId`, `desde`, `hasta` (ISO, inclusivos). En el tiempo de validación el periodo filtra por la fecha de la validación.

## Eventos

`registrar`/`registrarLote` reciben `AnalyticsEvent` de `@servigov/contracts`: una fila de `events` (specs §5) con su `id`, la `entityId` del usuario y un `payload` tipado por `tipo`:

| tipo | payload |
|---|---|
| `ruta_asignada` | `routeId` |
| `leccion_completada` | `routeId`, `unitId`, `lessonId` |
| `practica_enviada` | `attemptId`, `routeId`, `unitId`, `caseId`, `puntajesIa[]`, `totalIa`, `confianza` |
| `evaluacion_invalida` | `attemptId`, `routeId`, `unitId`, `caseId` |
| `practica_validada` | `attemptId`, `routeId`, `unitId`, `mentorId`, `decision`, `puntajes[] {criterio, ia, mentora}`, `totalIa`, `totalFinal` |
| `certificado_solicitado` | `routeId` |
| `certificado_emitido` | `certificateId`, `routeId`, `validadoPor` |
| `acceso_activado` | — |
| `sesion_iniciada` | `sesionId`, `tipo`, `dispositivo` |
| `sesion_calificada` | `sesionId`, `tipo`, `puntaje` (1-5) |
| `nivel_subido` | `habilidad`, `nivel` |
| `repaso_completado` | `unitId`, `aciertos`, `total` |
| `apoyo_usado` | `ejercicio`, `completado`, `ayudo` (1-3) |
| `reporte_enviado` | `reportId`, `categoria`, `riesgo` |
| `reporte_convertido` | `reportId`, `caseId` |
| `actividad_aprobada`, `actividad_asistida` | `activityId` |

Los payloads son estrictos: un campo de más (por ejemplo `email`) descarta el evento. Un evento inválido no lanza: vuelve en `descartados` con su motivo.

**Pendiente API**: hoy `practica_validada` y `practica_enviada` se guardan con menos campos (`attemptId`, `mentorId`, `decision`). Para el tablero hay que agregar `routeId`, `unitId` y los puntajes al payload (o armar el `AnalyticsEvent` al copiar, con un join).

## ClickHouse

- DDL: `sql/001_eventos.sql` + `sql/002_programa.sql` (columnas del programa con `ADD COLUMN IF NOT EXISTS`: idempotente sobre la tabla que ya existe) — base `servigov`, tabla `servigov.eventos` `ReplacingMergeTree(copiado_en)` ordenada por `(entity_id, tipo, evento_id)`: re-copiar un evento no lo duplica (las consultas usan `FINAL`). Se crea sola la primera vez (`CREATE … IF NOT EXISTS`).
- Inserción: una por lote, `JSONEachRow`.
- Consultas: `sql/consultas/*.sql`, con parámetros tipados (`{entidad:String}`, `{desde:DateTime64(3, 'UTC')}`…). El SQL devuelve agregados crudos (sumas y conteos) y el redondeo se hace en TS, igual para memoria y ClickHouse. La mediana es la baja (`quantileExactLow(0.5)`).
- Tablero del programa: `sql/consultas/tablero_programa.sql` (una fila por persona y luego por entidad; `{entidades:Array(String)}`).
- Cliente: `@clickhouse/client` (`createClient({ url, username, password })`), importado solo si hay `CLICKHOUSE_URL`.

Las pruebas verifican el SQL enviado con un cliente simulado y que ClickHouse y memoria den lo mismo. Con `CLICKHOUSE_URL` en el `.env`, `test/clickhouse.real.test.ts` corre el SQL contra el servicio real con entidades `humo-<marca>-*` y las borra al terminar.

## Tablero del programa «Cuidadores de la Confianza»

`tableroPrograma({ anio, ahora, entidades: [{ entityId, nombre, servidores }], puntos, datosDeEjemplo? })` → `ProgramDashboardResponse` (memoria y ClickHouse dan lo mismo; prueba real en `test/clickhouse.real.test.ts`). Las entidades y los puntos los pone quien llama (la API los saca de Postgres); filas y totales son solo de esas entidades.

| Métrica | Definición |
|---|---|
| corte | min(ahora, 31-dic 23:59:59.999 del año en Bogotá); nada posterior cuenta |
| acceso | personas con `acceso_activado` / servidores (tope 100) |
| uso | con acceso y `sesion_iniciada` en (corte − 30 d, corte] / con acceso |
| recurrencia | activos con sesiones en 2+ semanas ISO distintas (hora de Bogotá) / activos |
| sesiones por semana | `sesionId` distintos de los activos en 30 días / activos / 4,3 |
| satisfacción | promedio de `sesion_calificada` del año |
| graduados vigentes | personas con `certificado_emitido` en (corte − 12 meses, corte] |
| meta | ceil(10 % × servidores) |
| estado | `en_meta` si graduados ≥ meta; `en_camino` si ≥ 50 % de meta × fracción del año; si no (o sin servidores), `rezagada` |
| habilidades | último `nivel_subido` por persona y habilidad (desempate `evento_id`); sin evento = nivel 1; solo personas con acceso. `dominioPromedio` = null |
| apoyo en vivo | usos del año; % con `ayudo` = 3 entre quienes respondieron |
| reportes | del año: nuevos = enviados − convertidos (mín. 0), convertidos, con riesgo |

Porcentajes y promedios con 1 decimal.

### Datos de ejemplo

`generarDemo({ semilla, ahora })`: 61 entidades (nombres de `content/programa/entidades.json` si existe; si no, «Entidad 01…»), 2.000 servidores, 20 puntos y un año de eventos (~27 mil con la semilla por defecto): unas entidades en meta, otras en camino y otras rezagadas. Todos los ids empiezan por `demo-`.

- `corepack pnpm --filter @servigov/analitica demo:cargar`: con `CLICKHOUSE_URL`, borra la demo anterior y la vuelve a cargar (`DEMO_SEMILLA` cambia la semilla).
- `corepack pnpm --filter @servigov/analitica demo:borrar`: borra todo lo que tenga el prefijo `demo-`.
- La API con `ANALITICA_DEMO=1` muestra esos datos con `datosDeEjemplo: true` (en memoria los genera ella misma).

## MotherDuck (documentación oficial consultada el 2026-12-12)

1. `exportarCorte(analitica, entidadId, { dir })` escribe `corte_<entidad>_<AAAAMMDD>.parquet` con DuckDB (`@duckdb/node-api` instala y corre en Windows); si DuckDB no carga o se pide `formato: 'csv'`, deja CSV.
2. `subirCorteAMotherDuck({ token, corte, entidadId })` abre `md:` con `DuckDBInstance.create('md:', { motherduck_token, custom_user_agent })` y hace `CREATE OR REPLACE TABLE servigov.main.corte_<entidad> AS SELECT * FROM read_parquet(…)`.
   - Token en la configuración de la conexión o en `motherduck_token`: [Authenticating to MotherDuck](https://motherduck.com/docs/key-tasks/authenticating-and-connecting-to-motherduck/authenticating-to-motherduck/).
   - Conexión desde Node.js con `@duckdb/node-api`: [Creating a new integration](https://motherduck.com/docs/integrations/how-to-integrate).
   - Cargar un archivo local en una tabla (`ATTACH 'md:'`, `CREATE DATABASE`, `CREATE OR REPLACE TABLE … AS SELECT * FROM '<archivo>'`): [From your local machine](https://motherduck.com/docs/key-tasks/loading-data-into-motherduck/loading-data-from-local-machine).

**Pendiente**: probar la subida con un token real.

## Variables

| Variable | Para qué |
|---|---|
| `CLICKHOUSE_URL` | URL HTTP(S) de ClickHouse (`https://<host>:8443`). Sin ella, memoria. |
| `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD` | Credenciales de ClickHouse |
| `MOTHERDUCK_TOKEN` | Subir cortes a MotherDuck (sin él, solo el archivo local) |
| `ANALITICA_DEMO` | (API) `1` = tablero del programa con datos de ejemplo |
| `DEMO_SEMILLA` | (`demo:cargar`) semilla de los datos de ejemplo |

## Pruebas

`corepack pnpm --filter @servigov/analitica test` — sin red: ClickHouse y MotherDuck simulados; DuckDB local de verdad para el Parquet.
