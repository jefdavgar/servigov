import { AnaliticaMemoria, generarDemo, type Analitica, type DemoPrograma, type EntidadPrograma } from '@servigov/analitica';

/*
 * Datos de ejemplo del tablero del programa (ANALITICA_DEMO=1). Las entidades (`demo-ent-NN`)
 * salen del generador determinista de `packages/analitica`. Los eventos:
 * - con ClickHouse, los que cargó `demo:cargar` (se consulta la analítica configurada);
 * - en memoria, se generan aquí una vez por día y proceso.
 */

let cache: { dia: string; demo: DemoPrograma; memoria: AnaliticaMemoria } | null = null;

const demoDelDia = async (ahora: Date) => {
  const dia = ahora.toISOString().slice(0, 10);
  if (cache?.dia !== dia) {
    const demo = generarDemo({ ahora });
    const memoria = new AnaliticaMemoria();
    await memoria.registrarLote(demo.eventos);
    cache = { dia, demo, memoria };
  }
  return cache;
};

/** Índice estable de 0 a n-1 a partir de un id (FNV-1a). */
const indice = (id: string, n: number) => {
  let h = 0x811c9dc5;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h % n;
};

/**
 * Qué ve cada rol en la demo: admin, las 61 entidades y los 20 puntos; el enlace, una sola entidad
 * de ejemplo (elegida de forma estable por el id de su entidad real) y una cuenta aproximada de puntos.
 */
export async function fuenteDemo(
  analitica: Analitica,
  ahora: Date,
  alcance: { entityId: string } | null,
): Promise<{ analitica: Analitica; entidades: EntidadPrograma[]; puntos: number }> {
  const { demo, memoria } = await demoDelDia(ahora);
  const fuente = analitica.modo === 'clickhouse' ? analitica : memoria;
  if (!alcance) return { analitica: fuente, entidades: demo.entidades, puntos: demo.puntos };
  const propia = demo.entidades[indice(alcance.entityId, demo.entidades.length)]!;
  return { analitica: fuente, entidades: [propia], puntos: Math.min(demo.puntos, Math.max(1, Math.ceil(propia.servidores / 40))) };
}
