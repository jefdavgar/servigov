# Servigov · Aprende fácil, atiende mejor

Entrenamiento con IA para servidores públicos que atienden a la ciudadanía en Bogotá, pensado para el programa **Cuidadores de la Confianza**.

**La IA propone y una persona valida:** la nota que cuenta y el certificado salen siempre de una mentora humana.

## Qué hace
- **Diagnóstico por voz y ruta por 3 habilidades:** técnicas (protocolos del Manual de servicio a la ciudadanía), socioemocionales y estratégicas, con niveles y dominio del 80 %.
- **Clases con Sofía y práctica con un ciudadano simulado:** las dos son IA y lo dicen. La evaluación usa una rúbrica con evidencias literales y una mentora la revisa.
- **Gamificación:** XP, racha de días hábiles, repasos espaciados e insignia «Cuidador de la Confianza», con vigencia anual.
- **Apoyo en vivo:** el botón «Tengo un ciudadano exaltado» da primero un ejercicio de regulación y luego los pasos para desescalar. Es primer auxilio emocional y no reemplaza apoyo psicológico.
- **«Me pasó esto»:** reportes con los datos del ciudadano tapados, que llegan a una bandeja del equipo de contenido.
- **Actividades por entidad:** el enlace propone con IA y otra persona aprueba.
- **Tablero del programa:** acceso, uso, recurrencia, satisfacción y avance frente a la meta anual (10 % de servidores graduados).

## Stack
TypeScript en un monorepo pnpm:
- **Front:** React + Vite.
- **API:** Fastify.
- **Datos:** Postgres con Drizzle (PGlite en local); ClickHouse para la analítica.
- **IA y voz:** Claude y ElevenLabs.

Cada integración funciona en modo simulado sin llaves.

```
corepack pnpm install
corepack pnpm db:migrate && corepack pnpm db:seed
corepack pnpm dev
```

Las variables están en `.env.example`. Las llaves nunca van al repositorio: en local van en `.env` y en la nube en Secret Manager.

## Documentos
- `docs/specs.md`: alcance, reglas y modelo de datos.
- `docs/decisiones.md`: decisiones y supuestos.
- `docs/fuentes-programa.md`: fuentes del contenido. Todo el contenido está en borrador y lo valida el equipo.

El contenido, las entidades y las cifras del tablero de la demo son **de ejemplo**.
