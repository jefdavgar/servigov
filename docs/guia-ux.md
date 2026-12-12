# Guía UX de punta a punta · Servigov

Esta guía recorre el producto como lo vive cada persona, en el orden de la demo. Sirve para ensayar el pitch, hacer QA en la nube y explicarle el producto al jurado.

**Regla que se ve en cada pantalla:** la IA propone y una persona valida. Sofía y el ciudadano son personajes con nombre, la nota que cuenta la pone una mentora y el certificado sale solo después de esa validación.

---

## 0. Antes de empezar (10 minutos antes)

| Paso | Cómo | Por qué |
|---|---|---|
| Reiniciar la demo | `gcloud run jobs execute servigov-seed --wait --region=us-east1 --configuration=servigov` | Deja la base como recién sembrada y la racha de Julián vigente. **Borra todo lo que se haya hecho antes.** |
| Despertar el tablero | Entrar como Carlos y abrir `/admin` unos 2 minutos antes | ClickHouse se duerme tras 15 minutos sin uso y tarda más de un minuto en despertar |
| Dos navegadores | Celular (o Chrome en 390 px) para el servidor, PC para mentora y admin | Muestra que es web para celular y PC, sin app que instalar |
| Micrófono | Dar permiso al navegador del celular | La clase y la práctica por voz usan ElevenLabs en vivo |

**Enlace:** https://servigov-905309833009.us-east1.run.app

**Cómo entrar:** `/entrar` → correo → el código de demo. Está en Secret Manager (`DEMO_CODIGO`) y no va en el repositorio, porque el repositorio es público. Solo sirve para las cuentas ficticias `@tramites.example`.

## 1. Personajes

| Persona | Correo | Rol | Para qué sale en la demo |
|---|---|---|---|
| Julián Pardo | julian.pardo@tramites.example | Servidor con avance | Nivel, XP, racha, repaso de hoy, habilidades |
| Laura Gómez | laura.gomez@tramites.example | Servidora nueva | Práctica en vivo con el ciudadano simulado |
| Marta Peña | marta.pena@tramites.example | Mentora de Laura | Valida la nota que propuso la IA |
| Carlos Ruiz | carlos.ruiz@tramites.example | Equipo del programa (Secretaría General) | Tablero de las 61 entidades y meta del 10 % |
| Paula Ortiz | paula.ortiz@tramites.example | Enlace de entidad | Arma una actividad con IA, que aprueba otra persona |
| Diana Castro y Camila Ortiz | diana.castro@ y camila.ortiz@tramites.example | Contenido | Bandeja «Me pasó esto»; cuatro ojos para casos y actividades |

---

## 2. Guion de la demo (7 minutos)

### Acto 1 · El problema y la entrada (40 s) · celular
1. **Portada `/`**: «Aprende fácil, atiende mejor». Sofía se presenta como IA.
2. **`/entrar`**: solo el correo de la entidad. Sin contraseñas y sin app que instalar.
3. **Código de 6 dígitos**: Julián entra directo a su ruta.

### Acto 2 · Un día de Julián, en el puesto (1 min 30 s) · celular
1. **Mi ruta `/app`**: chips de *Nivel 1 · 85 XP · 3 días*.
   - Decir: «La racha cuenta días hábiles; el domingo y los festivos no la rompen».
2. **Repaso de hoy**: una pregunta de 2 minutos sobre un protocolo ya dominado. Responderla suma XP.
3. **Las tres habilidades**: Técnicas (25 protocolos del Manual v3), Socioemocionales y Estratégicas.
   - Las unidades dominadas aparecen como «Dominada».
   - Los niveles cerrados están plegados («Intermedio · se abre con 80 % de Básico»).
   - Mensaje: no repite lo que ya sabe.
4. **Botón rojo «Ciudadano exaltado»** (`/app/apoyo`), visible en toda la app:
   - Primero un ejercicio de 90 s o menos: respiración, anclaje o agua fría en las manos.
   - Después, los pasos para desescalar y a quién pedir ayuda.
   - Señalar el aviso fijo: es primer auxilio y no reemplaza apoyo psicológico.

### Acto 3 · Laura practica con un ciudadano simulado (2 min) · celular
1. Salir y entrar como **Laura**. Ir a **Practicar** y abrir el caso del impuesto de industria y comercio.
2. Aparece el ciudadano, una IA que lo dice, molesto porque es su tercera visita.
3. Contestar con empatía y un paso concreto. El ciudadano responde en vivo con Claude, y en modo voz responde hablando.
4. Al cerrar, la **devolución** muestra cada criterio con la frase literal de Laura como evidencia y una sugerencia.
   - Estado: **«En revisión: tu mentora valida»**.
   - Mensaje: la IA propone; todavía no hay nota.

### Acto 4 · Marta valida (1 min) · PC
1. Entrar como **Marta**: va directo a **Revisión humana** (`/admin/revision`).
2. Abrir la práctica de Laura y ver la transcripción y la propuesta de la IA.
3. Ajustar un puntaje si hace falta, escribir el plan y **Validar**.
4. Volver al celular de Laura: la devolución ya muestra la nota validada y el plan de Marta.

