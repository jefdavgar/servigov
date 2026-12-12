import { openFromEnv } from './env';

const { handle, where } = openFromEnv();
await handle.migrate();
await handle.close();
console.log(`Migraciones aplicadas · ${where}`);
