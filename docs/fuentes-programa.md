# Fuentes del contenido del programa «Cuidadores de la Confianza»

Todo el contenido de `content/programa/` está en **borrador** y lo revisa una persona del equipo de contenido antes de publicarse. Los textos son resúmenes propios, no copias.

## Qué salió de dónde

| Archivo | Fuente principal | Estado |
|---|---|---|
| `unidades.json` (25 técnicas) | Manual de Servicio a la Ciudadanía del Distrito Capital **v3, nov 2025**, capítulo III (15 protocolos de enfoque diferencial, numerales 1.1 a 1.15, y 10 de situaciones específicas, 2.1 a 2.10). `protocolo` va de 1 a 25 en ese orden. PDF publicado en el sitio de la Secretaría de la Mujer (`sdmujer.gov.co`, marzo 2026) con los tres capítulos. | 16 verificadas, 9 no (ver abajo) |
| `unidades.json` (socioemocionales) | Manual v3, 2.5 a 2.7, y la guía de primeros auxilios psicológicos de la OMS (2011) | 5 verificadas, 1 no |
| `unidades.json` (estratégicas) | Manual v3, 2.2, 2.3, 2.4, 2.8, 2.9 | 3 verificadas, 3 no |
| `apoyo.json` | Pasos de respiración, desescalar y pedir ayuda del manual v3 (2.5 a 2.7), más la guía de la OMS | Borrador sin revisión de un profesional en salud mental |
| `puntos.json` | Nota «Encuentra el CADE o SuperCADE más cercano» y nota del traslado del CADE Kennedy, ambas en bogota.gov.co | Ver discrepancias |
| `entidades.json` | Acuerdo 257 de 2006 (sectores) y conocimiento de la estructura distrital | **No verificada** |
| `festivos.json` | Ley 51 de 1983 (traslado al lunes) y dos notas de prensa que coinciden | Verificada contra prensa |

## Lo que queda sin verificar

- **Unidades técnicas 10, 11, 12, 13 y 14**: solo se leyó el índice, algún caso práctico o la introducción. Su `verificado` es `false`; revisar contra el capítulo III del manual (pp. 24 a 46).
- **Unidad técnica 15** se verificó con sus definiciones; faltan los casos de género del manual.
- **soc-06 (autocuidado)**, **est-03 (picos de demanda)**, **est-04 (disculpa institucional)** y **est-05 (redistribuir personal)**: el manual no cubre el tema o solo da pautas sueltas; son propuesta del programa y deben validarlos coordinadores de la red CADE.
- **apoyo.json**: el ejercicio de respiración 4-4-6 viene del manual; el anclaje 5-4-3-2-1 y el agua fría son técnicas de regulación comunes que no se contrastaron con un documento oficial. Deben revisarlos una persona profesional en salud mental y la oficina de bienestar.
- **Líneas de ayuda**: 123, 141 (ICBF), 155 y Línea Púrpura salen del manual; no se probaron.
- **Versión del manual**: el manual v3 consultado es de nov 2025. Otras entidades citan un «v3-2019», que es una versión anterior y distinta. Se usó el de 2025.

## Discrepancias

- **Puntos de la Red CADE**: el enunciado pide 20; la fuente habla de 22 puntos (13 CADE y 9 SuperCADE) y publica 21 en su lista. `puntos.json` trae **21** activos: se añadió CADE Patio Bonito (aparece en la nota del traslado de Kennedy pero no en la lista) y se excluyó CADE Kennedy, cuyos servicios se trasladaron el 14-ago-2026. Confirmar con el mapa interactivo de la Red CADE cuál es el conjunto de 20.
- **Entidades**: se armó una lista de **61** para cumplir la meta, pero no se encontró el listado oficial. Un informe de 2020 habla de 70 entidades en el Sistema Distrital de Servicio a la Ciudadanía. Los últimos 8 nombres son los de menor certeza (órganos de control y entidades como Invest in Bogotá o Agencia Analítica de Datos).
- **Festivos**: 19 por año. En 2026 y 2027 aparece el nuevo festivo de Nuestra Señora del Rosario de Chiquinquirá (13-jul-2026 y 12-jul-2027) por la Ley 2578 de 2026, citada solo por prensa; no se leyó el texto de la ley.
- **Forma del apoyo**: `apoyo.json` añade `version`, `estado`, `verificado` y `fuentes` a los campos de `ApoyoContentResponse`; el cargador debe ignorarlos o quitarlos.

## URLs consultadas

- https://sdmujer.gov.co/sites/default/files/2026-03/manual_servicio_a_la_ciudadania_distrito_capital_v3.pdf
- https://www.who.int/publications/i/item/9789241548205
- https://bogota.gov.co/mi-ciudad/gestion-publica/conoce-la-ubicacion-de-los-cade-y-supercade-de-bogota-para-tramites
- https://bogota.gov.co/mi-ciudad/gestion-publica/conoce-donde-podras-encontrar-los-servicios-del-cade-kennedy-en-bogota
- https://www.alcaldiabogota.gov.co/sisjur/normas/Norma1.jsp?i=22307
- https://www.sdp.gov.co/sites/default/files/informe_seguimiento_pp_servicio_ciudadania_2020ii__0.pdf
- https://www.noticiasrcn.com/economia/nuevo-festivo-en-colombia-asi-queda-el-calendario-oficial-1028130
- https://www.portafolio.co/tendencias/sociales/con-el-festivo-de-julio-que-dejo-petro-colombia-tendra-19-festivos-en-2027-asi-queda-el-calendario-de-descansos-506909
