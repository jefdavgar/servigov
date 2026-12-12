import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowDown, ArrowUp, ArrowUpDown, HeartHandshake, MessageSquareWarning } from 'lucide-react';
import { SKILL_LABEL, SKILL_LEVEL_LABEL, type EntityProgramRow, type ProgramDashboardResponse } from '@servigov/contracts';
import { Badge, Card, Segmented, SelectField } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { useLoad } from '../../lib/useLoad';
import { MetricasReto } from './MetricasReto';

/*
 * Tablero del programa «Cuidadores de la Confianza» (`GET /programa/tablero`). El equipo del
 * programa (admin) ve las 61 entidades frente a la meta anual (10 % graduados vigentes); el
 * enlace ve solo su entidad. Cifras grandes, chips de estado y barras; los números siempre en texto.
 */

const nf = (n: number, digits = 0) => n.toLocaleString('es-CO', { maximumFractionDigits: digits });
const pct = (v: number | null) => (v === null ? '—' : `${nf(v)} %`);
const sat = (v: number | null) => (v === null ? '—' : nf(v, 1));
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

type Estado = EntityProgramRow['estado'];
const ESTADO_LABEL: Record<Estado, string> = { en_meta: 'En meta', en_camino: 'En camino', rezagada: 'Rezagada' };
const ESTADO_TONE = { en_meta: 'ok', en_camino: 'now', rezagada: 'ask' } as const;
const EstadoBadge = ({ estado }: { estado: Estado }) => <Badge tone={ESTADO_TONE[estado]}>{ESTADO_LABEL[estado]}</Badge>;

/** Barra frente a la meta: decorativa; el «x de y» va en texto al lado. */
const GoalBar = ({ value, tone }: { value: number | null; tone: Estado }) => (
  <span className={`goal-bar goal-bar--${tone}`} aria-hidden="true">
    <span className="goal-bar__fill" style={{ width: `${Math.max(0, Math.min(100, value ?? 0))}%` }} />
  </span>
);

type SortKey = 'avance' | 'nombre' | 'acceso' | 'uso' | 'recurrencia' | 'satisfaccion';
const SORT_LABEL: Record<SortKey, string> = {
  avance: 'Avance a la meta',
  nombre: 'Entidad',
  acceso: 'Acceso',
  uso: 'Uso',
  recurrencia: 'Recurrencia',
  satisfaccion: 'Satisfacción',
};
const sortValue = (r: EntityProgramRow, k: SortKey): number | string => {
  switch (k) {
    case 'nombre':
      return r.nombre;
    case 'acceso':
      return r.accesoPct ?? -1;
    case 'uso':
      return r.usoPct ?? -1;
    case 'recurrencia':
      return r.recurrenciaPct ?? -1;
    case 'satisfaccion':
      return r.satisfaccion ?? -1;
    default:
      return r.avanceMetaPct ?? -1;
  }
};

type Filter = 'todas' | Estado;

export function ProgramDashboard({ tabs, scope }: { tabs?: ReactNode; scope: 'programa' | 'entidad' }) {
  const { data, error, loading, reload } = useLoad(() => {
    if (!api.programDashboard) return Promise.reject(new Error('Tablero no disponible'));
    return api.programDashboard();
  }, []);
  const entidad = scope === 'entidad' ? data?.entidades[0]?.nombre : null;
  return (
    <div className="dash-page">
      <PageHeader
        title={scope === 'entidad' ? 'Tablero de tu entidad' : 'Tablero del programa'}
        badge={data?.datosDeEjemplo ? <Badge tone="lock">Datos de ejemplo</Badge> : null}
        subtitle={
          data ? (
            <>
              Cuidadores de la Confianza · {entidad ?? `${data.totales.entidades} entidades`} · corte {shortDate(data.corte)}
            </>
          ) : (
            'Cuidadores de la Confianza'
          )
        }
        actions={tabs}
        docTitle={scope === 'entidad' ? 'Tablero de tu entidad' : 'Tablero del programa'}
      />
      <LoadState loading={loading} error={error} onRetry={reload} />
      {data ? <ProgramBody data={data} scope={scope} /> : null}
    </div>
  );
}

