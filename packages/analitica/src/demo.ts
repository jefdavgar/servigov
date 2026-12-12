import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ReportCategory, SKILLS, type AnalyticsEvent } from '@servigov/contracts';
import { TABLA, type AnaliticaClickHouse, type ClickHouseLike } from './clickhouse';
import { DESFASE_BOGOTA_MS, metaDeEntidad, type EntidadPrograma } from './programa';

/*
 * Datos de ejemplo del programa (demo): ~2.000 servidores en 61 entidades y 20 puntos, con un año
 * de eventos. Deterministas con la semilla (mulberry32) y la fecha de corte. Todos los ids llevan
 * el prefijo `demo-` para poder borrarlos sin tocar nada real. Son ficticios: no hay personas.
 */

export const DEMO_PREFIJO = 'demo-';
export const DEMO_SEMILLA = 20261212;
const DEMO_ENTIDADES = 61;
const DEMO_SERVIDORES = 2000;
const DEMO_PUNTOS = 20;
const DIA = 24 * 60 * 60 * 1000;

export interface DemoPrograma {
  entidades: EntidadPrograma[];
  puntos: number;
  eventos: AnalyticsEvent[];
}

/** PRNG pequeño y determinista. */
const mulberry32 = (semilla: number) => {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
type Rng = () => number;
const entre = (r: Rng, a: number, b: number) => a + r() * (b - a);
const entero = (r: Rng, a: number, b: number) => Math.floor(entre(r, a, b + 1));
const elegir = <T>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
const pesado = <T>(r: Rng, opciones: readonly (readonly [T, number])[]): T => {
  let x = r() * opciones.reduce((s, [, p]) => s + p, 0);
  for (const [v, p] of opciones) if ((x -= p) < 0) return v;
  return opciones.at(-1)![0];
};
const barajar = <T>(r: Rng, xs: T[]): T[] => {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [xs[i], xs[j]] = [xs[j]!, xs[i]!];
  }
  return xs;
};
const dos = (n: number) => String(n).padStart(2, '0');

/** Nombres de `content/programa/entidades.json` si existe: lista de textos, de `{nombre}` o `{entidades: [...]}`. */
export const leerNombresEntidades = (ruta = fileURLToPath(new URL('../../../content/programa/entidades.json', import.meta.url))): string[] | null => {
  if (!existsSync(ruta)) return null;
  try {
    const json: unknown = JSON.parse(readFileSync(ruta, 'utf8'));
    const lista = Array.isArray(json) ? json : json && typeof json === 'object' && Array.isArray((json as { entidades?: unknown }).entidades) ? (json as { entidades: unknown[] }).entidades : [];
    const nombres = lista
      .map((x) => (typeof x === 'string' ? x : x && typeof x === 'object' && typeof (x as { nombre?: unknown }).nombre === 'string' ? (x as { nombre: string }).nombre : null))
      .filter((x): x is string => Boolean(x && x.trim()));
    return nombres.length ? nombres : null;
  } catch {
    return null;
  }
};

type Perfil = 'meta' | 'camino' | 'rezagada';
const PERFILES: Record<Perfil, { acceso: [number, number]; uso: [number, number]; recurrencia: [number, number]; historial: number; satisfaccion: readonly (readonly [number, number])[]; nivel2: number; inicia: number }> = {
  meta: { acceso: [0.85, 0.97], uso: [0.6, 0.85], recurrencia: [0.55, 0.8], historial: 30, satisfaccion: [[5, 50], [4, 35], [3, 10], [2, 4], [1, 1]], nivel2: 0.55, inicia: 0.95 },
  camino: { acceso: [0.62, 0.88], uso: [0.4, 0.68], recurrencia: [0.35, 0.6], historial: 20, satisfaccion: [[5, 38], [4, 37], [3, 16], [2, 6], [1, 3]], nivel2: 0.38, inicia: 0.85 },
  rezagada: { acceso: [0.3, 0.6], uso: [0.15, 0.4], recurrencia: [0.15, 0.35], historial: 10, satisfaccion: [[5, 25], [4, 35], [3, 22], [2, 12], [1, 6]], nivel2: 0.2, inicia: 0.7 },
};

