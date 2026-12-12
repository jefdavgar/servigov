import { loadEnv } from '../env';
import { createServices } from '../services';
import { enviarRecordatorios } from '../services/programa';

/*
 * Envía los recordatorios de repaso que tocan ahora (07:00–16:30 de Bogotá, días elegidos, una vez
 * por repaso). No hay cron en la app: un programador externo (Cloud Scheduler + Cloud Run Job, o
 * cron local) corre `corepack pnpm --filter @servigov/api recordatorios` cada 15-30 minutos.
 */
const env = loadEnv();
const services = await createServices(env);
try {
  const r = await enviarRecordatorios(services.deps, console, env.APP_URL);
  console.log(`Recordatorios: ${r.enviados} por correo, ${r.enApp} en la app`);
} finally {
  await services.deps.analitica.cerrar().catch(() => undefined);
  await services.db.close();
}
