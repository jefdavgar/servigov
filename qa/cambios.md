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
