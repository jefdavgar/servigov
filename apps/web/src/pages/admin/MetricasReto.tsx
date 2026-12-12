import { useMemo } from 'react';
import { CalendarClock } from 'lucide-react';
import { RECERT_AVISO_DIAS, type MetricasBloque, type MetricasEntidad, type MetricasRetoResponse } from '@servigov/contracts';
import { Card } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { isMissingEndpoint, useLoad } from '../../lib/useLoad';

/*
 * Métricas del reto bajo el tablero del programa (`GET /programa/metricas`): acceso, uso,
 * recurrencia, satisfacción y recertificación anual. Tarjetas con una cifra y barras para los
 * certificados; los números siempre en texto. Definiciones en docs/metricas-reto.md.
 */

const nf = (n: number, digits = 0) => n.toLocaleString('es-CO', { maximumFractionDigits: digits });
const pct = (v: number | null) => (v === null ? '—' : `${nf(v)} %`);
const num = (v: number | null, digits = 1) => (v === null ? '—' : nf(v, digits));
/** Horas → «5 h» o «2,5 d» (más de 48 h). */
const lapso = (h: number | null) => (h === null ? '—' : h >= 48 ? `${nf(h / 24, 1)} d` : `${nf(h, h < 10 ? 1 : 0)} h`);

export function MetricasReto({ scope }: { scope: 'programa' | 'entidad' }) {
  const { data, error, loading, reload } = useLoad(async () => {
    if (!api.programMetrics) return null;
    return api.programMetrics();
  }, []);
  // Si esta versión de la API aún no trae las métricas, no estorba al resto del tablero.
  if (!loading && !error && !data) return null;
  if (error && isMissingEndpoint(error)) return null;
  return (
    <section className="metricas" aria-labelledby="metricas-reto">
      <h2 id="metricas-reto" className="sg-t-m">
        Métricas del reto
      </h2>
      <LoadState loading={loading} error={error} onRetry={reload} />
      {data ? <Cuerpo data={data} scope={scope} /> : null}
    </section>
  );
}

function Cuerpo({ data, scope }: { data: MetricasRetoResponse; scope: 'programa' | 'entidad' }) {
  const t = data.totales;
  return (
    <>
      <div className="kpis kpis--metricas">
        <Kpi label="Acceso" value={pct(t.acceso.activaronPct)} chips={[`1.ª lección: ${lapso(t.acceso.primeraLeccionHoras)}`, `en 7 d: ${pct(t.acceso.empezaron7dPct)}`]} />
        <Kpi label="Uso semanal" value={pct(t.uso.activos7dPct)} chips={[`mensual: ${pct(t.uso.activos30dPct)}`, `${num(t.uso.leccionesPorSemana)} lecciones/sem`, `${num(t.uso.practicasPorSemana)} prácticas/sem`]} />
        <Kpi label="Recurrencia" value={pct(t.recurrencia.volvioPct)} chips={['volvió a la semana siguiente', `racha 3 sem: ${pct(t.recurrencia.rachaPct)}`]} />
        <Kpi label="Satisfechos (4 o 5)" value={pct(t.satisfaccion.satisfechosPct)} chips={[`promedio ${num(t.satisfaccion.promedio)} / 5`, `${nf(t.satisfaccion.calificaciones)} calificaciones`]} />
      </div>
      <Recertificacion totales={t.recertificacion} entidades={data.entidades} single={scope === 'entidad'} />
    </>
  );
}

const Kpi = ({ label, value, chips }: { label: string; value: string; chips: string[] }) => (
  <Card className="kpi">
    <p className="sg-t-xs sg-muted">{label}</p>
    <b className="kpi__n sg-num">{value}</b>
    <ul className="metricas__chips sg-t-xs sg-muted">
      {chips.map((c) => (
        <li key={c}>{c}</li>
      ))}
    </ul>
  </Card>
);

type Recert = MetricasBloque['recertificacion'];

/** Vigentes sin riesgo, por vencer y vencidos como una sola barra apilada. */
const RecertBar = ({ r }: { r: Recert }) => {
  const sinRiesgo = Math.max(0, r.vigentes - r.porVencer);
  const total = Math.max(1, sinRiesgo + r.porVencer + r.vencidos);
  return (
    <span className="recert-bar" aria-hidden="true">
      <span className="recert-bar__seg recert-bar__seg--ok" style={{ width: `${(100 * sinRiesgo) / total}%` }} />
      <span className="recert-bar__seg recert-bar__seg--soon" style={{ width: `${(100 * r.porVencer) / total}%` }} />
      <span className="recert-bar__seg recert-bar__seg--late" style={{ width: `${(100 * r.vencidos) / total}%` }} />
    </span>
  );
};

const Cifras = ({ r }: { r: Recert }) => (
  <span className="recert-nums sg-t-s">
    <span>
      <b className="sg-num">{nf(r.vigentes - r.porVencer)}</b> vigentes
    </span>
    <span>
      <b className={`sg-num${r.porVencer > 0 ? ' text-soon' : ''}`}>{nf(r.porVencer)}</b> por vencer ({RECERT_AVISO_DIAS} d)
    </span>
    <span>
      <b className={`sg-num${r.vencidos > 0 ? ' text-risk' : ''}`}>{nf(r.vencidos)}</b> vencidos
    </span>
  </span>
);

function Recertificacion({ totales, entidades, single }: { totales: Recert; entidades: MetricasEntidad[]; single: boolean }) {
  // Las entidades que más requieren atención primero (vencidos pesan más que por vencer).
  const atencion = useMemo(
    () =>
      entidades
        .filter((e) => e.recertificacion.porVencer + e.recertificacion.vencidos > 0)
        .sort((a, b) => b.recertificacion.vencidos * 2 + b.recertificacion.porVencer - (a.recertificacion.vencidos * 2 + a.recertificacion.porVencer) || a.nombre.localeCompare(b.nombre, 'es'))
        .slice(0, 8),
    [entidades],
  );
  return (
    <Card as="section" className="stack-card" aria-labelledby="metricas-recert">
      <h2 id="metricas-recert" className="sg-t-m row-center">
        <CalendarClock size={20} aria-hidden="true" /> Recertificación anual
      </h2>
      <RecertBar r={totales} />
      <Cifras r={totales} />
      {single || atencion.length === 0 ? null : (
        <ul className="recert-list" aria-label="Entidades con certificados por vencer o vencidos">
          {atencion.map((e) => (
            <li key={e.entityId}>
              <b className="text-strong recert-list__name">{e.nombre}</b>
              <RecertBar r={e.recertificacion} />
              <Cifras r={e.recertificacion} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
