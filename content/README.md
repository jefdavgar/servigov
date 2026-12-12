# content

Contenido editable por el rol **contenido**: rúbrica de evaluación versionada y casos (diagnóstico y práctica). Lo leen `packages/ai` (prompts, ciudadano simulado y evaluador) y `packages/db` (semillas). Todo se valida con zod al cargar (`packages/ai/src/content.ts`); un JSON mal formado rompe las pruebas, no la demo.

> **Contenido de ejemplo.** Casos, personas y datos son ficticios pero verosímiles (trámites distritales genéricos de Bogotá, sin normas, plazos ni tarifas exactas). El equipo de contenido los reemplazará por casos revisados.

## Archivos

| Archivo | Qué es |
|---|---|
| `rubrica.json` | Rúbrica 0-100 con versión (`version`), niveles y descriptores por criterio: `empatia`, `claridad`, `informacion_correcta`, `cierre`. El total es el promedio ponderado por `peso`. |
| `casos/diagnostico-0N.json` | 3 casos cortos del diagnóstico por voz (`tipo: "diagnostico"`). |
| `casos/practica-0N.json` | 4 casos de práctica con ciudadano simulado (`tipo: "practica"`). |
| `fuentes/tramite-*.json` | Fichas de trámites con forma SUIT (`clase: "tramite"`). Hoy son 5 **de ejemplo** (`ejemplo: true`, `as_of: null`, sin montos ni normas); se reemplazan con datos de Croma. Las lee `packages/fuentes`. |
| `fuentes/entidades-*.json` | Entidades con forma SIGEP II (`clase: "entidades"`), solo datos institucionales. |

## Forma de un caso

Los campos de `Case` de `@servigov/contracts` (`id`, `unitId`, `titulo`, `personaSimulada`, `situacion`, `objetivo`, `vozId`) más:

- `tipo`: `diagnostico` | `practica`.
- `canal`: `presencial` | `telefonico` | `virtual`.
- `datosCorrectos`: lo que el servidor debería decir. Lo usa el evaluador para «información correcta»; el ciudadano simulado no lo revela.
- `guion`: intervenciones del ciudadano en orden, con `emocion` 1-4. El modo simulado las sigue tal cual; el modo real las usa como guía.
- `cierre`: lo que dice el ciudadano al terminar.

`personaSimulada` empieza por el nombre ficticio seguido de coma: el ciudadano se presenta con ese nombre y aclara que es IA (lo agrega el código, no hace falta escribirlo). `vozId` es opcional: si es `null` se usa `ELEVENLABS_VOICE_CITIZEN`. Los `unitId` (`unidad-…`) son provisionales hasta que `packages/db` fije las unidades.

Cambiar la rúbrica = subir `version`: las evaluaciones guardan la versión con que se hicieron.

## Casos desde fichas SUIT

`generarCasoDesdeFicha` (`packages/fuentes`) arma un borrador de caso de práctica a partir de una ficha: `datosCorrectos` sale de la ficha y termina con la fuente citada. Nace en `borrador`; solo entra a `casos/` cuando una persona de contenido lo aprueba (`aprobarBorrador` → `casoParaContenido`).
