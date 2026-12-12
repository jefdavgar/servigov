# QA contra el prototipo

Prototipo: https://claude.ai/artifact/73brURZDtRgEoinSvfS511 (abrir un tablero con `#artboard-<archivo sin .dc.html>`).
Cada pantalla se revisa en **390 px** y **1440 px**. Captura en `qa/capturas/<id>-390.png` y `<id>-1440.png`. Diferencias aceptadas en `qa/cambios.md`.

Criterios por pantalla: mismo contenido y jerarquía · un paso principal y un solo botón primario · tokens, sin valores sueltos · sin scroll horizontal en 390 · controles ≥ 44 px · teclado y lector de pantalla · voz con alternativa por chat · Sofía y ciudadanos se presentan como IA · ninguna nota de la IA sin «validada por tu mentora».

| Paso | Id | Tablero | Pantalla | 390 | 1440 |
|---|---|---|---|---|---|
| 1 | DS | DS-Tokens | Tokens: color, tipo y forma | [ ] | [ ] |
| 1 | DS | DS-Componentes | Átomos, moléculas y organismos | [ ] | [ ] |
| 4 | Landing | Main | Portada · aprende fácil, atiende mejor | ⚠️ | ⚠️ |
| 4 | M01 | Movil-Entrada | Llega al teléfono | ✅ | — |
| 4 | M02 / D01 | Movil-Login · Web-Login | Entrar con el correo, sin contraseña | ✅ | ⚠️ |
| 4 | M03 / D02 | Movil-Registro · Web-Registro | Activar invitación | ✅ | ✅ |
| 4 | M04 | Movil-Codigo | Código de 6 dígitos | ✅ | ✅ |
| 4 | M05 | Movil-Recuperar | ¿No puedes entrar? | ✅ | ✅ |
| 4 | M06 | Movil-Bienvenida | Bienvenida con Sofía | ✅ | ✅ |
| 4 | D12 | Panel-Usuarios | Servidores y accesos (alta) | ✅ | ✅ |
| 5 | M10 / D03 | Movil-Ruta · App-Ruta | Mi ruta: un paso principal | ⚠️ | ⚠️ |
| 5 | M15 | Movil-Practicar | Practicar: elige cómo | ✅ | ✅ |
| 5 | M16 / D06 | Movil-Practica · App-Conversacion | Práctica por chat con ciudadano simulado | ⚠️ | ✅ |
| 5 | D05 | App-Caso | Contexto del caso | ✅ | ✅ |
| 5 | M19 | Movil-Voz-Evaluacion | Evaluación propuesta por la IA | ✅ | ✅ |
| 6 | D15 | Panel-Revision | Revisión humana de la mentora | ✅ | ✅ |
| 6 | M20 / D07 | Movil-Devolucion · App-Devolucion | Devolución | ✅ | ✅ |
| 6 | M21 | Movil-Acompanamiento | Validación y plan de tu mentora | ⚠️ | ⚠️ |
| 7 | M07 | Movil-Diagnostico | Invitación al diagnóstico | [ ] | [ ] |
| 7 | M08 | Movil-Diagnostico-Vivo | Diagnóstico por voz, 3 casos | [ ] | [ ] |
| 7 | M09 | Movil-Diagnostico-Resultado | Tu ruta personalizada | [ ] | [ ] |
| 7 | M17 | Movil-Voz-Caso | Caso antes de la llamada | [ ] | [ ] |
| 7 | M18 | Movil-Voz-Vivo | Conversación en vivo por voz | [ ] | [ ] |
| 8 | M11 | Movil-Video | Lección en video con pausa | [ ] | [ ] |
| 8 | M12 / D04 | Movil-Clase · App-Clase | Clase con Sofía (chat) | [ ] | [ ] |
| 8 | M13 | Movil-Llamada | Clase en vivo por voz | [ ] | [ ] |
| 8 | M14 | Movil-Quiz | Preguntas evaluadas en el chat | [ ] | [ ] |
| 8 | M22 / D08 | Movil-Certificado · App-Certificado | Certificado | [ ] | [ ] |
| 8 | D09 | App-HojaVida | Agregar a la hoja de vida (P1) | [ ] | [ ] |
| 8 | M23 / D10 | Movil-Avance · App-Avance | Mi avance | [ ] | [ ] |
| 9 | D14 | Panel-Rutas | Diseñar una ruta (P1) | [ ] | [ ] |
| 9 | D11 | Panel-Tablero | Tablero del líder (P1) | [ ] | [ ] |
| 9 | D13 | Panel-Casos | Lecciones y casos | [ ] | [ ] |
| — | M24 | Movil-Estados | Sin conexión, vacíos y errores | [ ] | [ ] |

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
| Media | M16 | Chat inmersivo en 390: ocultar la barra del portal y llenar el alto de la pantalla, como el tablero. |
| Media | M10 | Acceso a Sofía en la barra inferior (390) y «Clase en vivo» en el menú lateral (1440), como el prototipo. |
| Media | Landing, D01 | Ilustración de Sofía (hoy la letra «S») y pastillas del panel izquierdo de D01. |
| Baja | M21 | Botón secundario «Preguntarle algo a Sofía» cuando exista la clase con Sofía (paso 8). |
| Baja | M20 / D07 | Cambiar el h2 «Tu devolución» (repite el h1) por «Por criterio». |
| Baja | D01 | Fondo claro del panel derecho en 1440 en vez de blanco. |
| Baja | Dev | La barra de demo (matraz) flota sobre el botón de enviar en 390; solo se ve con el cliente simulado. |
