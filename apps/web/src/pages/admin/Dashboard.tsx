import type { ReactNode } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import type { AdminDashboardResponse } from '@servigov/contracts';
import { Badge, Card } from '@servigov/ui';
import { api, apiMode } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { CRITERION_LABEL } from '../../lib/format';
import { sampleLearnerRoute } from '../../lib/entityRoute';
import { isMissingEndpoint, useLoad } from '../../lib/useLoad';
import { useSession } from '../../session';
import { ProgramDashboard } from './ProgramDashboard';

/*
 * D11 · Tablero del líder: las 5 consultas de la analítica (`GET /admin/dashboard`), solo de
 * la entidad de la sesión. Barras y números simples con tokens (sin librería de gráficas).
 * Todo lo que es nota sale de lo validado por una persona; el diagnóstico nunca aparece.
 */

interface Loaded {
  tablero: AdminDashboardResponse;
  /** Nombre de cada ruta (la analítica solo trae ids). */
  nombres: Map<string, string>;
}

async function loadDashboard(): Promise<Loaded> {
  if (!api.adminDashboard) throw new Error('Tablero no disponible');
  const tablero = await api.adminDashboard();
  const nombres = new Map<string, string>();
  for (const { routeId } of tablero.avancePorRuta) {
    try {
      nombres.set(routeId, (await api.adminGetRoute(routeId)).ruta.nombre);
    } catch (e) {
      if (!isMissingEndpoint(e)) continue;
      const sample = await sampleLearnerRoute();
      if (sample) nombres.set(sample.ruta.id, sample.ruta.nombre);
      break;
    }
  }
  return { tablero, nombres };
}

const nf = (n: number, digits = 1) => n.toLocaleString('es-CO', { maximumFractionDigits: digits });
const pct = (ratio: number | null) => (ratio === null ? '—' : `${nf(ratio * 100, 0)} %`);
const minutes = (m: number) => (m >= 120 ? `${nf(m / 60)} h` : `${nf(m, 0)} min`);
const monthName = (mes: string) => {
  const [y, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(y!, (m ?? 1) - 1, 15)).toLocaleDateString('es-CO', { month: 'short', year: 'numeric', timeZone: 'UTC' });
};

/** Barra horizontal decorativa: el número siempre va en texto al lado. */
const Bar = ({ value, max = 100, tone = 'ok' }: { value: number; max?: number; tone?: 'ok' | 'warn' | 'blue' }) => (
  <span className={`dash-bar dash-bar--${tone}`} aria-hidden="true">
    <span className="dash-bar__fill" style={{ width: `${Math.max(0, Math.min(100, (100 * value) / Math.max(1, max)))}%` }} />
  </span>
);

/**
 * `/admin`: el equipo del programa (admin) ve el tablero del programa y, en otra pestaña, el de
 * aprendizaje; el enlace ve el de su entidad; la mentora, el de aprendizaje; contenido va a su bandeja.
 */
export function DashboardPage() {
  const { user } = useSession();
  const [params] = useSearchParams();
  const rol = user?.rol ?? 'admin';
  if (rol === 'contenido') return <Navigate to="/admin/reportes" replace />;
  if (rol === 'enlace') return <ProgramDashboard scope="entidad" />;
  if (rol !== 'admin') return <LearningDashboard />;
  const vista = params.get('vista') === 'aprendizaje' ? 'aprendizaje' : 'programa';
  const tabs = <ViewTabs current={vista} />;
  return vista === 'programa' ? <ProgramDashboard scope="programa" tabs={tabs} /> : <LearningDashboard tabs={tabs} />;
}

