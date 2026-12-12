# QA contra el prototipo

Prototipo: https://claude.ai/artifact/73brURZDtRgEoinSvfS511 (abrir un tablero con `#artboard-<archivo sin .dc.html>`).
Cada pantalla se revisa en **390 px** y **1440 px**. Captura en `qa/capturas/<id>-390.png` y `<id>-1440.png`. Diferencias aceptadas en `qa/cambios.md`.

Criterios por pantalla: mismo contenido y jerarquía · un paso principal y un solo botón primario · tokens, sin valores sueltos · sin scroll horizontal en 390 · controles ≥ 44 px · teclado y lector de pantalla · voz con alternativa por chat · Sofía y ciudadanos se presentan como IA · ninguna nota de la IA sin «validada por tu mentora».

| Paso | Id | Tablero | Pantalla | 390 | 1440 |
|---|---|---|---|---|---|
| 1 | DS | DS-Tokens | Tokens: color, tipo y forma | [ ] | [ ] |
| 1 | DS | DS-Componentes | Átomos, moléculas y organismos | [ ] | [ ] |
| 4 | Landing | Main | ✅ | ✅ | ⚠️ |
| 4 | M01 | Movil-Entrada | Llega al teléfono | ✅ | — |
| 4 | M02 / D01 | Movil-Login · Web-Login | ✅ | ✅ | ⚠️ |
| 4 | M03 / D02 | Movil-Registro · Web-Registro | Activar invitación | ✅ | ✅ |
| 4 | M04 | Movil-Codigo | Código de 6 dígitos | ✅ | ✅ |
| 4 | M05 | Movil-Recuperar | ¿No puedes entrar? | ✅ | ✅ |
| 4 | M06 | Movil-Bienvenida | Bienvenida con Sofía | ✅ | ✅ |
| 4 | D12 | Panel-Usuarios | Servidores y accesos (alta) | ✅ | ✅ |
| 5 | M10 / D03 | Movil-Ruta · App-Ruta | ✅ | ✅ | ⚠️ |
| 5 | M15 | Movil-Practicar | Practicar: elige cómo | ✅ | ✅ |
| 5 | M16 / D06 | Movil-Practica · App-Conversacion | ✅ | ✅ | ✅ |
| 5 | D05 | App-Caso | Contexto del caso | ✅ | ✅ |
| 5 | M19 | Movil-Voz-Evaluacion | Evaluación propuesta por la IA | ✅ | ✅ |
| 6 | D15 | Panel-Revision | Revisión humana de la mentora | ✅ | ✅ |
| 6 | M20 / D07 | Movil-Devolucion · App-Devolucion | Devolución | ✅ | ✅ |
| 6 | M21 | Movil-Acompanamiento | ✅ | ✅ | ⚠️ |
| 7 | M07 | Movil-Diagnostico | ✅ | ✅ | ✅ |
| 7 | M08 | Movil-Diagnostico-Vivo | ✅ | ✅ | ✅ |
| 7 | M09 | Movil-Diagnostico-Resultado | ✅ | ✅ | ✅ |
| 7 | M17 | Movil-Voz-Caso | ✅ | ✅ | ✅ |
| 7 | M18 | Movil-Voz-Vivo | ✅ | ✅ | ✅ |
| 8 | M11 | Movil-Video | ✅ | ✅ | ✅ |
| 8 | M12 / D04 | Movil-Clase · App-Clase | ✅ | ✅ | ✅ |
| 8 | M13 | Movil-Llamada | ✅ | ✅ | ✅ |
| 8 | M14 | Movil-Quiz | ✅ | ✅ | ✅ |
| 8 | M22 / D08 | Movil-Certificado · App-Certificado | ✅ | ✅ | ✅ |
| 8 | D09 | App-HojaVida | ✅ | ✅ | ✅ |
| 8 | M23 / D10 | Movil-Avance · App-Avance | ✅ | ✅ | ✅ |
| 9 | D14 | Panel-Rutas | Diseñar una ruta (P1) | ✅ | ✅ |
| 9 | D11 | Panel-Tablero | Tablero del líder (P1) | ✅ | ✅ |
| 9 | D13 | Panel-Casos | Lecciones y casos | ✅ | ✅ |
| — | M24 | Movil-Estados | Sin conexión, vacíos y errores | ✅ | ✅ |

Notas del prototipo: M06-M09 aún no tienen versión de escritorio; las cifras del tablero D11 son de ejemplo; lecciones y casos son ejemplos de interfaz (el contenido lo define el equipo).


## Notas de la pasada QA (pasos 4-6, 12-dic)
Revisado en 390 y 1440 con el cliente simulado; consola sin errores ni avisos en todas las pantallas; sin scroll horizontal (tras el arreglo de D06); un solo botón primario por pantalla; sin colores sueltos en `apps/web/src`; foco visible y recorrido con teclado completo; casillas y radios con etiqueta de ≥ 44 px; Sofía y la ciudadana llevan marca IA; la propuesta de la IA se rotula «Propuesta» / «Aún no es tu nota» hasta M21.
- Landing / M02-D01: Sofía es la letra «S» en vez de la ilustración; en D01 faltan las pastillas (racha, práctica, certificados) y el panel derecho es blanco, no el fondo claro del tablero.
- M10 / D03: la barra inferior (390) trae «Certificado» y no el botón central de Sofía / «Logros»; el menú lateral (1440) no tiene «Clase en vivo». Racha y XP ya están en `cambios.md`.
- M16: en 390 se ven dos cabeceras (la del portal y la del chat) y el chat no ocupa toda la pantalla como en el tablero.
- M21: falta «Preguntarle algo a Sofía» (llega con la clase, paso 8). En M20 el h2 repite el h1 «Tu devolución».
- Arreglados: cabecera del chat y chip «Ejemplo de interfaz» en 1440 (scroll horizontal de 30 px); enlace «Saltar al contenido» a 44 px.