function ProgramBody({ data, scope }: { data: ProgramDashboardResponse; scope: 'programa' | 'entidad' }) {
  const t = data.totales;
  const metaPct = Math.round(data.metaAnual * 100);
  const estadoTotal: Estado = (t.avanceMetaPct ?? 0) >= 100 ? 'en_meta' : (t.avanceMetaPct ?? 0) >= 45 ? 'en_camino' : 'rezagada';
  return (
    <div className="dash-body">
      <div className="kpis kpis--program">
        <Card className="kpi kpi--goal">
          <p className="sg-t-xs sg-muted">Graduados vigentes · meta {data.anio}</p>
          <span className="kpi__goal">
            <b className="kpi__n kpi__n--t sg-num">{nf(t.graduadosVigentes)}</b>
            <span className="sg-t-s sg-muted">de {nf(t.meta)}</span>
          </span>
          <GoalBar value={t.avanceMetaPct} tone={estadoTotal} />
          <span className="sg-t-xs sg-muted">
            {pct(t.avanceMetaPct)} de la meta · {metaPct} % de {nf(t.servidores)} servidores
          </span>
        </Card>
        <Kpi label="Acceso" value={pct(t.accesoPct)} note="activaron su cuenta" />
        <Kpi label="Uso" value={pct(t.usoPct)} note="con sesión en 30 días" />
        <Kpi label="Recurrencia" value={pct(t.recurrenciaPct)} note="volvieron 2+ semanas" />
        <Kpi label="Satisfacción" value={sat(t.satisfaccion)} unit="/ 5" note="por sesión" />
      </div>

      <MetricasReto scope={scope} />

      <EntitiesTable rows={data.entidades} single={scope === 'entidad'} />

      <div className="dash-grid">
        <SkillsCard habilidades={data.habilidades} />
        <div className="stack-section">
          <Card as="section" className="stack-card" aria-labelledby="prog-apoyo">
            <h2 id="prog-apoyo" className="sg-t-m row-center">
              <HeartHandshake size={20} aria-hidden="true" /> Apoyo en vivo
            </h2>
            <dl className="dash-facts dash-facts--row">
              <div>
                <dt>Usos</dt>
                <dd>
                  <b className="sg-num">{nf(data.apoyoEnVivo.usos)}</b>
                </dd>
              </div>
              <div>
                <dt>Le sirvió</dt>
                <dd>
                  <b className="sg-num">{pct(data.apoyoEnVivo.ayudoPct)}</b>
                </dd>
              </div>
            </dl>
            <p className="sg-t-xs sg-muted">Solo se cuenta el uso, nunca lo que pasó.</p>
          </Card>
          <Card as="section" className="stack-card" aria-labelledby="prog-reportes">
            <h2 id="prog-reportes" className="sg-t-m row-center">
              <MessageSquareWarning size={20} aria-hidden="true" /> Reportes
            </h2>
            <dl className="dash-facts dash-facts--row">
              <div>
                <dt>Nuevos</dt>
                <dd>
                  <b className="sg-num">{nf(data.reportes.nuevos)}</b>
                </dd>
              </div>
              <div>
                <dt>Con riesgo</dt>
                <dd>
                  <b className={`sg-num${data.reportes.conRiesgo > 0 ? ' text-risk' : ''}`}>{nf(data.reportes.conRiesgo)}</b>
                </dd>
              </div>
              <div>
                <dt>En caso</dt>
                <dd>
                  <b className="sg-num">{nf(data.reportes.convertidosEnCaso)}</b>
                </dd>
              </div>
            </dl>
            {scope === 'programa' ? (
              <Link to="/admin/reportes" className="link-strong">
                Ir a la bandeja de reportes
              </Link>
            ) : null}
          </Card>
        </div>
      </div>
    </div>
  );
}

const Kpi = ({ label, value, unit, note }: { label: string; value: string; unit?: string; note: string }) => (
  <Card className="kpi">
    <p className="sg-t-xs sg-muted">{label}</p>
    <b className="kpi__n sg-num">
      {value}
      {unit ? <span className="kpi__unit"> {unit}</span> : null}
    </b>
    <span className="sg-t-xs sg-muted">{note}</span>
  </Card>
);

