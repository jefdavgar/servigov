# Cambios frente al prototipo

| Fecha | Pantalla | Qué cambió | Por qué |
|---|---|---|---|
| 2026-12-12 | M01 | Sin reloj de bloqueo ni marco de teléfono. | Es la pantalla real en el teléfono; el reloj lo pone el sistema. |
| 2026-12-12 | M04 | El h1 es «Revisa tu correo» y el correo va en el texto de apoyo. | Un solo h1 corto; el correo completo no cabe en 390 como título. |
| 2026-12-12 | D12 | Sin columna «Área»; se agregan «Rol» y el selector de mentora al invitar. | El contrato no tiene área; la API exige mentora para cada servidor. |
| 2026-12-12 | D12 | Carga por CSV y enlace del dominio se muestran deshabilitados («Pronto»). | Sin endpoint todavía; el alta uno a uno sí funciona. |
| 2026-12-12 | M10 / D03 | Sin racha ni XP; solo la unidad en curso despliega sus pasos, las demás son franjas. | No hay datos de racha en el contrato; un paso principal por pantalla. |
| 2026-12-12 | M10 / D03 | Una práctica al final de cada unidad (no varias). | Así arma la ruta la API (`buildMyRoute`). |
| 2026-12-12 | M10 / D03 · D05 | Stepper de la cabecera oculto en teléfono. | En 390 empujaba el contenido y no aportaba al paso principal. |
| 2026-12-12 | D05 | El intento se abre al cargar el contexto del caso. | La API devuelve el caso solo en `practiceStart`; `getLesson` trae solo el id. |
| 2026-12-12 | M19 | Sin curva de emoción del ciudadano. | El contrato de la evaluación no trae esa serie; se muestran criterios y momentos. |
| 2026-12-12 | M20 / D07 | Escala 0–100 y criterios como tarjetas/barras. | La rúbrica de la API es 0–100 por criterio. |
| 2026-12-12 | D15 | Bandeja ordenada por prioridad de la regla 3 y luego el más antiguo. | Specs §3 regla 3, igual que la API. |
| 2026-12-12 | D15 | «Leer la conversación» (desplegable) en vez de «Escuchar». | La práctica es por chat; la voz llega en el paso 7. La API aún no llena la transcripción en la bandeja. |
| 2026-12-12 | M06 | La bienvenida con Sofía solo se muestra a servidores; mentora y líder van a su panel. | Sofía acompaña la ruta de aprendizaje, no el panel. |
| 2026-12-12 | Landing / M01 | La notificación de Sofía y «Abrir Servigov» van como banda «Llega al teléfono» dentro de la portada, sin la nota de racha. | M01 es una pantalla del sistema del teléfono; en la web real es una sección; no hay datos de racha. |
| 2026-12-12 | M07–M09 | El diagnóstico vive en `/bienvenida/diagnostico`, después de la bienvenida (si la ruta tiene diagnóstico); «Después» lleva a la ruta. | M06-M09 no tienen versión de escritorio; se centra igual que la bienvenida. |
| 2026-12-12 | M09 | «Sugerida para saltar» y «Sugerida · tu mentora la confirmará» en vez de «Validada en el diagnóstico»; fortalezas y focos sin números. | La IA propone y una persona valida: la ruta queda pendiente hasta que la confirma la mentora. |
| 2026-12-12 | M08 / M18 | El nombre del ciudadano del diagnóstico es «Ciudadano simulado» (sin inicial propia). | Los mensajes del diagnóstico no traen el nombre del caso. |
| 2026-12-12 | M11 | Sin archivo de video: el reproductor avanza 10× con capítulos y la pausa con pregunta. | La API manda `url: null`; la pausa sí se califica en la API. |
| 2026-12-12 | M12 / M13 / D04 | «Tengo una pregunta» abre escribir; las teclas de micrófono y subtítulos son el botón de hablar y el de subtítulos. | La clase en vivo es pulsar para hablar; escribir es la alternativa obligatoria. |
| 2026-12-12 | M14 | El resultado sale de lo que califica la API en cada respuesta; el front nunca conoce la correcta. | La API no devuelve las respuestas correctas. |
| 2026-12-12 | M22 / D08 | El certificado se pide al abrir la pantalla; si falta algo, se muestra la lista que devuelve el 409. Sin «Tus próximos certificados». | Solo existe si la API lo emite; la API no tiene otros certificados todavía. |
| 2026-12-12 | M22 / D09 | Los destinos (hoja de vida, LinkedIn, correo, PDF) van en la pantalla D09 también en 390, y el ícono de LinkedIn es genérico. | Una pantalla para elegir destinos; sin logos de marcas. |
| 2026-12-12 | D09 | «Agregar en N lugares» no envía nada: avisa que SIGEP, LinkedIn y correo se conectan después; PDF abre imprimir. | P1 sin integraciones; nada se envía sin conexión real. |
| 2026-12-12 | M23 / D10 | Sin racha ni XP; la mejora compara la primera y la última práctica validada por la mentora. | La API no tiene racha ni XP; solo cuenta lo validado por una persona. |
| 2026-12-12 | D15 | Chip «Sugerencia de Jev» con sus razones, debajo de «Por qué está aquí». | Jev solo ordena (`vinculante: false`); la decisión es de la mentora. |
| 2026-12-12 | /verificar/:codigo | Página pública nueva, sin tablero. | Pedida en el paso 8; muestra solo nombre, ruta, entidad y fecha. |
| 2026-12-12 | M22 / D08 · D09 | Abrir la pantalla solo consulta el estado (`GET /certificates/:routeId`); el certificado se emite con el botón primario «Solicitar certificado» cuando la ruta está lista. Reemplaza la fila «se pide al abrir la pantalla». | Abrir no debe emitir ni subir la solicitud en la bandeja de la mentora. Sin el GET en la API, lo que falta sale de la ruta. |
| 2026-12-12 | D11 | Solo la entidad de la sesión (sin selector «Todas las entidades» ni tabla por entidad); sin «Clases en vivo» ni «Antes y después» semana 1 → 4; sin «Exportar». Muestra las 5 consultas de la analítica: avance por ruta, criterios débiles, tiempo hasta validar, tasa de ajuste y certificados por mes, en escala 0–100. | La API filtra por entidad (mínimo dato) y la analítica no tiene series por semana ni clases en vivo. |
| 2026-12-12 | D11 | «Criterios más débiles» lleva la marca «Nota de la mentora» y aclara que la propuesta de la IA no cuenta. | La consulta promedia la nota validada por una persona. |
| 2026-12-12 | D13 | Lista de casos creados desde trámites (borrador / aprobado) con su detalle y fuente citada, en vez del árbol de unidades y el editor de lecciones con Sofía. «Crear desde trámite» abre una ventana: buscar, elegir ficha, unidad y canal. «Aprobar» solo aparece al rol contenido; sin «Probar con Sofía» ni «Publicar». | La API solo tiene casos desde fichas SUIT; la IA propone y una persona de contenido aprueba. El editor de lecciones no tiene endpoint. |
| 2026-12-12 | D14 | Botones subir / bajar en vez de arrastrar; interruptor «obligatoria» por unidad; umbral 60–90 sobre la nota validada por la mentora (no el puntaje del diagnóstico); resumen «Así quedaría» en vez de perfiles de ejemplo; «Guardar ruta» en vez de «Publicar ruta» y «Ver como servidor». | Orden accesible con teclado; el umbral de la API es la nota validada mínima; no hay estados borrador/publicada ni vista previa en el contrato. |
| 2026-12-12 | M24 | Los estados del tablero se reparten por la app: banda «Sin conexión» arriba de todas las pantallas (no dentro del chat), vacío «Aún no tienes certificados» en M22, error de micrófono en cada llamada. Sin burbuja «Enviando cuando haya señal…». | No hay cola de envío sin conexión: la banda dice «Cuando vuelva la señal, sigue donde ibas» en vez de prometer que se envía sola. |
| 2026-12-12 | M24 | Página 404 nueva («No encontramos esta página» + un botón: Ir a mi ruta / Ir al panel / Ir al inicio según la zona) y `/verificar` sin código con formulario. Un 404 o 403 de la API ofrece volver, no «Intentar de nuevo». | El tablero no trae 404; reintentar no arregla algo que no existe. |
| 2026-12-12 | M11 | «Saltar el video» (enlace) además de «Ir directo a las preguntas»; «Lección n de N» cuenta dentro de la unidad. | «Seguir con Sofía» solo se habilita al terminar el video o al saltarlo a propósito. |
| 2026-12-12 | M17 | «Quién te habla» dice «ciudadano simulado» o «ciudadana simulada» según el caso, con el nombre. | El tablero dice siempre «una ciudadana simulada»; los casos de la demo tienen nombres de ambos géneros. |
| 2026-12-12 | M19 | Chip «En revisión» en vez de «Muy bien». | Un calificativo sobre la propuesta de la IA suena a nota definitiva; la mentora todavía no la valida. |
| 2026-12-12 | M09 | «Lo mostraste» en vez de «Lo dominas»; titular «Te sugerimos N de M unidades». | El diagnóstico es una propuesta de la IA sobre 3 casos: no es un veredicto y la ruta la confirma la mentora. |
