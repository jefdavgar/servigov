import { buildApp } from './app';
import { loadEnv } from './env';
import { createServices } from './services';
import { resyncAnalytics } from './services/eventos';

const env = loadEnv();
// IA: pasar aquí las implementaciones de `packages/ai` cuando estén ({ citizen, evaluator }).
// Sin ellas, en desarrollo se usan dobles deterministas (src/services/ai.ts); en producción no arranca.
const services = await createServices(env);
const app = await buildApp({ env, deps: services.deps });
app.addHook('onClose', async () => {
  await services.deps.analitica.cerrar().catch(() => undefined);
  await services.db.close();
});
// La analítica es una copia: al arrancar se vuelve a copiar `events` de Postgres (idempotente por id).
const copied = await resyncAnalytics(services.deps, app.log);
app.log.info(`Analítica (${services.deps.analitica.modo}): ${copied} eventos copiados desde Postgres`);

try {
  await app.listen({ host: env.HOST, port: env.PORT });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}