## Pendientes de QA
| Prioridad | Pantalla | Pendiente |
|---|---|---|
| ~~Media~~ ✅ | M16 | Chat inmersivo en 390: ocultar la barra del portal y llenar el alto de la pantalla, como el tablero. |
| ~~Media~~ ✅ | M10 | Acceso a Sofía en la barra inferior (390) y «Clase en vivo» en el menú lateral (1440), como el prototipo. |
| ~~Media~~ ✅ | Landing, D01 | Ilustración de Sofía (hoy la letra «S») y pastillas del panel izquierdo de D01. |
| ~~Baja~~ ✅ | M21 | Botón secundario «Preguntarle algo a Sofía» cuando exista la clase con Sofía (paso 8). |
| ~~Baja~~ ✅ | M20 / D07 | Cambiar el h2 «Tu devolución» (repite el h1) por «Por criterio». |
| ~~Baja~~ ✅ | D01 | Fondo claro del panel derecho en 1440 en vez de blanco. |
| ~~Baja~~ ✅ | Dev | La barra de demo (matraz) flota sobre el botón de enviar en 390; solo se ve con el cliente simulado. (Subida en chat y llamadas.) |

## Notas de la pasada QA (pasos 7-8, 12-dic)
Revisado en 390 y 1440 con el cliente simulado y, en modo http contra la API local (PGlite de prueba, IA y voz simuladas), el diagnóstico, la clase con Sofía, el quiz, el certificado (409) y la verificación. Sin scroll horizontal en 390; un solo botón primario por pantalla; solo tokens; Sofía y los ciudadanos con marca IA; el diagnóstico no muestra números y su ruta queda «sugerida · tu mentora la confirmará»; el quiz no afecta el certificado.
- Voz: `VozCliente` simulado en mock y real (credencial de `/voice/session` + getUserMedia/MediaRecorder); la voz a texto de ElevenLabs queda como TODO en `apps/web/src/voz/real.ts`. Sin micrófono o sin permiso, M08, M13 y M18 pasan a escribir con el motivo; siempre está «Responder escribiendo».
- Resueltos los pendientes de QA de los pasos 4-6 (tabla de arriba).

## Notas de la pasada QA (paso 9, 12-dic)
Revisado en 390 y 1440 con el cliente simulado: sin scroll horizontal en 390, controles de ≥ 44 px, un solo botón primario por pantalla, solo tokens, consola sin errores. En modo http contra la API local (PGlite de prueba): D11 con datos de la semilla, D13 (Carlos crea el borrador del predial con fuente citada y sin «Aprobar»; Diana lo aprueba).
- D14 en http muestra «El diseñador de rutas aún no está disponible»: la API no tiene `GET/PUT /admin/routes/:id`.
- D13 en http con el rol contenido: la unidad sale «Unidad sin nombre» porque contenido no tiene de dónde leer el catálogo de unidades (falta `AdminCasesResponse.unidades`). La consola muestra 403/404 de red de esos respaldos.
- Arreglados: foco al título del caso al elegirlo o crearlo (en 390 el detalle queda debajo); fila de unidad en D14 a 390 (el título quedaba en una columna angosta); D14 muestra el error «sin permiso» si el tablero responde 403, en vez de buscar la ruta por otro camino.

## Correcciones de la pasada 7-8 (12-dic)
Detalle y commit de cada hallazgo en `qa/pasada-7-8.md`. Revisado otra vez en 390 y 1440 con el cliente simulado (D14 y D13 también en modo http contra una API local con PGlite temporal): sin scroll horizontal, un solo botón primario y consola sin errores nuevos.
- M24: 404 por zona con una salida, `/verificar` sin código con formulario, banda «Sin conexión», `EmptyState`/`ErrorState` en `@servigov/ui`; los 404 de la API ofrecen volver, no reintentar.
- M11, M17 y M19 inmersivos en teléfono (sin cabecera ni barra del portal, flecha atrás, CTA fijo abajo en M11 y M17).
- ⚠️ = queda un detalle de prioridad baja anotado en la pasada.


## Pendientes bajos de la pasada 7-8 y voz real (12-dic, quinta tanda)
H-06 a H-12 corregidos (commit de cada uno en `qa/pasada-7-8.md`). Revisado en 390 y 1440 con el cliente simulado: M13/D04, M14, M11, M22/D08, D09, M23/D10, chat de reserva de M17 y M08; sin scroll horizontal en 390, M12 y M14 sin scroll a 1440×900 al terminar, consola sin errores ni avisos.
- Voz real: `apps/web/src/voz/real.ts` ya transcribe en vivo con ElevenLabs Scribe Realtime (WebSocket, credencial de un solo uso por turno); probado sin red con un WebSocket simulado (`apps/web/test/voz.test.tsx`). No se probó con una llave real de ElevenLabs. La nota de arriba sobre el TODO de voz queda superada.
