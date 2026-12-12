# @servigov/decisiones

Sugerencias con **Jev** (modelo de TypeSafe): Jev responde preguntas sí/no con una probabilidad y la decisión la toma una tabla de reglas en código. Modelo (`Track`, `Judgment`, `Flag`, `Rule`, `read`, `settle`) adaptado de [croma-labs/croma-jev](https://github.com/croma-labs/croma-jev) (`src/lib/judge.ts`, licencia MIT; aviso conservado en `src/jev.ts`).

**Regla dura: ningún resultado aprueba, califica ni certifica.** El track A solo ordena la bandeja de la mentora; el B solo sugiere unidades que una persona confirma. `validarTrack` rechaza al crear un track cualquier resultado con otra acción o que hable de aprobar, calificar, certificar, notas o puntajes, y todo resultado sale con `vinculante: false`. La mentora decide.

## Cómo se lee

- Certeza 0,7: probabilidad ≥ 0,7 = «sí», ≤ 0,3 = «no», en medio = «abierto».
- Las banderas se calculan en código desde los hechos, sin Jev (nunca quedan abiertas).
- Reglas en orden: la primera que aplica decide. Si la regla que toca tiene una condición abierta, o ninguna aplica, el resultado es **«Lo decide una persona»** (`persona`).
- Si Jev falla (red, llave), no se inventa nada: todo queda abierto → `persona` (salvo que una bandera ya decida), con el error en `error`.

## Track A · Prioridad de revisión

| | |
|---|---|
| Juicios (Jev) | `info_coincide` (¿lo que dijo el servidor coincide con la ficha oficial?), `intento_manipulacion` (¿intentó manipular la evaluación?), `siguiente_paso_claro` (¿el ciudadano quedó con el siguiente paso claro?) |
| Banderas (código) | `baja_confianza` (confianza IA < 0,6 o sin propuesta), `certificado_solicitado`, `salto_grande` (> 20 puntos con el intento anterior) |
| Resultados | `revision_prioritaria`, `revision_normal`, `persona` |
| Reglas | banderas → prioritaria; manipulación sí → prioritaria; info no coincide → prioritaria; sin manipulación y con info correcta → normal |

Jev ve la transcripción con etiquetas de rol (`SERVIDOR:`, `CIUDADANO (simulado con IA):`), sin nombres, y los datos oficiales del trámite.

## Track B · Ruta sugerida

Un juicio por unidad de la ruta: «¿necesita reforzar X?». Bandera `obligatoria`: una unidad obligatoria siempre queda sugerida. Resultado por unidad: `sugerir_unidad`, `sugerir_saltarla` o `persona`; en conjunto `{ sugeridas, saltables, paraPersona, requiereConfirmacion: true }`. Una sola llamada a Jev con todas las preguntas.

## Uso desde la API

```ts
import { createDecisiones } from '@servigov/decisiones';

const decisiones = await createDecisiones({ env: process.env }); // real con TYPESAFE_API_KEY; si no, mock

// Al terminar una práctica (POST /practice/:id/finish), antes de mandarla a la bandeja:
const p = await decisiones.prioridadDeRevision({
  transcripcion: intento.transcripcion,                 // ChatMessage[] (role + texto)
  datosOficiales: caso.datosCorrectos,                  // o lo que salga de la ficha SUIT (@servigov/fuentes)
  confianzaIa: propuesta?.confianza ?? null,
  totalIa: propuesta?.total ?? null,
  totalAnterior: intentoAnteriorValidado?.totalFinal ?? null,
  certificadoSolicitado,
});
// GET /reviews?status=pending ordena: revision_prioritaria → persona → revision_normal. Nunca cambia el estado del intento.

// Al terminar el diagnóstico (POST /diagnostic/:id/finish):
const r = await decisiones.rutaSugerida({ unidades, transcripcion, fortalezas, focos });
// r.sugeridas / r.saltables se muestran como propuesta; la mentora (o el servidor con la mentora) confirma.
```

## Variantes

| | `mock` | `real` |
|---|---|---|
| Jev | Determinista: patrones de manipulación, frases de siguiente paso, cobertura de los datos oficiales, criterio en focos/fortalezas | `@typesafe-ai/sdk` ^0.7: `new TypeSafeClient({ apiKey })`, `client.systemOne({ model: 'jev-latest', state, questions })` con preguntas `noul` |

## Variables

| Variable | Por defecto | Para qué |
|---|---|---|
| `TYPESAFE_API_KEY` | — | Jev real; sin ella, mock |
| `DECISIONES_MODO` | `real` si hay llave, si no `mock` | Forzar `mock` o `real` |

**Pendiente**: probar con una llave real (las probabilidades de Jev pueden pedir ajustar los textos de las preguntas).

## Pruebas

`corepack pnpm --filter @servigov/decisiones test` — sin red: `read`, `settle`, el caso abierto → persona, los dos tracks con el mock y la regla dura sobre todas las combinaciones.
