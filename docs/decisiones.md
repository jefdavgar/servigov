# Decisiones y supuestos

Registro corto de lo que se decidió fuera de las specs o para concretarlas. Si una decisión cambia, se agrega una fila nueva (no se borra la anterior).

| Fecha | Decisión | Motivo |
|---|---|---|
| 2026-12-12 | Se agrega `packages/contracts` a la estructura de specs: tipos TS + esquemas zod compartidos. | Es la frontera entre frentes (web, API, IA/voz, datos) que trabajan en paralelo. |
| 2026-12-12 | Base de datos local con PGlite (Postgres embebido); Postgres real vía `DATABASE_URL`. `infra/docker-compose.yml` queda opcional. | Docker no está disponible en la máquina de desarrollo. |
| 2026-12-12 | pnpm 12 vía `corepack pnpm`; los scripts de la raíz llaman `corepack pnpm`. `allowBuilds: esbuild` en `pnpm-workspace.yaml`. | pnpm no está en el PATH; esbuild (de tsx) necesita su script de instalación. |
| 2026-12-12 | Paquetes internos exportan su fuente TS (`exports` → `src/index.ts`), sin paso de build. | Vite, tsx y Vitest compilan TS; menos piezas y cambios visibles al instante entre frentes. |
| 2026-12-12 | Stack: TypeScript 7, React 19, Vite 8, react-router 7 (paquete `react-router`), Fastify 5, zod 4, Vitest 5, jsdom 29, íconos lucide-react. | Versiones vigentes; jsdom 31 exige Node ≥ 24.15 y la máquina tiene 24.12. Lucide = íconos de línea de 2 px como pide el prototipo. |
| 2026-12-12 | Paleta v3 portada tal cual del bloque v3 de `sg.css` (azul base; `--cta` azul→turquesa; `--hero` azul-turquesa-verde; activo turquesa; progreso turquesa→verde; burbuja propia menta `#D8F6EC`). | El prototipo trae v3 explícito; no hubo que derivar colores. |
| 2026-12-12 | Variables CSS con los mismos nombres del prototipo (`--b600`, `--t700`…); se agregan `--line-strong`, `--track`, `--lock`, `--mint`, `--progress`, `--active`, sombras de color, `--focus-ring`, fuentes, espacios y `--touch`. Clases de componentes con prefijo `sg-`. | Comparar 1:1 con el prototipo en QA y no usar valores sueltos. |
| 2026-12-12 | Badge «Ahora» en turquesa (el prototipo lo dejó azul). | v3: el estado activo es turquesa. |
| 2026-12-12 | Botón pequeño a 44 px (el prototipo usa 40). Ghost = translúcido para fondos oscuros o con degradado. | Regla de controles ≥ 44 px; ghost se usa sobre hero y llamada en el prototipo. |
| 2026-12-12 | Un solo `AppShell` pinta barra lateral y barra inferior; el CSS muestra una u otra por ancho (≤ 767 px teléfono). `MobileShell` y `DesktopShell` fuerzan un modo (galería, pruebas). | Responsive solo por CSS, nunca por user-agent. |
| 2026-12-12 | Contratos en camelCase con los nombres de la spec (español donde la spec está en español); ids `string`; fechas ISO 8601. `packages/db` mapea a snake_case. | Un solo vocabulario entre frentes. |
| 2026-12-12 | Supuesto: `canal` ∈ `presencial`, `telefonico`, `virtual`. Estado de inscripción ∈ `activa`, `completada`, `pausada`. | La spec nombra el campo sin valores. |
| 2026-12-12 | `Lesson` y `Case` llevan `titulo` (no está en la tabla de specs). | La ruta, la bandeja y las pantallas lo muestran. |
| 2026-12-12 | `AiEvaluation` estricto: claves extra se rechazan; los 4 criterios exactamente una vez; banderas cerradas (`posible_info_incorrecta`, `baja_confianza`, `transcripcion_incompleta`, `fuera_de_tema`); `momentos.tipo` ∈ `bien`, `mejorar`; `t` en «m:ss». `findMissingEvidence` comprueba que cada evidencia sea literal. | «JSON validado antes de guardar» y «cada puntaje cita una frase exacta». |
| 2026-12-12 | `ChatMessage.isAi` es obligatorio y debe ser `true` exactamente para `sofia` y `ciudadano`. | Sofía y los ciudadanos simulados siempre dicen que son IA; la UI pinta `AiTag`. |
| 2026-12-12 | Estados del intento lineales (`ATTEMPT_TRANSITIONS`, `canTransition`); ninguna transición salta la revisión humana. | Regla «la IA propone y una persona valida». |
| 2026-12-12 | Revisión: `confirma` no lleva ajustes; `ajusta` exige al menos un puntaje y motivo. `HumanReview` guarda siempre puntaje IA y puntaje mentora por criterio. | Specs §3, regla 2. |
| 2026-12-12 | Sesión en cookie httpOnly que pone `POST /auth/verify`; el cliente http usa `credentials: 'include'`. `POST /auth/code` responde igual exista o no el correo. | No exponer tokens al JS ni revelar quién tiene cuenta. |
| 2026-12-12 | El diagnóstico devuelve fortalezas, focos y la ruta; nunca una nota. Certificado no disponible = 409 `certificado_no_disponible` con `unidadesPendientes`. | Privacidad (§ Privacidad) y regla 5. |
| 2026-12-12 | Errores de la API con forma `{ error: { code, message, details? } }`; el cliente los lanza como `ApiError`. | Un solo manejo de errores en el front. |
| 2026-12-12 | La API corre con tsx también fuera de desarrollo por ahora (sin `build`); se empaqueta al hacer el contenedor de Cloud Run. `HOST` por defecto `127.0.0.1` (en Cloud Run, `0.0.0.0`). Lee `.env` de la raíz con `process.loadEnvFile`; en producción exige `DATABASE_URL`, `SESSION_SECRET` y `ANTHROPIC_API_KEY`. | Base mínima sin pasos de build; todas las variables opcionales en desarrollo. |
| 2026-12-12 | `/_ui` solo existe en desarrollo (import dinámico dentro de `import.meta.env.DEV`; no entra al build). | Galería para el equipo, nunca para usuarios. |
| 2026-12-12 | Cliente simulado mínimo: `health`, `authCode`, `authVerify`; el resto rechaza `ApiError` 501 `mock_pendiente`. | El frente web lo completa pantalla por pantalla. |
| 2026-12-12 | `/bienvenida` agrupa M06-M09 (bienvenida y diagnóstico); una ruta desconocida muestra el placeholder M24. | La lista de rutas no tiene una ruta propia para el diagnóstico. |
