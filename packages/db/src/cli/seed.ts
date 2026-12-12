import { seed } from '../seed';
import { openFromEnv } from './env';

const { handle, where } = openFromEnv();
await handle.migrate();
await seed(handle.db, { demo: true });
await handle.close();
console.log(`Semillas de demo cargadas (datos ficticios) · ${where}`);