/** Entidades y tamaños: solo dependen de la semilla (no de la fecha). */
const generarEntidades = (semilla: number, nombres: readonly string[] | null): { entidades: EntidadPrograma[]; perfiles: Perfil[] } => {
  const r = mulberry32(semilla);
  const pesos = Array.from({ length: DEMO_ENTIDADES }, () => 0.25 + r() ** 2 * 3);
  const suma = pesos.reduce((s, p) => s + p, 0);
  const servidores = pesos.map((p) => Math.max(6, Math.round((p / suma) * DEMO_SERVIDORES)));
  // Ajuste para que sumen exactamente 2.000 (sobre la entidad más grande).
  const mayor = servidores.indexOf(Math.max(...servidores));
  servidores[mayor]! += DEMO_SERVIDORES - servidores.reduce((s, n) => s + n, 0);
  const perfiles = barajar(r, [
    ...Array<Perfil>(17).fill('meta'),
    ...Array<Perfil>(24).fill('camino'),
    ...Array<Perfil>(DEMO_ENTIDADES - 41).fill('rezagada'),
  ]);
  const entidades = servidores.map((n, i) => ({ entityId: `${DEMO_PREFIJO}ent-${dos(i + 1)}`, nombre: nombres?.[i] ?? `Entidad ${dos(i + 1)}`, servidores: n }));
  return { entidades, perfiles };
};

/** Instante de un día hábil (lunes a sábado) entre 7:00 y 16:30 en Bogotá, `diasAtras` antes del corte. */
const enHorario = (r: Rng, ahora: number, diasAtras: number): number => {
  const local = new Date(ahora - DESFASE_BOGOTA_MS - diasAtras * DIA);
  if (local.getUTCDay() === 0) local.setUTCDate(local.getUTCDate() - 1); // domingo → sábado
  const minuto = entero(r, 7 * 60, 16 * 60 + 30);
  const t = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 0, minuto, entero(r, 0, 59)) + DESFASE_BOGOTA_MS;
  return t > ahora ? t - DIA : t;
};

