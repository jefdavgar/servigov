import { CRITERIA, SKILLS } from '@servigov/contracts';
import { agregarMetricas, parametrosMetricas, terminarMetricas, type AgregadoMetricas, type ParametrosMetricas } from './metricas-reto';
import {
  agregadoVacio,
  lunesBogota,
  parametrosPrograma,
  terminarPrograma,
  type AgregadoPrograma,
  type OpcionesTableroPrograma,
  type ParametrosPrograma,
} from './programa';
import {
  colMentora,
  FiltroTablero,
  terminarAjuste,
  terminarAvance,
  terminarCertificados,
  terminarCriterios,
  terminarTiempo,
  validarLote,
  type AgregadoAjuste,
  type AgregadoAvance,
  type AgregadoCertificados,
  type AgregadoCriterio,
  type AgregadoTiempo,
  type Analitica,
  type FilaEvento,
  type ResultadoRegistro,
} from './tipos';

const grupo = <T>(xs: T[], clave: (x: T) => string): Map<string, T[]> => {
  const m = new Map<string, T[]>();
  for (const x of xs) m.set(clave(x), [...(m.get(clave(x)) ?? []), x]);
  return m;
};
const distintos = (xs: string[]) => new Set(xs).size;

/** Mediana baja: igual que `quantileExactLow(0.5)` de ClickHouse. */
export const medianaBaja = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.ceil(s.length / 2) - 1] ?? 0;
};

/** Variante en memoria (pruebas y desarrollo). Mismos agregados que el SQL de ClickHouse. */
export class AnaliticaMemoria implements Analitica {
  readonly modo = 'memoria' as const;
  /** Por `evento_id`: re-registrar el mismo evento lo reemplaza (como ReplacingMergeTree). */
  private readonly filas = new Map<string, FilaEvento>();

  async registrar(evento: unknown): Promise<ResultadoRegistro> {
    return this.registrarLote([evento]);
  }

  async registrarLote(eventos: readonly unknown[]): Promise<ResultadoRegistro> {
    const { filas, resultado } = validarLote(eventos);
    for (const f of filas) this.filas.set(f.evento_id, f);
    return resultado;
  }

  private seleccion(filtro: FiltroTablero = {}, tipos?: FilaEvento['tipo'][]): FilaEvento[] {
    const f = FiltroTablero.parse(filtro);
    const desde = f.desde ? Date.parse(f.desde) : -Infinity;
    const hasta = f.hasta ? Date.parse(f.hasta) : Infinity;
    return [...this.filas.values()].filter((x) => {
      const t = Date.parse(x.creado_en);
      return (
        (!f.entityId || x.entity_id === f.entityId) &&
        (!f.routeId || x.route_id === f.routeId) &&
        t >= desde &&
        t <= hasta &&
        (!tipos || tipos.includes(x.tipo))
      );
    });
  }

  agregadosAvance(filtro?: FiltroTablero): AgregadoAvance[] {
    const filas = this.seleccion(filtro);
    return [...grupo(filas, (x) => `${x.entity_id}\u0000${x.route_id}`).values()].map((g) => {
      const de = (...tipos: FilaEvento['tipo'][]) => g.filter((x) => tipos.includes(x.tipo));
      return {
        entity_id: g[0]!.entity_id,
        route_id: g[0]!.route_id,
        inscritos: distintos(de('ruta_asignada').map((x) => x.user_id)),
        lecciones: de('leccion_completada').length,
        enviadas: distintos(de('practica_enviada', 'evaluacion_invalida').map((x) => x.attempt_id)),
        validadas: distintos(de('practica_validada').map((x) => x.attempt_id)),
        servidores_validados: distintos(de('practica_validada').map((x) => x.user_id)),
        certificados: de('certificado_emitido').length,
      };
    });
  }

  agregadosCriterios(filtro?: FiltroTablero): AgregadoCriterio[] {
    const validadas = this.seleccion(filtro, ['practica_validada']);
    return CRITERIA.flatMap((criterio) => {
      const notas = validadas.map((x) => x[colMentora(criterio)]).filter((n): n is number => n !== null);
      return notas.length ? [{ criterio, suma: notas.reduce((a, b) => a + b, 0), n: notas.length }] : [];
    });
  }