/** Pestañas del tablero como enlaces (cada vista tiene su dirección). */
function ViewTabs({ current }: { current: 'programa' | 'aprendizaje' }) {
  const tabs = [
    { id: 'programa', href: '/admin', label: 'Programa' },
    { id: 'aprendizaje', href: '/admin?vista=aprendizaje', label: 'Aprendizaje' },
  ] as const;
  return (
    <nav aria-label="Vistas del tablero" className="sg-seg sg-seg--tabs view-tabs">
      {tabs.map((t) => (
        <Link key={t.id} to={t.href} className={`sg-seg__opt${current === t.id ? ' sg-seg__opt--on' : ''}`} aria-current={current === t.id ? 'page' : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

function LearningDashboard({ tabs }: { tabs?: ReactNode }) {
  const { data, error, loading, reload } = useLoad(loadDashboard, []);
  return (
    <div className="dash-page">
      <PageHeader
        title="Tablero de aprendizaje"
        badge={apiMode === 'mock' ? <Badge tone="lock">Datos de ejemplo</Badge> : null}
        subtitle="Avance de tu entidad con notas validadas por una persona. Solo promedios, nunca respuestas individuales."
        actions={tabs}
        docTitle="Tablero del líder"
      />
      <LoadState loading={loading} error={error} onRetry={reload} />
      {data ? <DashboardBody data={data} /> : null}
    </div>
  );
}

function DashboardBody({ data }: { data: Loaded }) {
  const { tablero, nombres } = data;
  const sum = (f: (r: AdminDashboardResponse['avancePorRuta'][number]) => number) => tablero.avancePorRuta.reduce((n, r) => n + f(r), 0);
  const inscritos = sum((r) => r.inscritos);
  const enviadas = sum((r) => r.practicasEnviadas);
  const validadas = sum((r) => r.practicasValidadas);
  const certificados = sum((r) => r.certificados);
  const tiempo = tablero.tiempoHastaValidacion[0] ?? null;
  const ajuste = tablero.tasaDeAjuste[0] ?? null;
  const criterios = tablero.criteriosDebiles;
  const conDatos = criterios.filter((c) => c.promedioMentora !== null);
  const masDebil = conDatos[0] ?? null;
  const meses = tablero.certificadosEmitidos.reduce((m, c) => m.set(c.mes, (m.get(c.mes) ?? 0) + c.certificados), new Map<string, number>());
  const maxMes = Math.max(1, ...meses.values());

  return (
    <div className="dash-body">
      <div className="kpis">
        <Card className="kpi">
          <p className="sg-t-xs sg-muted">Servidores inscritos</p>
          <b className="kpi__n sg-num">{nf(inscritos, 0)}</b>
          <span className="sg-t-xs sg-muted">en {tablero.avancePorRuta.length === 1 ? '1 ruta' : `${tablero.avancePorRuta.length} rutas`}</span>
        </Card>
        <Card className="kpi">
          <p className="sg-t-xs sg-muted">Prácticas validadas</p>
          <b className="kpi__n kpi__n--t sg-num">{nf(validadas, 0)}</b>
          <span className="sg-t-xs sg-muted">de {nf(enviadas, 0)} enviadas</span>
        </Card>
        <Card className="kpi">
          <p className="sg-t-xs sg-muted">Certificados emitidos</p>
          <b className="kpi__n sg-num">{nf(certificados, 0)}</b>
          <span className="sg-t-xs sg-muted">{inscritos > 0 ? `${pct(certificados / inscritos)} de los inscritos` : 'sin inscritos aún'}</span>
        </Card>
        <Card className="kpi">
          <p className="sg-t-xs sg-muted">Hasta la validación</p>
          <b className="kpi__n kpi__n--a sg-num">{tiempo ? minutes(tiempo.medianaMinutos) : '—'}</b>
          <span className="sg-t-xs sg-muted">{tiempo ? 'mediana, de la propuesta a la mentora' : 'sin revisiones aún'}</span>
        </Card>
      </div>

      <div className="dash-grid">
        <Card as="section" className="stack-card" aria-labelledby="dash-criterios">
          <div className="dash-head">
            <h2 id="dash-criterios" className="sg-t-m">
              Criterios más débiles
            </h2>
            <Badge tone="ok">Nota de la mentora</Badge>
          </div>
          <p className="sg-t-s sg-muted">Promedio 0–100 de la nota validada por la mentora en cada criterio. La propuesta de la IA no cuenta.</p>
          {conDatos.length === 0 ? (
            <p className="sg-muted">Aún no hay prácticas validadas por una persona.</p>
          ) : (
            <ul className="dash-bars">
              {criterios.map((c) => (
                <li key={c.criterio}>
                  <span className="dash-bars__label">
                    {CRITERION_LABEL[c.criterio]}
                    {c === masDebil ? <Badge tone="ask">Más débil</Badge> : null}
                  </span>
                  {c.promedioMentora === null ? (
                    <span className="sg-t-s sg-muted dash-bars__nodata">Sin datos</span>
                  ) : (
                    <>
                      <Bar value={c.promedioMentora} tone={c === masDebil ? 'warn' : 'ok'} />
                      <span className="dash-bars__n sg-num">{nf(c.promedioMentora)}</span>
                    </>
                  )}
                  <span className="sg-t-xs sg-muted dash-bars__meta">
                    {c.revisiones === 1 ? '1 revisión' : `${c.revisiones} revisiones`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {masDebil ? (
            <Card tone="ai" className="dash-tip">
              <b>Para la próxima sesión</b>
              <span className="sg-t-s">
                {CRITERION_LABEL[masDebil.criterio]} es el criterio con la nota más baja según las mentoras. Conviene reforzarlo con el equipo.
              </span>
            </Card>
          ) : null}
        </Card>

        <Card as="section" className="stack-card" aria-labelledby="dash-revision">
          <h2 id="dash-revision" className="sg-t-m">
            Revisión humana
          </h2>
          <p className="sg-t-s sg-muted">Cuánto cambia la mentora la propuesta de la IA y cuánto tarda en validar.</p>
          {ajuste && ajuste.revisiones + ajuste.sinPropuesta > 0 ? (
            <dl className="dash-facts">
              <div>
                <dt>Ajustadas por la mentora</dt>
                <dd>
                  <b className="sg-num">{pct(ajuste.tasaAjuste)}</b>
                  <span className="sg-t-xs sg-muted">
                    {' '}
                    {ajuste.ajustadas} de {ajuste.revisiones}
                  </span>
                  {ajuste.tasaAjuste !== null ? <Bar value={ajuste.tasaAjuste * 100} tone="blue" /> : null}
                </dd>
              </div>
              <div>
                <dt>Cambio promedio de la nota</dt>
                <dd>
                  <b className="sg-num">{ajuste.deltaPromedio === null ? '—' : `${ajuste.deltaPromedio > 0 ? '+' : ''}${nf(ajuste.deltaPromedio)} pts`}</b>
                  <span className="sg-t-xs sg-muted"> {ajuste.deltaPromedio !== null && ajuste.deltaPromedio < 0 ? 'la IA puntuó de más' : 'mentora frente a la IA'}</span>
                </dd>
              </div>
              <div>
                <dt>Sin propuesta de la IA</dt>
                <dd>
                  <b className="sg-num">{ajuste.sinPropuesta}</b>
                  <span className="sg-t-xs sg-muted"> la mentora calificó sola</span>
                </dd>
              </div>
              {tiempo ? (
                <div>
                  <dt>Tiempo hasta validar</dt>
                  <dd>
                    <b className="sg-num">{minutes(tiempo.promedioMinutos)}</b>
                    <span className="sg-t-xs sg-muted"> promedio · máximo {minutes(tiempo.maximoMinutos)}</span>
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : (
            <p className="sg-muted">Aún no hay revisiones.</p>
          )}
          <Link to="/admin/revision" className="link-strong">
            Ir a la revisión humana
          </Link>
        </Card>
      </div>

      <Card as="section" className="table-card" aria-labelledby="dash-rutas">
        <div className="table-card__bar">
          <h2 id="dash-rutas" className="sg-t-m">
            Avance por ruta
          </h2>
        </div>
        {tablero.avancePorRuta.length === 0 ? (
          <p className="table-empty sg-muted">Aún no hay servidores inscritos.</p>
        ) : (
          <table className="rtable">
            <caption className="sg-sr-only">Avance por ruta</caption>
            <thead>
              <tr>
                <th scope="col">Ruta</th>
                <th scope="col">Inscritos</th>
                <th scope="col">Lecciones</th>
                <th scope="col">Prácticas validadas</th>
                <th scope="col">Certificados</th>
              </tr>
            </thead>
            <tbody>
              {tablero.avancePorRuta.map((r) => (
                <tr key={r.routeId}>
                  <th scope="row">
                    <b className="text-strong">{nombres.get(r.routeId) ?? 'Ruta de la entidad'}</b>
                  </th>
                  <td data-label="Inscritos" className="sg-num">
                    {r.inscritos}
                  </td>
                  <td data-label="Lecciones" className="sg-num">
                    {r.leccionesCompletadas}
                  </td>
                  <td data-label="Prácticas validadas" className="sg-num">
                    {r.practicasValidadas} de {r.practicasEnviadas} · {r.servidoresConValidacion} {r.servidoresConValidacion === 1 ? 'servidor' : 'servidores'}
                  </td>
                  <td data-label="Certificados" className="dash-cell-bar">
                    <span className="sg-num">
                      {r.certificados} · {pct(r.avanceCertificacion)}
                    </span>
                    <Bar value={(r.avanceCertificacion ?? 0) * 100} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card as="section" className="stack-card" aria-labelledby="dash-meses">
        <h2 id="dash-meses" className="sg-t-m">
          Certificados por mes
        </h2>
        {meses.size === 0 ? (
          <p className="sg-muted">Aún no hay certificados emitidos.</p>
        ) : (
          <ul className="dash-bars">
            {[...meses.entries()].map(([mes, n]) => (
              <li key={mes}>
                <span className="dash-bars__label">{monthName(mes)}</span>
                <Bar value={n} max={maxMes} tone="blue" />
                <span className="dash-bars__n sg-num">{n}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="sg-t-xs sg-muted">Fuente: {tablero.fuente === 'clickhouse' ? 'ClickHouse' : 'consultas en memoria'} · copia de solo lectura.</p>
      </Card>
    </div>
  );
}