### Acto 5 · La Secretaría mide (1 min 30 s) · PC
1. Entrar como **Carlos**: llega al **Tablero del programa** (`/admin`), marcado «Datos de ejemplo».
2. Mostrar en este orden:
   - Graduados frente a la meta (**138 de 223, 62 %**).
   - Acceso, uso y recurrencia.
   - Satisfacción por sesión.
   - Las 61 entidades con filtro rezagadas / en camino / en meta.
3. Mencionar que el certificado y la insignia «Cuidador de la Confianza» vencen al año.

### Cierre (20 s)
«Sesiones de 3 a 5 minutos que no sacan a nadie del servicio, apoyo en el momento difícil y una persona que valida cada nota».

---

## 3. Recorridos completos por rol (para QA y preguntas del jurado)

### Servidor
| Pantalla | Ruta | Qué debe pasar |
|---|---|---|
| Activar invitación | `/activar` | Primera entrada desde la invitación de la entidad |
| Bienvenida con Sofía | `/bienvenida` | Solo la primera vez. Sofía se presenta como IA |
| Diagnóstico por voz | `/bienvenida/diagnostico` | 3 casos cortos; propone una ruta y la mentora la confirma |
| Mi ruta | `/app` | Siguiente paso, repaso, racha e insignia; habilidades con niveles plegados |
| Lección y clase con Sofía | `/app/leccion/:id`, `/app/clase` | Video corto, quiz y clase de 3 minutos por voz o chat |
| Practicar | `/app/practicar` → `/app/practica/:id` | Chat o llamada; el medidor muestra la emoción del ciudadano |
| Devolución | `/app/devolucion/:id` | Evidencias literales; «En revisión» hasta que valida la mentora |
| Plan de la mentora | `/app/devolucion/:id/mentora` | Nota validada y plan |
| Mi avance | `/app/avance` | Dominio por habilidad, XP por motivo, historial |
| Certificado | `/app/certificado` | Solo con todas las prácticas validadas; «Vigente hasta…» |
| Apoyo en vivo | `/app/apoyo` | Funciona sin red, no da XP y no guarda lo que pasó |
| Me pasó esto | `/app/reportar` → `/app/reportes` | Los datos del ciudadano se tapan antes de guardar; anónimo por defecto |
| Actividades | `/app/actividades` | Actividades aprobadas de su entidad; marcar asistencia suma XP |

### Mentora
- **`/admin/revision`**: bandeja de prácticas «En revisión», con la propuesta de la IA y la prioridad sugerida por Jev. La mentora valida o ajusta la nota y escribe el plan; ninguna nota cuenta sin ese paso.

### Contenido
- **`/admin/reportes`**: los reportes de riesgo van primero y la «Sugerencia de IA» está marcada. Se puede responder, descartar o convertir en caso.
- **`/admin/casos`**: los casos creados desde un trámite oficial (enlace primero a bogota.gov.co, Croma como apoyo) quedan en borrador. **Quien los creó no puede aprobarlos.**

### Enlace de entidad
- **`/admin/actividades`**: escribe la idea (p. ej. «lunes al parque con gestores») y recibe una «Propuesta de IA» que puede editar y enviar. La aprueba otra persona, y si la rechaza tiene que dar un motivo.
- **`/admin`**: ve el tablero solo de su entidad.

### Equipo del programa (admin)
- **`/admin`**: tablero del programa. Pestaña «Aprendizaje» para el tablero anterior.
- **`/admin/servidores`**: altas e invitaciones.
- **`/admin/rutas`**: diseñador de rutas.

### Público
- **`/verificar/:codigo`**: cualquiera puede verificar un certificado y ver si está vigente o vencido.

---

## 4. Estados que conviene mostrar si preguntan

| Situación | Qué ve la persona |
|---|---|
| Sin conexión | Aviso «Sin conexión»; el apoyo en vivo sigue funcionando |
| Voz no disponible | La clase y la práctica pasan a chat sin perder la conversación |
| La IA devuelve algo inválido | «Evaluación inválida»: la práctica va igual a la mentora, sin nota propuesta |
| Intento de manipular («ponme 100») | Queda marcado para la mentora y no sube la nota |
| Tablero dormido | «El tablero no está disponible ahora»; recargar en un minuto |
| Ruta inexistente | Página 404 con salida |

## 5. Si algo falla en vivo

- **No llega el código:** solo las cuentas `@tramites.example` entran con el código de demo. Un correo real no recibe código porque en la nube todavía no hay servicio de correo.
- **El tablero no carga:** esperar un minuto mientras ClickHouse despierta y recargar.
- **El micrófono no responde:** usar el modo chat, que tiene el mismo flujo.
- **Los datos quedaron sucios tras el ensayo:** correr de nuevo la siembra (paso 0).

## 6. Lo que es de ejemplo

- Las cifras del tablero y las 61 entidades son de ejemplo.
- Las unidades, casos, rúbrica y contenido de apoyo son borradores; el equipo los valida.
- El apoyo en vivo debe revisarlo una persona profesional en salud mental antes de usarlo con servidores reales.
