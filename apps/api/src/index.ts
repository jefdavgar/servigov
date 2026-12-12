import { buildApp } from './app';
import { loadEnv } from './env';
import { createServices } from './services';

const env = loadEnv();
// IA: pasar aquí las implementaciones de `packages/ai` cuando estén ({ citizen, evaluator }).
// Sin ellas, en desarrollo se usan dobles deterministas (src/services/ai.ts); en producción no arranca.
const services = await createServices(env);
const app = await buildApp({ env, deps: services.deps });
app.addHook('onClose', () => services.db.close());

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
