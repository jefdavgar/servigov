# Servigov · resumen de specs para construir

Fuente de verdad: https://claude.ai/artifact/EsjfFqkEmdwrGoPQpxL1dj (si algo no coincide, manda el documento).

## Alcance P0 (demo)
Landing · onboarding con código al correo e invitación desde admin · diagnóstico por voz de 3 casos (alternativa por chat) · ruta personalizada · lección con video + pregunta, clase con Sofía por texto y voz, quiz en el chat · práctica por voz con ciudadano simulado + evaluación con rúbrica · admin: alta de servidores y bandeja de revisión humana · vista del servidor con nota validada y plan · certificado PDF solo tras validación · responsive 390 y 1440 px.

P1: diseñador de rutas · certificado a SIGEP/LinkedIn/correo con Composio · tablero del líder (ClickHouse o vistas de Postgres) · trámites y entidades reales con Croma.

## Roles
servidor · mentora (revisa y ajusta evaluaciones) · enlace de entidad (invita a sus servidores, ve el tablero de su entidad y arma actividades propias con IA) · admin = equipo del programa en la Secretaría General (todas las entidades, meta anual) · contenido (lecciones, casos, rúbrica, bandeja de reportes, aprueba actividades).

## Reglas de validación humana
1. Toda evaluación de la IA nace como propuesta; cuenta solo si la mentora la confirma o ajusta.
2. Un ajuste guarda nota IA y nota mentora por criterio, con motivo obligatorio.
3. La bandeja ordena primero: baja confianza, posible info incorrecta, diferencia grande con intentos previos, solicitudes de certificado.
4. La ruta del diagnóstico se aplica de inmediato; la mentora la ve y puede cambiarla.
5. Certificado = todas las unidades obligatorias con práctica validada por una persona.
6. El modelo no se reentrena solo; los ajustes alimentan revisiones de rúbrica hechas por personas.
7. Sofía y los ciudadanos de práctica son personajes con nombres comunes y no dicen que son IA; la app avisa una vez que es una práctica y la evaluación sigue marcada como propuesta de la IA.

Estados de un intento: en curso → propuesta IA → en revisión → validado (confirmado o ajustado) → certificado emitido.

## Programa «Cuidadores de la Confianza» (ajustes del 12-dic)
Contexto: ~2.000 servidores, 61 entidades, 20 puntos de la red CADE, horario 7:00–16:30, celular Android y PC. Sesiones de 5 minutos o menos que no saquen a la gente del servicio. Contratos en `packages/contracts/src/programa.ts`.

1. **Gamificación (se revierte «sin racha ni XP»).** XP por lección, práctica enviada y validada, repaso, actividad asistida y reporte (máx. 1 al día). Nivel general por XP. Racha = días hábiles seguidos (lunes a sábado) con una lección, práctica o repaso; domingo y festivos no la rompen. Insignia digital «Cuidador de la Confianza» (equivale al PIN) = certificado validado por una persona; vence con él. Repasos a los 3, 10 y 30 días hábiles de lograr una unidad, con recordatorio en el horario 7:00–16:30 por app o correo. XP, racha y niveles miden práctica: nunca son la nota. El apoyo en vivo no da XP. Sin ranking público entre personas.
2. **Ruta por 3 habilidades**, cada una con niveles 1-3 (Básico, Intermedio, Avanzado):
   - Técnicas: los 25 protocolos del Manual de servicio a la ciudadanía v3.
   - Socioemocionales: primeros auxilios emocionales y desescalar al ciudadano inconforme.
   - Estratégicas: coordinador de punto (picos de demanda, disculpas, redistribuir).
   Dominio = unidades logradas del nivel / unidades del nivel; unidad lograda = práctica validada por la mentora ≥ umbral, o quiz ≥ 80 % si la unidad no tiene práctica. Al llegar a 80 % sube de nivel y las unidades dominadas salen de las recomendaciones (solo vuelven como repaso).