function EntitiesTable({ rows, single }: { rows: EntityProgramRow[]; single: boolean }) {
  const [filter, setFilter] = useState<Filter>('todas');
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'avance', dir: 'asc' });
  const count = (e: Estado) => rows.filter((r) => r.estado === e).length;
  const filters: Array<{ value: Filter; label: string }> = [
    { value: 'todas', label: `Todas · ${rows.length}` },
    { value: 'rezagada', label: `Rezagadas · ${count('rezagada')}` },
    { value: 'en_camino', label: `En camino · ${count('en_camino')}` },
    { value: 'en_meta', label: `En meta · ${count('en_meta')}` },
  ];
  const shown = useMemo(() => {
    const out = rows.filter((r) => filter === 'todas' || r.estado === filter);
    const sign = sort.dir === 'asc' ? 1 : -1;
    return out.sort((a, b) => {
      const va = sortValue(a, sort.key);
      const vb = sortValue(b, sort.key);
      const c = typeof va === 'string' ? va.localeCompare(vb as string, 'es') : va - (vb as number);
      return sign * c || a.nombre.localeCompare(b.nombre, 'es');
    });
  }, [rows, filter, sort]);

  const toggle = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'nombre' || key === 'avance' ? 'asc' : 'desc' }));

  // Función (no componente): así el botón no se vuelve a montar y conserva el foco al ordenar.
  const th = (k: SortKey, className?: string) => {
    const on = sort.key === k;
    const Icon = !on ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
    return (
      <th key={k} scope="col" className={className} aria-sort={single ? undefined : on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
        {single ? (
          SORT_LABEL[k]
        ) : (
          <button type="button" className="sort-btn" onClick={() => toggle(k)}>
            {SORT_LABEL[k]}
            <Icon size={14} aria-hidden="true" />
          </button>
        )}
      </th>
    );
  };

  return (
    <Card as="section" className="table-card" aria-labelledby="prog-entidades">
      <div className="table-card__bar">
        <h2 id="prog-entidades" className="sg-t-m">
          {single ? 'Tu entidad' : 'Entidades'}
        </h2>
        {single ? null : (
          <div className="prog-controls">
            <Segmented label="Filtrar por estado" variant="chips" options={filters} value={filter} onChange={setFilter} />
            <SelectField
              className="only-mobile"
              label="Ordenar por"
              options={(Object.keys(SORT_LABEL) as SortKey[]).map((value) => ({ value, label: SORT_LABEL[value] }))}
              value={sort.key}
              onChange={(e) => toggle(e.target.value as SortKey)}
            />
          </div>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="table-empty sg-muted">Ninguna entidad con ese estado.</p>
      ) : (
        <table className="rtable prog-table">
          <caption className="sg-sr-only">
            {single ? 'Tu entidad frente a la meta' : 'Entidades frente a la meta anual'}
            {single ? '' : `, ordenadas por ${SORT_LABEL[sort.key].toLowerCase()}`}
          </caption>
          <thead>
            <tr>
              {th('nombre')}
              <th scope="col">Estado</th>
              {th('avance', 'prog-table__goal')}
              {th('acceso')}
              {th('uso')}
              {th('recurrencia')}
              {th('satisfaccion')}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.entityId}>
                <th scope="row">
                  <b className="text-strong">{r.nombre}</b>
                  <span className="sg-t-xs sg-muted prog-table__sub"> {nf(r.servidores)} servidores</span>
                </th>
                <td className="prog-table__state">
                  <EstadoBadge estado={r.estado} />
                </td>
                <td data-label="Graduados" className="prog-table__goal">
                  <span className="sg-num">
                    {r.graduadosVigentes} de {r.meta}
                  </span>
                  <GoalBar value={r.avanceMetaPct} tone={r.estado} />
                </td>
                <td data-label="Acceso" className="sg-num">
                  {pct(r.accesoPct)}
                </td>
                <td data-label="Uso" className="sg-num">
                  {pct(r.usoPct)}
                </td>
                <td data-label="Recurrencia" className="sg-num">
                  {pct(r.recurrenciaPct)}
                </td>
                <td data-label="Satisfacción" className="sg-num">
                  {sat(r.satisfaccion)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function SkillsCard({ habilidades }: { habilidades: ProgramDashboardResponse['habilidades'] }) {
  return (
    <Card as="section" className="stack-card" aria-labelledby="prog-habilidades">
      <div className="dash-head">
        <h2 id="prog-habilidades" className="sg-t-m">
          Habilidades por nivel
        </h2>
        <ul className="skill-legend" aria-label="Niveles">
          {([1, 2, 3] as const).map((n) => (
            <li key={n}>
              <span className={`skill-dot skill-dot--${n}`} aria-hidden="true" />
              {SKILL_LEVEL_LABEL[n]}
            </li>
          ))}
        </ul>
      </div>
      <ul className="skill-rows">
        {habilidades.map((h) => {
          const total = Math.max(1, h.porNivel[0] + h.porNivel[1] + h.porNivel[2]);
          return (
            <li key={h.habilidad}>
              <span className="skill-rows__label">{SKILL_LABEL[h.habilidad]}</span>
              <span className="skill-rows__n sg-num">{pct(h.dominioPromedio)}</span>
              <span className="skill-stack" aria-hidden="true">
                {h.porNivel.map((n, i) => (
                  <span key={i} className={`skill-stack__seg skill-dot--${i + 1}`} style={{ width: `${(100 * n) / total}%` }} />
                ))}
              </span>
              <span className="sg-t-xs sg-muted skill-rows__meta">
                {h.porNivel.map((n, i) => `${SKILL_LEVEL_LABEL[(i + 1) as 1 | 2 | 3]} ${nf(n)}`).join(' · ')} · dominio promedio
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
