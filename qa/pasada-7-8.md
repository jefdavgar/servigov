# Pasada QA independiente · pasos 7 y 8 + M24 (12-dic)

Método: cliente simulado (mock) en 390x844 y 1440x900 con Chrome automatizado (capturas en `qa/capturas/<id>-390.png` y `<id>-1440.png`, ignoradas por git; además hay estados intermedios `M08-micneg`, `M11-pausa`, `M12-fin`, `M14-fin`, `M22-409`, `VER-malo`, `M24-offline`…). Contra cada tablero del prototipo. Micrófono negado: la voz simulada del mock no falla, así que se probó contra la API local (modo http, IA simulada) con `getUserMedia` rechazado (`NotAllowedError`).

Resultado transversal (✅ en todas): sin scroll horizontal en 390 ni 1440; todos los controles interactivos visibles miden 44 px o más; todo con nombre accesible; foco visible y recorrido con Tab completo en las 11 pantallas; un solo botón de relleno por pantalla (el «Seguir» del 1440 de M13 es secundario); sin colores sueltos (solo `var(--…)`); consola limpia en mock; Sofía y los ciudadanos con marca IA; ninguna nota de la IA definitiva (M19 «Propuesta» / «Aún no es tu nota», M23 solo cuenta lo validado, certificado solo con validación); micrófono negado cae a chat con aviso en M08, M18 y M13.

Los tableros de M07-M09, M11, M13, M14, M17-M19, M22 y M23 son de teléfono: la columna 1440 solo juzga que la versión responsive se vea bien. Tableros de escritorio: D04, D08, D09, D10.

| Id | 390 | 1440 | Nota |
|---|---|---|---|
| M07 Diagnóstico | ✅ | ✅ | Igual al tablero. |
| M08 Diagnóstico en vivo | ✅ | ✅ | Falta «Siguiente caso» (avanza solo); mic negado → chat OK. |
| M09 Resultado | ⚠️ | ⚠️ | Texto contradictorio con 4 criterios «Lo dominas» (H-05). |
| M17 Voz · caso | ⚠️ | ✅ | Barra del portal, héroe pesado y CTA bajo el pliegue (H-02). |
| M18 Voz en vivo | ✅ | ✅ | Pista y colgar presentes; mic negado → chat OK. |
| M19 Evaluación (Movil-Voz-Evaluacion) | ⚠️ | ✅ | «Propuesta de la IA» se repite 5 veces; barra del portal (H-04). |
| M11 Video | ⚠️ | ✅ | Barra del portal; «x de 15»; «Seguir» se habilita sin ver el video (H-03). |
| M12 / D04 Clase | ✅ (M12) | ⚠️ (D04) | M12 correcto; D04 sin pastilla «En vivo», sin «Tú» ni colgar (H-06). |
| M13 Llamada | ⚠️ | ⚠️ | Sin colgar ni pista; dos `<main>` (H-06, H-09). |
| M14 Quiz | ⚠️ | ✅ | Sin barras de progreso; título duplicado (H-08). |
| M22 / D08 Certificado | ✅ (M22) | ⚠️ (D08) | D08 sin bloque «¡Felicitaciones!» ni medalla; «Seguir mi ruta» es enlace (H-07). |
| D09 Hoja de vida | ✅ | ⚠️ | CTA azul (tablero verde); falta chip «Según la entidad» (H-10). |
| M23 / D10 Avance | ⚠️ | ⚠️ | Semana empieza en D; etiquetas «Escucha activa · Empatía»; layout distinto (H-11). |
| /verificar/:codigo | ✅ | ✅ | Solo nombre, ruta, entidad, fecha y código. Válido e inválido OK. |
| M24 Estados | ❌ | ❌ | No existe: el 404 muestra el marcador de desarrollo (H-01). |

Conteo: 390 → 7 ✅, 7 ⚠️, 1 ❌. 1440 → 8 ✅, 6 ⚠️, 1 ❌.

## Hallazgos

### Prioridad alta