3. **Apoyo en vivo en el puesto**: botón «Tengo un ciudadano exaltado» a un toque desde cualquier pantalla de /app. Primero un ejercicio de regulación de ≤ 90 s (respiración, anclaje 5-4-3-2-1, agua fría en las manos), luego pasos para desescalar y cuándo pedir ayuda. Contenido estático, sin IA, carga sin red tras la primera visita. Aviso fijo: es primer auxilio emocional y no reemplaza apoyo psicológico. Solo se mide el uso, nunca lo que pasó.
4. **Autogestión por entidad**: el enlace escribe una idea («lunes al parque con gestores»), la IA arma la actividad (objetivo, habilidad, pasos, materiales, cómo se mide) en borrador, el enlace la edita y la envía; la aprueba una persona de contenido o del programa distinta al autor. Los servidores de la entidad la ven y marcan asistencia.
5. **«Me pasó esto»**: reporte de situaciones fuera de protocolo (texto o voz). Se tapan datos del ciudadano (cédulas, teléfonos, correos, nombres) antes de guardarlo; por defecto sin el nombre del servidor. La IA sugiere categoría, habilidad y si sirve como caso; con riesgo va primero. Llega a la bandeja de contenido, que responde, descarta o lo convierte en caso de práctica en borrador.
6. **Tablero del programa** (admin, por entidad y total): % de acceso (activaron / registrados), % de uso (sesión en 30 días / con acceso), recurrencia (activos que volvieron en 2+ semanas del último mes), satisfacción 1-5 por sesión, graduados vigentes frente a la meta anual (10 % de los servidores de cada entidad), uso del apoyo en vivo y reportes. El enlace ve solo su entidad. Certificado e insignia con vigencia anual.
7. **Trámites**: la fuente es bogota.gov.co (Guía de trámites y servicios); los casos enlazan su ficha allí. Las fichas de Croma quedan como apoyo secundario para el equipo de contenido.

## Specs finales (12-dic, noche)
Salen de la charla con la Secretaría y de la propuesta «Ruta del Cuidador» del equipo. Mandan sobre lo anterior si chocan. Detalle y motivos en `docs/decisiones.md`.

1. **Respuestas solo sobre lo vigente y de su entidad.** Sofía y el apoyo en vivo solo hablan de normatividad, programas, beneficios, resoluciones y actos administrativos vigentes de la entidad del servidor. Quien sirve al Distrito (Red CADE, Línea 195) ve lo del Distrito. Cada respuesta cita su fuente y la fecha de vigencia; sin fuente vigente, lo dice y no inventa.
2. **La atención real no se graba ni se transcribe.** El micrófono solo se usa para practicar con ciudadanos simulados.
3. **La atención real se mide con las encuestas que ya existen** (presencial por QR, telefónica 195 y SMS, virtual). Solo agregados por punto y mes con 10 respuestas o más; las encuestas no identifican al servidor y Servigov nunca las cruza por persona. Métricas: % de trato bajo (1 o 2) por canal y % de solicitud resuelta, contra la línea base sep-dic 2026. El texto libre se depura antes de cualquier IA.
4. **Quejas sobre un funcionario: fuera de alcance.** Hoy su única fuente es la respuesta abierta de la encuesta y las atienden Talento Humano y Control Interno con sus protocolos. «Me pasó esto» lo dice en pantalla.
5. **Lo que no medimos:** negligencia, olvido de protocolos ni emoción del ciudadano más allá de las encuestas. Ningún tablero ni texto dice que los mide.
6. **Piloto sin tecnología (dulce y tarjeta antes de la atención):** no se mide en Servigov. La medición está prevista para 2027; si se hace, entra como una intervención más por punto y fecha en el análisis antes y después.
7. **Bitácora del Cuidador (sondeo del servidor), semanal y de menos de 1 minuto:** situación más retadora de la semana, qué le ayudó y cómo terminó la semana (1 a 5). Anónima o con nombre en cada respuesta; nunca la ven jefes ni cuenta para evaluar; agregados solo con 10 personas o más. Con señales de riesgo muestra de inmediato el ejercicio de regulación y la ruta de SST o la Línea 106. Al final sugiere qué practicar según su habilidad más débil, con recomendaciones fijas y sin lenguaje clínico. Reemplaza la idea de un sondeo diario de ánimo.
8. **Indicadores del reto con las fórmulas del equipo:** uso activo (activos del mes / con acceso), Cuidadores recurrentes (certificados del año con una certificación anterior / certificados del año), recuerdan lo aprendido (aciertos a los 3 meses / respuestas válidas, más la retención de los repasos) y satisfacción de los servidores (variación antes y después). La recurrencia por semanas queda como dato de apoyo.
9. **Canal telefónico primero en la práctica:** tiene 10,4 % de trato bajo frente a 1,2 % presencial; se agregan casos de llamada difícil.
10. **Roles del equipo:** Cuidador = servidor; Coordinador de punto = habilidad estratégica; Enlace / Talento Humano = enlace; Equipo EHS de la DDCS = contenido y mentora; Dirección y analítica = admin. La vista de alcaldías locales (Secretaría de Gobierno) queda para después.
11. **Despliegue final en Azure.** Opción de bajo costo con Container Apps y PostgreSQL Burstable (unos 500 a 800 USD al mes). El modelo de IA se puede cambiar; Claude también está en Azure AI Foundry.

