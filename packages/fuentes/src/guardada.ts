import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ArchivoFuente,
  BuscarEntidadesInput,
  BuscarTramitesInput,
  normalizarTexto,
  type Entidad,
  type FichaTramite,
  type Fuentes,
  type Resultados,
  type TramiteResumen,
} from './esquemas';

/** `content/fuentes/` del repo. */
export const DIR_FUENTES = fileURLToPath(new URL('../../../content/fuentes/', import.meta.url));

export interface ContenidoFuentes {
  fichas: FichaTramite[];
  entidades: Entidad[];
}

/** Lee y valida todos los `*.json` de la carpeta. Un archivo mal formado lanza con su nombre. */
export const cargarContenido = (dir: string = DIR_FUENTES): ContenidoFuentes => {
  const fichas: FichaTramite[] = [];
  const entidades: Entidad[] = [];
  const archivos = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  for (const archivo of archivos) {
    const r = ArchivoFuente.safeParse(JSON.parse(readFileSync(join(dir, archivo), 'utf8')));
    if (!r.success) throw new Error(`content/fuentes/${archivo}: ${r.error.message}`);
    if (r.data.clase === 'tramite') fichas.push(r.data.ficha);
    else entidades.push(...r.data.entidades);
  }
  const repetidos = (ids: string[]) => ids.filter((id, i) => ids.indexOf(id) !== i);
  const dupF = repetidos(fichas.map((f) => f.id));
  const dupE = repetidos(entidades.map((e) => e.id));
  if (dupF.length || dupE.length) throw new Error(`content/fuentes: ids repetidos ${[...dupF, ...dupE].join(', ')}`);
  return { fichas, entidades };
};

/** Todas las palabras de la búsqueda aparecen en el texto (sin tildes ni mayúsculas). */
const coincide = (texto: string, campos: (string | null)[]): boolean => {
  const palabras = normalizarTexto(texto).split(' ').filter(Boolean);
  const pajar = normalizarTexto(campos.filter(Boolean).join(' '));
  return palabras.every((p) => pajar.includes(p));
};

const paginar = <T>(items: T[], pagina: number, porPagina: number): T[] =>
  items.slice((pagina - 1) * porPagina, pagina * porPagina);

/** Proyección de una ficha a lo que devuelve una búsqueda. */
export const aResumen = (f: FichaTramite): TramiteResumen => ({
  id: f.id,
  fuente: f.fuente,
  nombre: f.nombre,
  entidad: f.entidad,
  municipio: f.municipio,
  proposito: f.proposito,
  resultado: f.resultado,
  tiempoDeObtencion: f.tiempoDeObtencion,
  enLinea: f.enLinea,
  enlaces: f.enlaces,
  actualizadoEn: f.actualizadoEn,
  as_of: f.as_of,
  ejemplo: f.ejemplo,
});

/** `as_of` más antiguo de los resultados (el corte vale lo que vale su dato más viejo). */
const asOfDe = (xs: { as_of: string | null }[]): string | null => {
  const fechas = xs.map((x) => x.as_of).filter((x): x is string => x !== null);
  // Si alguno es de ejemplo (sin fecha) o no hay resultados, el conjunto no tiene fecha.
  return fechas.length > 0 && fechas.length === xs.length ? fechas.sort()[0]! : null;
};

/** Variante sin red: copias en `content/fuentes/`. */
export class FuentesGuardadas implements Fuentes {
  readonly modo = 'guardada' as const;
  private readonly contenido: ContenidoFuentes;

  constructor(opciones: { dir?: string; contenido?: ContenidoFuentes } = {}) {
    this.contenido = opciones.contenido ?? cargarContenido(opciones.dir);
  }

  async buscarTramites(input: BuscarTramitesInput): Promise<Resultados<TramiteResumen>> {
    const q = BuscarTramitesInput.parse(input);
    const todos = this.contenido.fichas.filter(
      (f) =>
        f.municipio?.codigoDane === q.municipio &&
        coincide(q.texto, [f.nombre, f.entidad.nombre, f.proposito, f.resultado, ...f.requisitos, ...f.costos.detalle]),
    );
    const resultados = paginar(todos, q.pagina, q.porPagina).map(aResumen);
    return { as_of: asOfDe(resultados), total: todos.length, resultados };
  }

  async fichaTramite(id: string): Promise<FichaTramite | null> {
    return this.contenido.fichas.find((f) => f.id === id) ?? null;
  }

  async buscarEntidades(input: BuscarEntidadesInput): Promise<Resultados<Entidad>> {
    const q = BuscarEntidadesInput.parse(input);
    const depto = normalizarTexto(q.departamento);
    const todos = this.contenido.entidades.filter(
      (e) => (depto === '' || normalizarTexto(e.departamento ?? '') === depto) && coincide(q.texto, [e.nombre, e.sector]),
    );
    const resultados = paginar(todos, q.pagina, q.porPagina);
    return { as_of: asOfDe(resultados), total: todos.length, resultados };
  }
}
