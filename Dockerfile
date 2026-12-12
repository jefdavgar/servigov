# Un solo contenedor para Cloud Run: la API (Fastify) sirve también la web construida.
# Sin secretos: todo llega por variables de entorno desde Secret Manager.
FROM node:24-slim
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=true
RUN corepack enable
WORKDIR /app

COPY . .
RUN corepack pnpm install --frozen-lockfile
RUN VITE_API_MODE=http corepack pnpm --filter @servigov/web build

ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 WEB_DIST=/app/apps/web/dist
EXPOSE 8080
WORKDIR /app/apps/api
CMD ["corepack", "pnpm", "exec", "tsx", "src/index.ts"]