Preguntas abiertas para la DDCS: qué autoriza el «¿Autoriza?» de las encuestas; si la encuesta telefónica distingue el agente de IA de la Línea 195 de una persona; metas por entidad y ficha del indicador 3.2 del CONPES 42; si su clasificador de sentimiento se puede usar por API; quién atiende las alertas de riesgo de la bitácora (SST de cada entidad o la DDCS).

## Datos (PostgreSQL)
| Tabla | Campos clave |
|---|---|
| entities | id, nombre, código SIGEP |
| users | id, entity_id, email, nombre, rol (servidor, mentora, admin, contenido), canal, mentor_id |
| login_codes | user_id, código con hash, vence_en, usado_en |
| routes | id, entity_id, nombre, canal, diagnóstico_activo, umbral |
| units | id, título, criterio_principal, orden |
| route_units | route_id, unit_id, orden, obligatoria |
| lessons | id, unit_id, tipo (video, clase, quiz, práctica), contenido_json |
| cases | id, unit_id, persona_simulada, situación, objetivo, voz_id |
| enrollments | user_id, route_id, unidades_saltadas, estado |
| attempts | id, user_id, lesson_id o case_id, modo (voz, chat), transcripción, audio_url, estado |
| ai_evaluations | attempt_id, puntajes_json, evidencia_json, confianza, banderas, modelo, versión_rúbrica |
| human_reviews | attempt_id, mentor_id, decisión (confirma, ajusta), puntajes_finales_json, motivo, comentario, plan_json, revisado_en |
| certificates | id, user_id, route_id, emitido_en, pdf_url, validado_por |
| events | user_id, tipo, payload_json, creado_en |
| (programa) units + | habilidad, nivel |
| xp_ledger | user_id, motivo, xp, ref_id, creado_en |
| repasos | id, user_id, unit_id, vence_en, hecho_en, aciertos |
| reminder_prefs | user_id, activo, hora, canal, dias |
| sessions | id, user_id, tipo, dispositivo, ref_id, iniciada_en, puntaje |
| reports | id, entity_id, user_id, mostrar_nombre, texto_redactado, canal, punto_id, triage_json, estado, respuesta, atendido_por, case_id |
| activities | id, entity_id, autor_id, idea, campos, estado, propuesta_ia, revisada_por, motivo_rechazo |
| activity_attendance | activity_id, user_id, creado_en |
| puntos | id, nombre, tipo, localidad · users.punto_id |
| certificates + | vence_en (emitido + 12 meses) |

## API (REST bajo /api)
- `POST /auth/code`, `POST /auth/verify`
- `POST /admin/users`, `GET /admin/users`
- `POST /diagnostic/start`, `POST /diagnostic/:id/turn`, `POST /diagnostic/:id/finish`
- `GET /me/route`
- `GET /lessons/:id`, `POST /lessons/:id/answer`
- `POST /practice/start`, `POST /practice/:id/turn`, `POST /practice/:id/finish`
- `GET /voice/session` (credencial de voz de corta duración)
- `GET /reviews?status=pending`, `POST /reviews/:attemptId`
- `GET /me/feedback/:attemptId`
- `POST /certificates/:routeId`
- `GET/PUT /admin/routes/:id` (P1)

## Evaluación con IA
Rúbrica 0-100: empatía, claridad, información correcta, cierre. Cada puntaje cita una frase exacta de la transcripción. El evaluador responde solo este JSON, validado antes de guardar:

```json
{
  "criterios": [
    {"id": "empatia", "puntaje": 92, "evidencia": "frase exacta", "sugerencia": "texto corto"}
  ],
  "total": 86,
  "confianza": 0.78,
  "banderas": ["posible_info_incorrecta"],
  "momentos": [{"t": "0:48", "tipo": "mejorar", "frase": "...", "nota": "..."}]
}
```
Tres roles con prompts separados: Sofía y ciudadano simulado (modelo rápido), evaluador (modelo capaz). Casos y rúbrica en `content/`.

## Voz
Navegador → ElevenLabs (voz a texto) → Claude → ElevenLabs (texto a voz). Si la voz falla, la práctica sigue por chat.

## Privacidad
Lo mínimo: nombre, correo de trabajo, entidad, canal · audio de la práctica transcrito y borrado a los 30 días salvo marca de la mentora; la atención real nunca se graba · el servidor ve su nota, quién la validó y por qué cambió · el tablero muestra avance y puntajes validados, nunca el diagnóstico como nota · llaves solo en el servidor.

## Local
```
docker compose -f infra/docker-compose.yml up -d db
pnpm install
pnpm db:migrate && pnpm db:seed
pnpm dev
```
Variables: ver `.env.example`.
