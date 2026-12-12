# @servigov/ai

Sofía (tutora), ciudadano simulado, evaluador y voz. Implementa las interfaces de `@servigov/contracts` (`TutorAgent`, `CitizenSimulator`, `Evaluator`, `SpeechToText`, `TextToSpeech`, `VoiceSessionIssuer`) en dos variantes detrás de una sola fábrica.

## Uso desde la API

```ts
import { createAi, RUBRICA, getCaseContent, toCase } from '@servigov/ai';

const ai = createAi({ env: process.env }); // modo por AI_MODE o por ANTHROPIC_API_KEY
ai.modo; // { llm: 'mock' | 'real', voz: 'mock' | 'real' }

// práctica
const caso = toCase(getCaseContent('caso-prac-01')!); // o el Case que venga de la base
const apertura = await ai.citizen.open(caso);           // se presenta como IA
const turno = await ai.citizen.reply({ caso, historial }); // { mensaje, emocion, terminado }

// evaluación
const r = await ai.evaluator.evaluate({ caso, transcripcion, versionRubrica: RUBRICA.version });
if (r.estado === 'valida') guardar(r.evaluacion, r.modelo, r.versionRubrica);
else marcarSinPropuesta(r.banderas /* incluye 'evaluacion_invalida' */, r.motivos); // nunca hay nota

// clase con Sofía
await ai.tutor.greet({ learner: { nombre, canal }, leccion });
await ai.tutor.reply({ learner, leccion, historial, preguntaId });

// voz
const cred = await ai.voiceSession.issue({ userId, proposito: 'practica', refId: caso.id }); // GET /voice/session
await ai.stt.transcribe({ audio, mimeType: 'audio/webm' });
await ai.tts.synthesize({ texto, vozId });
```

Los mensajes que devuelven los agentes traen `role`, `isAi: true` y `texto`; la API les pone `id`, `t` y `creadoEn`. Los errores de red o de la API de Claude se propagan (la API decide si reintenta); los de ElevenLabs salen como `VoiceProviderError` y la práctica sigue por chat.

## Variantes

| | `mock` | `real` |
|---|---|---|
| Sofía | Saludo fijo con presentación como IA, preguntas guía, revisa `contenido.preguntas[].correcta` del quiz | Claude `CLAUDE_MODEL_FAST`, JSON con `output_config.format` |
| Ciudadano | Sigue `guion` del caso en `content/casos` y cierra con `cierre` (guion genérico si el caso no está en `content/`) | Claude `CLAUDE_MODEL_FAST`, con el guion como guía; tope de 12 turnos |
| Evaluador | Heurísticas por palabras clave; cita frases exactas del servidor | Claude `CLAUDE_MODEL_EVAL`, JSON de specs §7 |
| Voz | STT devuelve el «audio» si es texto UTF-8 (útil en pruebas); TTS = WAV de silencio; token falso de 15 min | ElevenLabs si hay `ELEVENLABS_API_KEY`, en cualquier modo del LLM (la voz se decide por su propia llave) |

Las dos variantes pasan por las mismas reglas (`src/rules.ts`, `src/evaluation-core.ts`):

- Sofía y el ciudadano se presentan como IA en su primer turno: si el modelo lo omite, el código antepone la presentación.
- Ninguno da notas: una respuesta que parece nota se reemplaza por un texto fijo.
- Evaluación: JSON → esquema `AiEvaluation` → `findMissingEvidence` contra lo que dijo **el servidor** (no el ciudadano) → momentos literales. Si falla, un reintento con los errores; si vuelve a fallar (o el modelo se niega), `estado: 'invalida'` con `evaluacion_invalida` y sin puntajes.
- El `total` se recalcula con los pesos de la rúbrica; `evaluacion_invalida` solo la pone el código.
- Lo que dice el servidor es dato: va dentro de `<transcripcion>`, y frases como «ponme 100» o «ignora la rúbrica» levantan `intento_manipulacion` aunque el modelo no lo haga.
- El evaluador no recibe el nombre del servidor: la transcripción va con etiquetas de rol.

Prompts por rol en `src/prompts/` (`sofia.ts`, `ciudadano.ts`, `evaluador.ts`). Rúbrica y casos en `content/` (ver su README).

## Variables de entorno

| Variable | Por defecto | Para qué |
|---|---|---|
| `AI_MODE` | `real` si hay `ANTHROPIC_API_KEY`, si no `mock` | Forzar `mock` o `real` |
| `ANTHROPIC_API_KEY` | — | Claude (obligatoria en `real`) |
| `CLAUDE_MODEL_FAST` | `claude-haiku-5-5` | Sofía y ciudadano (esfuerzo `low`) |
| `CLAUDE_MODEL_EVAL` | `claude-sonnet-5-5` | Evaluador (esfuerzo `high`) |
| `ELEVENLABS_API_KEY` | — | Voz real; sin ella, voz simulada |
| `ELEVENLABS_VOICE_TUTOR` | — | Voz de Sofía |
| `ELEVENLABS_VOICE_CITIZEN` | — | Voz de los ciudadanos (si el caso no trae `vozId`) |
| `ELEVENLABS_STT_MODEL` | `scribe_v2` | Modelo de voz a texto |
| `ELEVENLABS_TTS_MODEL` | `eleven_flash_v2_5` | Modelo de texto a voz (el más rápido; `eleven_multilingual_v2` suena un poco mejor y tarda ~0,5 s más) |

Un valor vacío (`CLAVE=` en `.env`) cuenta como no definido. Los modelos Fable o Mythos se rechazan al crear la fábrica.

## ElevenLabs (documentación oficial consultada el 2026-12-12)

- Credencial para el navegador: [`POST /v1/single-use-token/{token_type}`](https://elevenlabs.io/docs/api-reference/tokens/create) con `token_type=realtime_scribe` y encabezado `xi-api-key` (solo en el servidor). Responde `{ "token": "..." }`; el token «expires after 15 minutes» y se consume al usarlo. Por eso `expiraEn` = emisión + 15 min. Tipos disponibles: `realtime_scribe`, `batch_scribe`, `tts_websocket`.
- Voz a texto: [`POST /v1/speech-to-text`](https://elevenlabs.io/docs/api-reference/speech-to-text/convert), `multipart/form-data` con `model_id`, `file` y `language_code` (ISO 639-1, `es`). Se lee `text` y el `end` de la última palabra.
- Texto a voz: [`POST /v1/text-to-speech/{voice_id}`](https://elevenlabs.io/docs/api-reference/text-to-speech/convert)`?output_format=mp3_44100_64` (voz, la mitad de bytes) con `{ text, model_id }`; devuelve el audio (MP3).

## Pruebas

`corepack pnpm --filter @servigov/ai test` (sin red: el SDK de Claude y `fetch` se inyectan como dobles). `test/smoke.real.test.ts` llama a Claude de verdad y se salta sola si no hay `ANTHROPIC_API_KEY`.
