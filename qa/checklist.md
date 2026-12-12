# QA contra el prototipo

Prototipo: https://claude.ai/artifact/73brURZDtRgEoinSvfS511 (abrir un tablero con `#artboard-<archivo sin .dc.html>`).
Cada pantalla se revisa en **390 px** y **1440 px**. Captura en `qa/capturas/<id>-390.png` y `<id>-1440.png`. Diferencias aceptadas en `qa/cambios.md`.

Criterios por pantalla: mismo contenido y jerarquía · un paso principal y un solo botón primario · tokens, sin valores sueltos · sin scroll horizontal en 390 · controles ≥ 44 px · teclado y lector de pantalla · voz con alternativa por chat · Sofía y ciudadanos se presentan como IA · ninguna nota de la IA sin «validada por tu mentora».

| Paso | Id | Tablero | Pantalla | 390 | 1440 |
|---|---|---|---|---|---|
| 1 | DS | DS-Tokens | Tokens: color, tipo y forma | [ ] | [ ] |
| 1 | DS | DS-Componentes | Átomos, moléculas y organismos | [ ] | [ ] |
| 4 | Landing | Main | Portada · aprende fácil, atiende mejor | [x] | [x] |
| 4 | M01 | Movil-Entrada | Llega al teléfono | [x] | — |
| 4 | M02 / D01 | Movil-Login · Web-Login | Entrar con el correo, sin contraseña | [x] | [x] |
| 4 | M03 / D02 | Movil-Registro · Web-Registro | Activar invitación | [x] | [x] |
| 4 | M04 | Movil-Codigo | Código de 6 dígitos | [x] | [x] |
| 4 | M05 | Movil-Recuperar | ¿No puedes entrar? | [x] | [x] |
| 4 | M06 | Movil-Bienvenida | Bienvenida con Sofía | [x] | [x] |
| 4 | D12 | Panel-Usuarios | Servidores y accesos (alta) | [x] | [x] |
| 5 | M10 / D03 | Movil-Ruta · App-Ruta | Mi ruta: un paso principal | [x] | [x] |
| 5 | M15 | Movil-Practicar | Practicar: elige cómo | [x] | [x] |
| 5 | M16 / D06 | Movil-Practica · App-Conversacion | Práctica por chat con ciudadano simulado | [x] | [x] |
| 5 | D05 | App-Caso | Contexto del caso | [x] | [x] |
| 5 | M19 | Movil-Voz-Evaluacion | Evaluación propuesta por la IA | [x] | [x] |
| 6 | D15 | Panel-Revision | Revisión humana de la mentora | [x] | [x] |
| 6 | M20 / D07 | Movil-Devolucion · App-Devolucion | Devolución | [x] | [x] |
| 6 | M21 | Movil-Acompanamiento | Validación y plan de tu mentora | [x] | [x] |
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
