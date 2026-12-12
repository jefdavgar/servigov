# @servigov/fuentes

Trámites SUIT y entidades SIGEP II de Bogotá, vía Croma, normalizados con zod. Una sola interfaz `Fuentes` con dos variantes:

| | `real` | `guardada` |
|---|---|---|
| De dónde | API REST de Croma (`CROMA_API_KEY`) | `content/fuentes/*.json` |
| Red | Sí | No |
| `as_of` | El de Croma | `null` (fichas de ejemplo) |

## Uso desde la API

```ts
import { createFuentes, generarCasoDesdeFicha, aprobarBorrador, casoParaContenido } from '@servigov/fuentes';

const fuentes = createFuentes({ env: process.env }); // FUENTES_MODO o, si falta, real con CROMA_API_KEY
const { resultados, as_of } = await fuentes.buscarTramites({ texto: 'predial', municipio: '11001' });
const ficha = await fuentes.fichaTramite(resultados[0]!.id); // requisitos, costos, canales, enlace gov.co
const { resultados: entidades } = await fuentes.buscarEntidades({ texto: 'movilidad', departamento: 'BOGOTÁ. D.C.' });

// Ficha → borrador de caso de práctica (estado «borrador»: la IA propone, una persona valida)
const borrador = generarCasoDesdeFicha(ficha!, { unitId: 'unidad-informacion', canal: 'presencial' });
const aprobado = aprobarBorrador(borrador, { id: persona.id, rol: persona.rol }); // solo rol «contenido»
const json = casoParaContenido(aprobado); // forma de content/casos; lanza si no está aprobado
```

Forma normalizada (`src/esquemas.ts`): `TramiteResumen` (búsqueda) y `FichaTramite` (resumen + `requisitos`, `costos`, `canales`, `contenido`); `Entidad` solo con datos institucionales (sin representante legal, correos ni teléfonos). Todas llevan `as_of` y `ejemplo`.

### Borrador de caso

`generarCasoDesdeFicha(ficha, opciones?)` es determinista y devuelve `{ estado: 'borrador', aprobadoPor: null, propuestoPor, fuente, advertencias, caso }`:

- `caso` tiene la forma de `content/casos` (`CaseContent` de `@servigov/ai`; lo comprueban las pruebas).
- `caso.datosCorrectos` sale solo de la ficha (propósito, requisitos, costos, canales, tiempo) y su último elemento cita la fuente: trámite, entidad, enlace gov.co y `as_of`.
- `advertencias`: `ficha_de_ejemplo`, `ficha_sin_requisitos`, `ficha_sin_canales`.
- `redactarConIa(ficha, redactor)` es el gancho para que Claude reescriba **solo** lo narrativo (título, persona, situación, guion, cierre). Los datos correctos, la fuente y el estado no cambian; si la redacción no valida, queda la determinista. `RedactorDeCasos` lo implementa la API con `@servigov/ai` (este paquete no depende de él).
- `aprobarBorrador` exige una persona con rol `contenido`; `casoParaContenido` se niega a exportar un borrador.

## Variables

| Variable | Por defecto | Para qué |
|---|---|---|
| `FUENTES_MODO` | `real` si hay `CROMA_API_KEY`, si no `guardada` | Forzar `real` o `guardada` |
| `CROMA_API_KEY` | — | Llave de organización de Croma (`croma_live_…` / `croma_test_…`) |

`FUENTES_MODO=real` sin llave falla al crear la fábrica. Vacío (`CLAVE=`) cuenta como no definido.

## Croma (documentación oficial consultada el 2026-12-12)

- Autenticación: [docs.usecroma.com/authentication](https://docs.usecroma.com/authentication) — `Authorization: Bearer <llave>`; llaves de organización creadas en [platform.usecroma.com](https://platform.usecroma.com).
- Base y forma: [OpenAPI oficial](https://usecroma.com/openapi.json) (el mismo que `https://api.croma.run/openapi`) — servidor `https://api.croma.run`, toda operación es `POST` con cuerpo JSON; respuesta `{ data: … }`, error `{ error: { type, code, message } }` ([errores](https://docs.usecroma.com/errors)).
- SUIT: [guía](https://docs.usecroma.com/guides/colombia/suit) — `POST /co/suit/procedures-search/v1` (`query`, `order`, `entity_code`, `department_code`, `municipality_code`, `page`, `per_page` ≤ 50) y `POST /co/suit/procedure/v1` (`procedure_id`, `offset`, `limit`). La ficha trae `content.text` en markdown, por partes (`has_more`, `next_offset`).
- SIGEP II: [guía](https://docs.usecroma.com/guides/colombia/sigep) — `POST /co/sigep/entities-search/v1` (`query`, `department`, `municipality`, `order`, `page`, `per_page` ≤ 100).
- Créditos: [docs.usecroma.com/credits](https://docs.usecroma.com/credits) — búsquedas SUIT/SIGEP y ficha SUIT = 1 crédito («dataset»); `X-RateLimit-Remaining` = créditos que quedan; `402 plan_limit_reached` cuando se acaban. El adaptador guarda el saldo en `creditosRestantes` y lo informa en `onSaldo`.

**Estado: rutas y cuerpos tomados del OpenAPI y las guías oficiales, pero aún no probados con una llave** (no hay créditos). Pendiente al tener la cuenta:

1. Una búsqueda y una ficha reales para confirmar la forma (`test/croma.test.ts` usa respuestas armadas con el esquema del OpenAPI).
2. `extraerSecciones` es **heurístico**: Croma documenta qué trae el markdown de la ficha (pasos, documentos, canales, costos…) pero no los títulos exactos. Ajustar los patrones con fichas reales; el texto completo queda en `ficha.contenido`.

## Fichas guardadas (`content/fuentes/`)

Hoy no hay créditos de Croma, así que hay **5 fichas de ejemplo** con forma SUIT de trámites distritales comunes en atención a la ciudadanía (impuesto predial, certificado de estratificación, licencia de construcción, paz y salvo de valorización y acuerdo de pago de multas de tránsito) y una lista de entidades de ejemplo. Todas llevan `ejemplo: true` y `as_of: null`, texto genérico, **sin montos ni normas exactas** (el esquema lo rechaza) y enlace a la portada de gov.co. **Se reemplazan con datos de Croma cuando llegue la cuenta del evento**: buscar cada trámite con la variante real y guardar la ficha normalizada con `ejemplo: false`.

## Pruebas

`corepack pnpm --filter @servigov/fuentes test` — sin red: `fetch` simulado para Croma.