**H-01 · M24 Estados no está construido y el 404 muestra un marcador de desarrollo.**
- Se ve: cualquier ruta desconocida (`/app/no-existe`, `/verificar` sin código, `/xyz`) pinta «TABLERO M24 · No encontramos esta página · Pendiente *» (componente `Placeholder`). No hay banda «Sin conexión», ni estado vacío con ilustración, ni pantalla de micrófono. Sin red (probado en modo http) sale solo una tarjeta «No pudimos conectar. Revisa tu conexión. [Intentar de nuevo]». Los «no encontrado» de lección, práctica y devolución también ofrecen «Intentar de nuevo», que no tiene sentido ante un 404.
- Tablero: banda ámbar «Sin conexión…» arriba, burbuja pendiente «Enviando cuando haya señal…», vacío «Aún no tienes certificados» con medalla y un botón «Seguir mi ruta», y «No pudimos usar tu micrófono» con «Seguir por chat».
- Arreglo: (1) página `NotFound` real (titular, una frase, un solo botón primario «Ir a mi ruta» o «Ir al inicio») y que `Placeholder` solo se monte con `import.meta.env.DEV`; (2) `OfflineBanner` con `navigator.onLine` y eventos `online`/`offline`, sin prometer «se envía sola» si no hay cola; (3) `EmptyState` reutilizable (icono, título, frase, botón) y usarlo en M22 (409), M23 y la bandeja; (4) `LoadState` con `error.status === 404` mostrando un enlace «Volver a mi ruta» en vez de reintentar.

### Prioridad media

**H-02 · M17 (390): jerarquía y cromo distintos al tablero.**
- Se ve: cabecera «Servigov» y barra inferior del portal; el título del caso («Certificado de residencia») es un héroe azul enorme con tres filas; el botón «Contestar la llamada» queda en y=1030 de una página de 1213 px, fuera del primer pantallazo (844). Nombre «Jaime, ciudadana simulada» (género contradictorio).
- Tablero: pantalla inmersiva con flecha atrás y título «Práctica en vivo por voz», tarjeta clara y compacta con tres líneas (Quién te habla, Cómo llega, Tu meta), lista «Te evaluamos en» y el botón fijo abajo con «¿No puedes hablar ahora? Practica por chat».
- Arreglo: `useImmersive()` en `VoiceCaseContext` (como ya se hizo en M16); tarjeta del caso con `sg-card` claro y título `sg-t-m`; pie fijo (`position: sticky; bottom: 0`) con el CTA y el enlace a chat; corregir el nombre del caso de demo (Jaime → nombre femenino o «ciudadano»).

**H-03 · M11 (390): cromo del portal y contador.**
- Se ve: cabecera «Servigov» + barra inferior encima de la barra propia (flecha, «Lección 1 de 15», «Subtítulos»); el contador cuenta los 15 pasos de la ruta. Además, tras contestar la única pausa el botón «Seguir con Sofía» ya está activo con el video en 1:47 de 4:12 (`ready = finished || done`).
- Tablero: inmersivo, «Lección 2 de 5» (unidades/lecciones de la unidad), sin barra inferior.
- Arreglo: `useImmersive()` en el reproductor; contador por posición dentro de la unidad (o «Lección n de N» de la unidad); habilitar «Seguir» solo con `finished` (o si el servidor ya completó la lección antes); la salida rápida ya existe como «Ir directo a las preguntas».

**H-04 · M19 (390): ruido de «Propuesta» y cromo.**
- Se ve: «Propuesta de la IA» aparece en el subtítulo, bajo el aro («PROPUESTA»), como h2, como chip, y en la tarjeta final; más la cabecera y la barra del portal.
- Tablero: aro «86 DE 100», chip «Muy bien», una sola nota final «Propuesta de la IA. Tu mentora la revisa…», flecha atrás.
- Arreglo: dejar aro + chip «En revisión» + la frase «Aún no es tu nota…», quitar el h2 y el subtítulo duplicados; `useImmersive()` con flecha atrás a la ruta. Mantener el «84» solo con la etiqueta (la regla de no definitiva se cumple).

**H-05 · M09: texto contradictorio y afirmación de dominio.**
- Se ve: con los tres casos simulados salen los cuatro criterios «Lo dominas», el titular «De 5 unidades pasas a 4» y la frase «Ya muestras empatía, claridad, información correcta, cierre. Vamos directo a lo que te falta» (no falta nada). Solo se sugiere saltar 1 unidad. «Lo dominas» suena a veredicto; el chip «Saltar» es una insignia no interactiva que parece botón.
- Tablero: mezcla «Lo dominas» y «Por reforzar»; unidades «Validada».
- Arreglo: construir la frase desde `focos` y `fortalezas` (si no hay focos: «Ya muestras lo básico; tu mentora revisa el resto»); rotular «Lo mostraste · sugerido» y «Por reforzar»; cambiar la insignia «Saltar» por «Sugerida para saltar» y mantener el pie «Tu mentora revisa esta ruta».