export const generarDemo = ({ semilla = DEMO_SEMILLA, ahora = new Date(), nombres = leerNombresEntidades() }: { semilla?: number; ahora?: Date; nombres?: readonly string[] | null } = {}): DemoPrograma => {
  const { entidades, perfiles } = generarEntidades(semilla, nombres);
  const r = mulberry32(semilla ^ 0x9e3779b9);
  // Segundo generador solo para las métricas del reto (primera lección, semanas seguidas, recertificación):
  // así no se mueve ningún número que ya generaba la demo.
  const r2 = mulberry32(semilla ^ 0x51ed270b);
  let primeras = 0;
  const fin = ahora.getTime();
  const crudos: Omit<AnalyticsEvent, 'id'>[] = [];
  const ev = (tipo: AnalyticsEvent['tipo'], userId: string, entityId: string, t: number, payload: Record<string, unknown> = {}) =>
    crudos.push({ tipo, userId, entityId, creadoEn: new Date(Math.min(t, fin)).toISOString(), payload } as Omit<AnalyticsEvent, 'id'>);
  let sesiones = 0;
  let reportes = 0;
  const TIPOS_SESION = ['leccion', 'clase', 'practica', 'repaso', 'leccion', 'repaso'] as const;

  entidades.forEach((ent, i) => {
    const p = PERFILES[perfiles[i]!];
    const e = ent.entityId;
    const usuarios = barajar(r, Array.from({ length: ent.servidores }, (_, k) => `${DEMO_PREFIJO}u-${dos(i + 1)}-${String(k + 1).padStart(3, '0')}`));
    const conAcceso = usuarios.slice(0, Math.round(ent.servidores * entre(r, ...p.acceso)));
    const activos = new Set(conAcceso.slice(0, Math.round(conAcceso.length * entre(r, ...p.uso))));
    const recurrentes = new Set([...activos].slice(0, Math.round(activos.size * entre(r, ...p.recurrencia))));
    const accesoEn = new Map<string, number>();
    /** Primera lección o clase poco después de activar la cuenta (casi todos el mismo día, algunos tarde). */
    const primeraLeccion = (u: string, t0: number) => {
      if (r2() >= p.inicia) return;
      const horas = pesado(r2, [[entre(r2, 0.5, 6), 50], [entre(r2, 6, 30), 30], [entre(r2, 30, 150), 14], [entre(r2, 170, 600), 6]] as const);
      ev('sesion_iniciada', u, e, t0 + horas * 3_600_000, { sesionId: `${DEMO_PREFIJO}pl-${++primeras}`, tipo: r2() < 0.7 ? 'leccion' : 'clase', dispositivo: r2() < 0.65 ? 'movil' : 'pc' });
    };
    /** Sesión extra de una semana concreta (días atrás) para que haya quien vuelva y quien lleve racha. */
    const sesionExtra = (u: string, dias: number) => {
      const sesionId = `${DEMO_PREFIJO}se-${++primeras}`;
      ev('sesion_iniciada', u, e, enHorario(r2, fin, dias), { sesionId, tipo: elegir(r2, TIPOS_SESION), dispositivo: r2() < 0.65 ? 'movil' : 'pc' });
    };

    const sesion = (u: string, t: number) => {
      const sesionId = `${DEMO_PREFIJO}ses-${++sesiones}`;
      const tipo = elegir(r, TIPOS_SESION);
      ev('sesion_iniciada', u, e, t, { sesionId, tipo, dispositivo: r() < 0.65 ? 'movil' : 'pc' });
      if (r() < 0.3) ev('sesion_calificada', u, e, t + entero(r, 2, 5) * 60_000, { sesionId, tipo, puntaje: pesado(r, p.satisfaccion) });
    };

    for (const u of conAcceso) {
      const diasAcceso = activos.has(u) ? entero(r, 35, 360) : entero(r, 2, 360);
      const t0 = enHorario(r, fin, diasAcceso);
      accesoEn.set(u, t0);
      ev('acceso_activado', u, e, t0);
      primeraLeccion(u, t0);
      // Historial antes de los últimos 30 días
      const diasHist = Math.max(0, diasAcceso - 31);
      if (diasHist > 0) for (let k = entero(r, 0, p.historial); k > 0; k--) sesion(u, enHorario(r, fin, entero(r, 31, 31 + diasHist)));
      // Últimos 30 días: recurrentes en 2+ semanas; el resto de activos, un solo día
      if (recurrentes.has(u)) {
        sesion(u, enHorario(r, fin, entero(r, 1, 6)));
        sesion(u, enHorario(r, fin, entero(r, 15, 27)));
        for (let k = entero(r, 0, 5); k > 0; k--) sesion(u, enHorario(r, fin, entero(r, 1, 28)));
        if (r2() < 0.6) sesionExtra(u, entero(r2, 8, 13));
        if (r2() < 0.45) sesionExtra(u, entero(r2, 15, 20));
      } else if (activos.has(u)) {
        const dia = entero(r, 1, 28);
        for (let k = entero(r, 1, 3); k > 0; k--) sesion(u, enHorario(r, fin, dia));
      }
      // Niveles por habilidad
      for (const habilidad of SKILLS) {
        if (r() >= p.nivel2) continue;
        const t2 = t0 + entre(r, 0.2, 0.7) * (fin - t0);
        ev('nivel_subido', u, e, t2, { habilidad, nivel: 2 });
        if (r() < 0.35) ev('nivel_subido', u, e, t2 + entre(r, 0.2, 0.9) * (fin - t2), { habilidad, nivel: 3 });
      }
      // Apoyo en vivo
      if (r() < 0.25) {
        for (let k = entero(r, 1, 3); k > 0; k--) {
          ev('apoyo_usado', u, e, enHorario(r, fin, entero(r, 1, Math.max(1, diasAcceso - 1))), {
            ejercicio: elegir(r, ['respiracion', 'anclaje', 'agua_fria', null] as const),
            completado: r() < 0.85,
            ayudo: pesado(r, [[null, 15], [1, 10], [2, 25], [3, 50]] as const),
          });
        }
      }
    }

    // Graduados vigentes (certificado en los últimos 12 meses) según el perfil.
    const meta = metaDeEntidad(ent.servidores);
    const graduados =
      perfiles[i] === 'meta' ? meta + entero(r, 0, Math.max(1, Math.round(meta * 0.4)))
      : perfiles[i] === 'camino' ? Math.min(meta - 1, Math.max(Math.ceil(meta * 0.5), Math.floor(meta * entre(r, 0.55, 0.9))))
      : Math.floor(meta * entre(r, 0, 0.35));
    for (const u of conAcceso.slice(0, Math.max(0, Math.min(graduados, conAcceso.length)))) {
      const desde = Math.max(accesoEn.get(u)! + 7 * DIA, fin - 330 * DIA);
      // Algunos se certificaron hace 10-11 meses: les quedan menos de 60 días de vigencia.
      const tCert = entre(r, desde, fin - DIA);
      const casiVencido = fin - entre(r2, 306, 330) * DIA;
      ev('certificado_emitido', u, e, r2() < 0.3 && casiVencido >= desde ? casiVencido : tCert, {
        certificateId: `${DEMO_PREFIJO}cert-${dos(i + 1)}-${u.slice(-3)}`,
        routeId: `${DEMO_PREFIJO}ruta-${dos(i + 1)}`,
        validadoPor: `${DEMO_PREFIJO}mentora-${dos(i + 1)}`,
      });
    }

    // Recertificación: algunos se certificaron hace más de 12 meses y ya no están vigentes.
    const viejos = Math.round(conAcceso.length * entre(r2, 0.02, 0.07));
    for (const [k, u] of conAcceso.entries()) {
      if (k < graduados || k < conAcceso.length - viejos) continue;
      const tCert = fin - entre(r2, 370, 520) * DIA;
      const t0 = tCert - entre(r2, 10, 30) * DIA;
      ev('acceso_activado', u, e, t0);
      primeraLeccion(u, t0);
      ev('certificado_emitido', u, e, tCert, {
        certificateId: `${DEMO_PREFIJO}cert-${dos(i + 1)}-${u.slice(-3)}-v`,
        routeId: `${DEMO_PREFIJO}ruta-${dos(i + 1)}`,
        validadoPor: `${DEMO_PREFIJO}mentora-${dos(i + 1)}`,
      });
    }

    // Reportes «me pasó esto»: algunos con riesgo, algunos convertidos en caso.
    for (let k = Math.round(conAcceso.length * entre(r, 0.06, 0.16)); k > 0; k--) {
      const reportId = `${DEMO_PREFIJO}rep-${++reportes}`;
      const t = enHorario(r, fin, entero(r, 3, 340));
      ev('reporte_enviado', elegir(r, conAcceso), e, t, { reportId, categoria: r() < 0.9 ? elegir(r, ReportCategory.options) : null, riesgo: r() < 0.08 });
      if (r() < 0.3) ev('reporte_convertido', `${DEMO_PREFIJO}u-contenido`, e, t + entero(r, 1, 3) * DIA, { reportId, caseId: `${DEMO_PREFIJO}caso-${reportes}` });
    }
  });

  const eventos = crudos
    .sort((a, b) => a.creadoEn.localeCompare(b.creadoEn))
    .map((x, k) => ({ id: `${DEMO_PREFIJO}ev-${String(k + 1).padStart(7, '0')}`, ...x }) as AnalyticsEvent);
  return { entidades, puntos: DEMO_PUNTOS, eventos };
};

