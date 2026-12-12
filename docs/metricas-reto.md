# Métricas del reto

El reto pide medir en el tablero de `/admin` (Tablero del líder): acceso, uso, recurrencia, satisfacción, la meta de 10 % de servidores graduados por entidad al año y la recertificación anual. El admin las ve por entidad y en total; el enlace, solo las de su entidad. Con `ANALITICA_DEMO=1` (y en el modo simulado de la web) todo sale de datos de ejemplo, marcados con la insignia «Datos de ejemplo».

Todo se calcula de la tabla de eventos (Postgres es la fuente de verdad; ClickHouse o la memoria son una copia de solo lectura). Los denominadores (servidores por entidad) salen de Postgres.

## Cobertura

| Métrica del reto | ¿Estaba? | Dónde | Cómo se calcula |
|---|---|---|---|
| Acceso: % de invitados que activaron la cuenta | Sí | `GET /api/programa/tablero` · `accesoPct` · `packages/analitica/src/programa.ts` · `sql/consultas/tablero_programa.sql` | Con evento `acceso_activado` / servidores registrados de la entidad (el alta la hace el admin o el enlace, así que «registrado» = «invitado») |
| Acceso: tiempo a la primera lección | Agregado | `GET /api/programa/metricas` · `acceso.primeraLeccionHoras`, `acceso.empezaron7dPct` · `packages/analitica/src/metricas-reto.ts` · `sql/consultas/metricas_reto.sql` | Horas promedio entre `acceso_activado` y la primera `sesion_iniciada` de tipo lección o clase (solo quien ya empezó) · % de los que tienen acceso y empezaron dentro de 7 días |
| Uso: % con sesión en 30 días | Sí | `tablero` · `usoPct`, `sesionesPorSemana` | Con una `sesion_iniciada` en 30 días / con acceso · sesiones de 30 días / activos / 4,3 |
| Uso: activos semanales y mensuales | Agregado | `metricas` · `uso.activos7dPct`, `uso.activos30dPct` (y conteos) | Con acceso y una sesión en los últimos 7 / 30 días, sobre los que tienen acceso |
| Uso: lecciones y prácticas por semana | Agregado | `metricas` · `uso.leccionesPorSemana`, `uso.practicasPorSemana` | Sesiones distintas de lección o clase (o de práctica) en 30 días, con acceso / 4,3 |
| Recurrencia: volvieron 2+ semanas | Sí | `tablero` · `recurrenciaPct` | Activos de 30 días con sesión en 2 o más semanas ISO distintas (hora de Bogotá) / activos |
| Recurrencia: vuelve la semana siguiente | Agregado | `metricas` · `recurrencia.volvioPct` | Activos la semana anterior (7 a 14 días atrás) que también lo están esta semana (últimos 7 días) / activos la semana anterior |
| Recurrencia: rachas | Agregado (equipo) · ya existía (individual) | `metricas` · `recurrencia.rachaPct`; la racha personal ya está en `/api/me/progreso` (`Streak`) | Con actividad en cada una de las últimas 3 semanas móviles / con acceso |
| Satisfacción: captura 1–5 | Sí | Portal: `CalificaSesion` (cierre de práctica en `Feedback.tsx`, lecciones, clases y repasos) → `POST /api/me/sesiones/:id/calificar` → evento `sesion_calificada` | 5 caritas, un toque, opcional, sin texto. Es del servidor sobre la experiencia; no es nota ni entra al certificado |
| Satisfacción: promedio | Sí | `tablero` · `satisfaccion` | Promedio de las calificaciones del año |
| Satisfacción: % satisfechos (4 o 5) | Agregado | `metricas` · `satisfaccion.satisfechosPct`, `calificaciones` | Calificaciones de 4 o 5 / calificaciones del año |
| Meta 10 % de graduados por entidad al año | Sí | `tablero` · `graduadosVigentes`, `meta`, `avanceMetaPct`, `estado` (en meta, en camino, rezagada) · tabla «Entidades» de la web | Personas con certificado emitido (validado por la mentora) en 12 meses / meta = techo del 10 % de los servidores. Estado: en meta ≥ 100 %; en camino si lleva al menos la mitad de lo esperado a la fecha; rezagada por debajo |
| Recertificación anual (vigentes, por vencer, vencidos) | Agregado | `metricas` · `recertificacion.{vigentes,porVencer,vencidos}` · tarjeta «Recertificación anual» | Por persona, su último `certificado_emitido`: vigente si fue en los últimos 12 meses; por vencer si vigente y vence en 60 días; vencido si pasó de 12 meses |

## Piezas nuevas

- Contrato: `packages/contracts/src/metricas.ts` (`MetricasRetoResponse`) y endpoint `programMetrics` al final de `endpoints.ts`.
- Analítica: `packages/analitica/src/metricas-reto.ts` (agregados y cocientes, iguales en memoria y ClickHouse), `sql/consultas/metricas_reto.sql`, `metricasReto()` en la interfaz `Analitica`.
- API: `apps/api/src/routes/programa-metricas.ts` (admin y enlace; otros roles 403; 503 si la analítica falla).
- Web: `apps/web/src/pages/admin/MetricasReto.tsx` bajo las tarjetas del tablero del programa; simulación en `api/mock/programa-gestion.ts`. Estilos con tokens existentes al final de `styles/gestion.css`.
- Demo: `packages/analitica/src/demo.ts` agrega primera lección, semanas seguidas, certificados por vencer y vencidos con un segundo generador aleatorio, así que los números que ya generaba no cambian.

## Supuestos

- «Invitado» = servidor registrado en Postgres con rol `servidor`; no hay una tabla de invitaciones aparte.
- «Graduado» = certificado emitido, y el certificado solo se emite tras la validación de una persona (mentora). Un certificado vigente dura 12 meses; los «vigentes» de recertificación son los mismos «graduados vigentes» del tablero.
- La meta del 10 % se mide con graduados vigentes en una ventana móvil de 12 meses, no por año calendario, y el estado usa la regla que ya tenía el tablero para no mostrar dos estados distintos de la misma entidad.
- Los certificados se cuentan aunque la persona no haya activado la cuenta en el periodo; uso, recurrencia y tiempo a la primera lección solo cuentan a quien tiene acceso activado.
- Las semanas son móviles contra el corte (los 7 días anteriores, luego los 7 previos, etc.), no semanas ISO, para que «activos semanales» y «volvió la semana siguiente» sean comparables con cualquier fecha de corte. La recurrencia de 2+ semanas del tablero sigue usando semanas ISO en hora de Bogotá.
- El tiempo a la primera lección ignora a quien tiene una lección anterior a su activación (dato inconsistente) y a quien aún no empezó; es un promedio, por eso se acompaña del % que empezó en 7 días.
- Lecciones y prácticas por semana son totales de la entidad (no por persona) en un promedio de 30 días.
- La consulta de ClickHouse nueva se probó contra el doble de pruebas (mismos agregados que la memoria); no se ejecutó contra un ClickHouse real en esta rama.