  agregadosTiempo(filtro?: FiltroTablero): AgregadoTiempo[] {
    const f = FiltroTablero.parse(filtro ?? {});
    // Propuesta: primera `practica_enviada` del intento (sin filtro de fechas).
    const propuestas = new Map<string, number>();
    for (const x of this.seleccion({ ...(f.entityId ? { entityId: f.entityId } : {}), ...(f.routeId ? { routeId: f.routeId } : {}) }, ['practica_enviada'])) {
      const t = Date.parse(x.creado_en);
      propuestas.set(x.attempt_id, Math.min(t, propuestas.get(x.attempt_id) ?? Infinity));
    }
    // Validación: primera `practica_validada`, dentro del periodo pedido.
    const validaciones = new Map<string, { entity: string; t: number }>();
    for (const x of this.seleccion(f, ['practica_validada'])) {
      const t = Date.parse(x.creado_en);
      const prev = validaciones.get(x.attempt_id);
      if (!prev || t < prev.t) validaciones.set(x.attempt_id, { entity: x.entity_id, t });
    }
    const duraciones: { entity: string; seg: number }[] = [];
    for (const [attempt, v] of validaciones) {
      const p = propuestas.get(attempt);
      if (p === undefined) continue; // sin propuesta de la IA: no hay tiempo IA → persona
      // Como `dateDiff('second', …)` de ClickHouse: cuenta fronteras de segundo cruzadas.
      const seg = Math.floor(v.t / 1000) - Math.floor(p / 1000);
      if (seg >= 0) duraciones.push({ entity: v.entity, seg });
    }
    return [...grupo(duraciones, (d) => d.entity).values()].map((g) => ({
      entity_id: g[0]!.entity,
      n: g.length,
      suma_seg: g.reduce((a, d) => a + d.seg, 0),
      p50_seg: medianaBaja(g.map((d) => d.seg)),
      max_seg: Math.max(...g.map((d) => d.seg)),
    }));
  }

  agregadosAjuste(filtro?: FiltroTablero): AgregadoAjuste[] {
    const validadas = this.seleccion(filtro, ['practica_validada']);
    return [...grupo(validadas, (x) => x.entity_id).values()].map((g) => {
      const con = g.filter((x) => x.total_ia !== null);
      return {
        entity_id: g[0]!.entity_id,
        con_propuesta: con.length,
        ajustadas: con.filter((x) => x.decision === 'ajusta').length,
        suma_delta: con.reduce((a, x) => a + (x.total_final! - x.total_ia!), 0),
        sin_propuesta: g.length - con.length,
      };
    });
  }

  agregadosCertificados(filtro?: FiltroTablero): AgregadoCertificados[] {
    const certs = this.seleccion(filtro, ['certificado_emitido']);
    return [...grupo(certs, (x) => `${x.entity_id}\u0000${x.route_id}\u0000${x.creado_en.slice(0, 7)}`).values()].map((g) => ({
      entity_id: g[0]!.entity_id,
      route_id: g[0]!.route_id,
      mes: g[0]!.creado_en.slice(0, 7),
      certificados: g.length,
    }));
  }