const SQL_PREFIJO = `startsWith(entity_id, '${DEMO_PREFIJO}') OR startsWith(evento_id, '${DEMO_PREFIJO}')`;

const contarDemo = async (client: ClickHouseLike): Promise<number> => {
  const r = await client.query({ query: `SELECT count() AS n FROM ${TABLA} FINAL WHERE ${SQL_PREFIJO}`, query_params: {}, format: 'JSONEachRow' });
  return Number((await r.json<{ n: string }>())[0]?.n ?? 0);
};

/** Borra todo lo que tenga el prefijo `demo-` (mutación síncrona) y dice cuántos quedan. */
export const borrarDemo = async (client: ClickHouseLike): Promise<{ quedan: number }> => {
  await client.command({ query: `ALTER TABLE ${TABLA} DELETE WHERE ${SQL_PREFIJO} SETTINGS mutations_sync = 2` });
  return { quedan: await contarDemo(client) };
};

/**
 * Carga la demo en ClickHouse: prepara la tabla, borra la demo anterior (si las fechas cambian, la
 * partición mensual impediría reemplazarla) e inserta por lotes.
 */
export const cargarDemo = async (
  analitica: AnaliticaClickHouse,
  client: ClickHouseLike,
  { demo, lote = 10_000 }: { demo: DemoPrograma; lote?: number },
): Promise<{ insertados: number; enClickHouse: number }> => {
  await analitica.preparar();
  await borrarDemo(client);
  let insertados = 0;
  for (let i = 0; i < demo.eventos.length; i += lote) {
    const r = await analitica.registrarLote(demo.eventos.slice(i, i + lote));
    if (r.descartados.length) throw new Error(`Demo con eventos inválidos: ${r.descartados[0]!.motivo}`);
    insertados += r.aceptados;
  }
  return { insertados, enClickHouse: await contarDemo(client) };
};
