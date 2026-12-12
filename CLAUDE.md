# Servigov · aprende fácil, atiende mejor

Servidores públicos de Bogotá aprenden y practican atención a la ciudadanía. Reto de empleabilidad, LatAm GovTech.

- Specs (fuente de verdad): https://claude.ai/artifact/EsjfFqkEmdwrGoPQpxL1dj — resumen en `docs/specs.md`.
- Prototipo: https://claude.ai/artifact/73brURZDtRgEoinSvfS511 — M01-M24 (teléfono), D01-D15 (computador). Checklist en `qa/checklist.md`.

## Producto
- Una sola app web responsive: landing `/`, onboarding `/entrar` y `/bienvenida`, portal de servidores `/app`, administración `/admin`. Sin app nativa. QA a 390 y 1440 px.
- Recorrido: correo de la entidad + código de 6 dígitos (sin contraseña) → diagnóstico por voz la primera vez → ruta personalizada → lecciones (video, clase con Sofía, quiz) → práctica con ciudadano simulado (voz o chat) → evaluación de la IA → validación de la mentora → certificado.
- **La IA propone y una persona valida.** Ninguna nota de la IA cuenta ni se muestra como definitiva sin la mentora; sin validación humana no hay certificado. Estados de un intento: en curso → propuesta IA → en revisión → validado (confirmado o ajustado) → certificado emitido.
- Sofía y los ciudadanos de práctica son personajes con nombres comunes y no dicen que son IA; la app avisa una vez que es una práctica y la evaluación sigue marcada como propuesta de la IA. La voz siempre tiene alternativa por chat.

## Stack
React + TypeScript (Vite) · Node + TypeScript (`/api`) · PostgreSQL · Claude (Sofía y ciudadano: modelo rápido; evaluador: modelo capaz; JSON validado antes de guardar) · ElevenLabs (voz ↔ texto) · Croma (trámites SUIT, entidades SIGEP) · Composio, ClickHouse/MotherDuck (P1) · Cloud Run + Cloud SQL + Secret Manager.

Monorepo pnpm (vía `corepack pnpm`, no está en el PATH) · Node 24 · TypeScript 7 estricto · React 19 + Vite 8 + react-router 7 · Fastify 5 · zod 4 · Vitest 5. Los paquetes internos se consumen como fuente TS (sin build). Decisiones en `docs/decisiones.md`.

```
apps/web            Vite + React: rutas, layouts, cliente API (src/api: mock | http), galería /_ui (solo dev)
apps/api            Fastify :8787 bajo /api: src/routes, src/domain (reglas puras), src/services (E/S), src/env.ts
packages/contracts  FRONTERA entre frentes: entidades, AttemptState, AiEvaluation, endpoints, ApiClient, interfaces IA/voz
packages/ui         tokens.css/tokens.ts (paleta v3) + componentes accesibles + shells responsive
packages/ai         implementa TutorAgent, CitizenSimulator, Evaluator, STT/TTS, VoiceSessionIssuer
packages/db         esquema, migraciones y semillas (PGlite local, Postgres vía DATABASE_URL)
content/  qa/  infra/  docs/
```

Comandos: `corepack pnpm install` · `corepack pnpm dev` (web :5173 + api :8787) · `corepack pnpm -r typecheck` · `corepack pnpm -r test` · `corepack pnpm --filter web build`. `VITE_API_MODE=http` usa la API real (proxy `/api`); por defecto `mock`.

Contratos: todo cambio de forma de datos entre frentes se hace primero en `packages/contracts` (esquema zod + tipo) y se anuncia; la API valida entradas con esos esquemas y el cliente http valida respuestas.

## Orden de construcción
1. Tokens y componentes del prototipo (azul base, acentos verde y turquesa).
2. Esqueleto con las cuatro zonas y layout responsive.
3. Base de datos, semillas y API mínima.
4. Landing y onboarding (código al correo, bienvenida, alta desde admin).
5. Portal: ruta y práctica por chat con ciudadano simulado + evaluación IA.
6. Admin: bandeja de revisión humana; luego la vista del servidor con su acompañamiento.
7. Voz en vivo, diagnóstico y ruta personalizada.
8. Lecciones (video, clase con Sofía, quiz) y certificado.
9. Diseñador de rutas y tablero (P1).

Cada pantalla terminada se compara con su tablero del prototipo (390 y 1440 px), captura en `qa/capturas/`, marca en `qa/checklist.md`; diferencias en `qa/cambios.md`.

## Reglas de trabajo
- Repo **solo local, sin remoto**. Se publica al arrancar el reto, por partes y con commits pequeños. No agregar remotos ni hacer push sin OK.
- Llaves solo en `.env` (no se sube) y Secret Manager; el navegador recibe credenciales de voz de corta duración.
- Datos de demo ficticios. Guardar lo mínimo: nombre, correo de trabajo, entidad, canal.
- Colores, tipo y espacios desde tokens; un paso principal y un solo botón primario por pantalla; controles ≥ 44 px; flujos completos con teclado y lector de pantalla.