  async avancePorRuta(filtro?: FiltroTablero) {
    return terminarAvance(this.agregadosAvance(filtro));
  }
  async criteriosDebiles(filtro?: FiltroTablero) {
    return terminarCriterios(this.agregadosCriterios(filtro));
  }
  async tiempoHastaValidacion(filtro?: FiltroTablero) {
    return terminarTiempo(this.agregadosTiempo(filtro));
  }
  async tasaDeAjuste(filtro?: FiltroTablero) {
    return terminarAjuste(this.agregadosAjuste(filtro));
  }
  async certificadosEmitidos(filtro?: FiltroTablero) {
    return terminarCertificados(this.agregadosCertificados(filtro));
  }
  /** Mismos agregados que `sql/consultas/tablero_programa.sql`: primero por persona, luego por entidad. */
  agregadosPrograma(p: ParametrosPrograma): AgregadoPrograma[] {
    const entidades = new Set(p.entidades);
    const personas = new Map<string, FilaEvento[]>();
    for (const x of this.filas.values()) {
      if (!entidades.has(x.entity_id) || Date.parse(x.creado_en) > p.corte) continue;
      const k = `${x.entity_id}\u0000${x.user_id}`;
      personas.set(k, [...(personas.get(k) ?? []), x]);
    }
    const porEntidad = new Map<string, AgregadoPrograma>();
    for (const evs of personas.values()) {
      const entity = evs[0]!.entity_id;
      const a = porEntidad.get(entity) ?? agregadoVacio(entity);
      porEntidad.set(entity, a);
      const t = (x: FilaEvento) => Date.parse(x.creado_en);
      const de = (tipo: FilaEvento['tipo'], desde = -Infinity, inclusivo = false) =>
        evs.filter((x) => x.tipo === tipo && (inclusivo ? t(x) >= desde : t(x) > desde));

      const acceso = de('acceso_activado').length > 0;
      const sesiones30 = de('sesion_iniciada', p.desde30);
      const sesiones = distintos(sesiones30.map((x) => x.sesion_id));
      const semanas = distintos(sesiones30.map((x) => lunesBogota(t(x))));
      if (acceso) {
        a.con_acceso += 1;
        if (sesiones > 0) a.activos += 1;
        if (semanas >= 2) a.recurrentes += 1;
        a.sesiones_30d += sesiones;
        for (const h of SKILLS) {
          // Último nivel: mayor (creado_en, evento_id), como argMax con tupla en ClickHouse.
          const ultimo = evs
            .filter((x) => x.tipo === 'nivel_subido' && x.habilidad === h)
            .sort((x, y) => t(x) - t(y) || (x.evento_id < y.evento_id ? -1 : x.evento_id > y.evento_id ? 1 : 0))
            .at(-1);
          const n = (ultimo?.nivel ?? 1) as 1 | 2 | 3;
          a[`${h}_${n}`] += 1;
        }
      }
      const calificadas = de('sesion_calificada', p.inicio, true);
      a.suma_satisfaccion += calificadas.reduce((s, x) => s + (x.puntaje ?? 0), 0);
      a.n_satisfaccion += calificadas.length;
      if (de('certificado_emitido', p.desde12m).length > 0) a.graduados += 1;
      const apoyos = de('apoyo_usado', p.inicio, true);
      a.apoyo_usos += apoyos.length;
      a.apoyo_respondidos += apoyos.filter((x) => x.ayudo !== null).length;
      a.apoyo_si += apoyos.filter((x) => x.ayudo === 3).length;
      const enviados = de('reporte_enviado', p.inicio, true);
      a.reportes_enviados += distintos(enviados.map((x) => x.report_id));
      a.reportes_convertidos += distintos(de('reporte_convertido', p.inicio, true).map((x) => x.report_id));
      a.reportes_riesgo += distintos(enviados.filter((x) => x.riesgo === 1).map((x) => x.report_id));
    }
    return [...porEntidad.values()].sort((x, y) => x.entity_id.localeCompare(y.entity_id));
  }

  async tableroPrograma(opciones: OpcionesTableroPrograma) {
    const { ventanas, parametros } = parametrosPrograma(opciones);
    return terminarPrograma(this.agregadosPrograma(parametros), { opciones, ventanas, fuente: this.modo });
  }

  /** Mismos agregados que `sql/consultas/metricas_reto.sql`. */
  agregadosMetricas(p: ParametrosMetricas): AgregadoMetricas[] {
    return agregarMetricas(this.filas.values(), p);
  }

  async metricasReto(opciones: OpcionesTableroPrograma) {
    const { ventanas, parametros } = parametrosMetricas(opciones);
    return terminarMetricas(this.agregadosMetricas(parametros), { opciones, ventanas, fuente: this.modo });
  }

  async filasDeEntidad(entityId: string): Promise<FilaEvento[]> {
    return this.seleccion({ entityId }).sort((a, b) => a.creado_en.localeCompare(b.creado_en) || a.evento_id.localeCompare(b.evento_id));
  }
  async cerrar(): Promise<void> {}
}