### Prioridad baja

**H-06 · M13 / D04: controles de la llamada.**
- Se ve: sin botón rojo de colgar ni de pista, sin pastilla «En vivo» ni mosaico «Tú · micrófono»; la lista de pasos del panel (D04) se ve como tres campos de texto con borde y sin marca de hecho/ahora/pendiente numerada.
- Tablero: controles mic · subtítulos · pausa · «Tengo una pregunta» · colgar; pastilla roja «En vivo 01:24 / 03:00»; pasos con ✓ / 2 / 3.
- Arreglo: añadir un botón de colgar (`aria-label="Salir de la clase"`, enlaza a `/app`) en `.call__ctls`; pastilla «En vivo» con token de error; pasos como `<ol>` con estado (`aria-current="step"`).

**H-07 · D08 certificado.**
- Se ve: tarjeta blanca simple con «Atención a la ciudadanía · Nivel 1»; «Seguir mi ruta» es solo enlace.
- Tablero: bloque oscuro «¡FELICITACIONES, ANDREA! Ganaste tu primer certificado», placa con medalla, y «Seguir mi ruta» como botón de relleno.
- Arreglo: encabezado con degradado `--hero` y la medalla del sistema de iconos; «Seguir mi ruta» como `buttonClass({variant:'secondary', block:true})` (el único primario sigue siendo «Agregar a mi hoja de vida»).

**H-08 · M14 quiz.**
- Se ve: «Pregunta 1 de 3» como texto; sin las tres barras de progreso; `<title>` «Comprobar lo aprendido · Comprueba lo aprendido» (repite); las opciones son botones sin `aria-pressed` ni estado tras elegir (la respuesta de Sofía va en el registro, pero la opción elegida no se marca).
- Arreglo: tres segmentos con `aria-label`; `docTitle` solo «Comprobar lo aprendido»; marcar la opción elegida (`aria-pressed` + clase correcta/incorrecta).

**H-09 · Detalles de a11y y marcas.**
- M13 tiene dos `<main>` (`.sg-shell__content` y `.call`): usar `<section>` en la llamada.
- M11: la barra de progreso es `aria-hidden` y no hay forma de buscar por teclado salvo los capítulos; añadir `role="slider"` o un `<input type="range">` con etiqueta.
- En clase por voz con mic negado el aviso dice «la evaluación es la misma» (en la clase no hay evaluación): texto propio para `proposito: 'clase'`.
- Modo http: la primera carga sin sesión deja dos errores 401 en consola (`authMe`); tratar el 401 esperado sin que salga como error (p. ej. pedir `authMe` solo si hay indicio de sesión).

**H-10 · D09.** CTA «Agregar en 2 lugares» en azul; el tablero lo trae verde (`variant="ok"`, como D08). Falta el chip «Según la entidad» en «Hoja de vida…» y el texto de conectores seguros (ya en `cambios.md` como P1: solo el chip falta).

**H-11 · M23 / D10.**
- La gráfica «Esta semana» arranca en D (tablero L-M-M-J-V-S-D); las competencias salen como «Escucha activa · Empatía» (el criterio sobra); el botón «Volver a mi ruta» no es de ancho completo en 390 y en 1440 queda suelto a la izquierda; el layout 1440 mezcla tres tarjetas en lugar de las cuatro del tablero (racha/XP ya aceptado).
- Arreglo: ordenar L→D; mostrar solo el nombre de la unidad y el criterio como chip secundario; botón `block` en 390.

**H-12 · Menores.**
- M08: sin «Siguiente caso» (avanza solo tras cada turno; ok, pero el estado se anuncia solo con el h1 diminuto); avatar «C» frente al nombre «Gloria Benítez» que dice la burbuja en modo http.
- M17 chat de reserva (390): el encabezado del chat se parte en 4 líneas con nombre largo («Rosa Amaya · ciudadana simulada», chip IA y caso); acortar a nombre + chip y mover el caso a una línea con `text-overflow`.
- 1440x900: en M12 y M14 el último botón de acción queda ~7 px debajo del pliegue y la página hace scroll.
- `voz.css` tiene 13 valores sueltos en px (gap 6/10/28, radio 16, font-size 32) y `lesson.css` 3; pasar a `--sp-*`, `--rad-*`, `--fs-*`.
