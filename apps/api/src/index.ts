import { buildApp } from './app';
import { loadEnv } from './env';
import { createServices } from './services';

const env = loadEnv();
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
