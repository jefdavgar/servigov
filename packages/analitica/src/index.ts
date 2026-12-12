export * from './tipos';
export * from './programa';
export * from './metricas-reto';
export { AnaliticaMemoria, medianaBaja } from './memoria';
export { AnaliticaClickHouse, crearClienteClickHouse, CONSULTAS, DDL, TABLA, parametros, aFechaClickHouse, type ClickHouseLike } from './clickhouse';
export {
  exportarCorte,
  subirCorteAMotherDuck,
  abrirDuckDBLocal,
  aCsv,
  TIPOS_DUCKDB,
  type AbrirDuckDB,
  type DuckLike,
  type CorteResultado,
  type FormatoCorte,
} from './motherduck';
export { createAnalitica, createExportador, resolverModoAnalitica, AnaliticaEnv, type ExportadorCortes } from './fabrica';
export { generarDemo, cargarDemo, borrarDemo, leerNombresEntidades, DEMO_PREFIJO, DEMO_SEMILLA, type DemoPrograma } from './demo';
