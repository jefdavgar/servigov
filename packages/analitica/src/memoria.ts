import { CRITERIA } from '@servigov/contracts';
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
  async filasDeEntidad(entityId: string): Promise<FilaEvento[]> {
    return this.seleccion({ entityId }).sort((a, b) => a.creado_en.localeCompare(b.creado_en) || a.evento_id.localeCompare(b.evento_id));
  }
  async cerrar(): Promise<void> {}
}
