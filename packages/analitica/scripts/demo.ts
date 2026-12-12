/**
 * Datos de ejemplo del tablero del programa en ClickHouse.
 *   corepack pnpm --filter @servigov/analitica demo:cargar   # borra la demo anterior y carga una nueva
 *   corepack pnpm --filter @servigov/analitica demo:borrar   # borra todo lo que tenga el prefijo demo-
 * Necesita CLICKHOUSE_URL (lee el `.env` de la raíz). `DEMO_SEMILLA` cambia la semilla.
 * Nunca imprime la URL ni las credenciales.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AnaliticaClickHouse, AnaliticaEnv, borrarDemo, cargarDemo, crearClienteClickHouse, DEMO_SEMILLA, generarDemo } from '../src';

const dotenv = fileURLToPath(new URL('../../../.env', import.meta.url));
if (!process.env.CLICKHOUSE_URL && existsSync(dotenv)) process.loadEnvFile(dotenv);
const env = AnaliticaEnv.parse(process.env);
const comando = process.argv[2];

if (comando !== 'cargar' && comando !== 'borrar') {
  console.error('Uso: demo.ts cargar | borrar');
  process.exit(2);
}
if (!env.CLICKHOUSE_URL) {
  console.error('Falta CLICKHOUSE_URL: la demo solo se carga en ClickHouse (en memoria la genera la API con ANALITICA_DEMO=1).');
  process.exit(1);
}

const client = await crearClienteClickHouse({
  url: env.CLICKHOUSE_URL,
  ...(env.CLICKHOUSE_USER ? { username: env.CLICKHOUSE_USER } : {}),
  ...(env.CLICKHOUSE_PASSWORD ? { password: env.CLICKHOUSE_PASSWORD } : {}),
});
try {
  if (comando === 'borrar') {
    const { quedan } = await borrarDemo(client);
    console.log(`Demo borrada. Eventos con prefijo demo- que quedan: ${quedan}`);
  } else {
    const semilla = Number(process.env.DEMO_SEMILLA ?? DEMO_SEMILLA);
    const demo = generarDemo({ semilla, ahora: new Date() });
    const r = await cargarDemo(new AnaliticaClickHouse(client), client, { demo });
    console.log(`Demo cargada (semilla ${semilla}): ${demo.entidades.length} entidades, ${demo.entidades.reduce((s, e) => s + e.servidores, 0)} servidores, ${demo.puntos} puntos.`);
    console.log(`Eventos insertados: ${r.insertados}. Eventos demo- en ClickHouse: ${r.enClickHouse}.`);
  }
} finally {
  await client.close();
}
