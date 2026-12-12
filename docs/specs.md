# Servigov · resumen de specs para construir

Fuente de verdad: https://claude.ai/artifact/EsjfFqkEmdwrGoPQpxL1dj (si algo no coincide, manda el documento).

## Alcance P0 (demo)
Landing · onboarding con código al correo e invitación desde admin · diagnóstico por voz de 3 casos (alternativa por chat) · ruta personalizada · lección con video + pregunta, clase con Sofía por texto y voz, quiz en el chat · práctica por voz con ciudadano simulado + evaluación con rúbrica · admin: alta de servidores y bandeja de revisión humana · vista del servidor con nota validada y plan · certificado PDF solo tras validación · responsive 390 y 1440 px.

P1: diseñador de rutas · certificado a SIGEP/LinkedIn/correo con Composio · tablero del líder (ClickHouse o vistas de Postgres) · trámites y entidades reales con Croma.

## Roles
servidor · mentora (revisa y ajusta evaluaciones) · líder/admin de entidad (invita, asigna mentoras, rutas, tablero) · contenido (lecciones, casos, rúbrica).

## Reglas de validación humana
1. Toda evaluación de la IA nace como propuesta; cuenta solo si la mentora la confirma o ajusta.
2. Un ajuste guarda nota IA y nota mentora por criterio, con motivo obligatorio.
3. La bandeja ordena primero: baja confianza, posible info incorrecta, diferencia grande con intentos previos, solicitudes de certificado.
4. La ruta del diagnóstico se aplica de inmediato; la mentora la ve y puede cambiarla.
5. Certificado = todas las unidades obligatorias con práctica validada por una persona.
6. El modelo no se reentrena solo; los ajustes alimentan revisiones de rúbrica hechas por personas.
7. Sofía y los ciudadanos simulados siempre dicen que son IA.

Estados de un intento: en curso → propuesta IA → en revisión → validado (confirmado o ajustado) → certificado emitido.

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
Lo mínimo: nombre, correo de trabajo, entidad, canal · audio transcrito y borrado a los 30 días salvo marca de la mentora · el servidor ve su nota, quién la validó y por qué cambió · el tablero muestra avance y puntajes validados, nunca el diagnóstico como nota · llaves solo en el servidor.

## Local
```
docker compose -f infra/docker-compose.yml up -d db
pnpm install
pnpm db:migrate && pnpm db:seed
pnpm dev
```
Variables: ver `.env.example`.
