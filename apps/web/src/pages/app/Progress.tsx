import { Link } from 'react-router';
import { Award, BookOpen, Flag, MessagesSquare, TrendingUp } from 'lucide-react';
import type { MyAttemptsResponse, MyRouteResponse } from '@servigov/contracts';
import { AiTag, buttonClass, Card, ProgressBar, SofiaAvatar } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { useLoad } from '../../lib/useLoad';

/*
 * M23/D10 · Mi avance. Solo cuenta lo que validó una persona: la propuesta de la IA no suma.
 * Sin racha ni XP (no están en la API).
 */

type Intento = MyAttemptsResponse['intentos'][number];
const DAYS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

/** Semana en curso de lunes a domingo, como el tablero (L-M-M-J-V-S-D). */
function week(intentos: Intento[], now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, k) => {
    const d = new Date(start);
    d.setDate(start.getDate() + k);
    const n = intentos.filter((i) => new Date(i.creadoEn).toDateString() === d.toDateString()).length;
    return { label: DAYS[d.getDay()]!, n, iso: d.toISOString() };
  });
}

export function ProgressPage() {
  const { data, error, loading, reload } = useLoad(() => Promise.all([api.myRoute(), api.myAttempts ? api.myAttempts() : Promise.resolve({ intentos: [] })]), []);
  if (!data) return <LoadState loading={loading} error={error} onRetry={reload} level={1} />;
  return <ProgressView route={data[0]} intentos={data[1].intentos} />;
}

function ProgressView({ route, intentos }: { route: MyRouteResponse; intentos: Intento[] }) {
  const validados = intentos.filter((i) => i.validado && i.totalFinal !== null).sort((a, b) => Date.parse(a.creadoEn) - Date.parse(b.creadoEn));
  const clases = route.unidades.flatMap((u) => u.lecciones).filter((l) => l.tipo === 'clase' && l.estado === 'hecha').length;
  const bars = week(intentos);
  const max = Math.max(1, ...bars.map((b) => b.n));
  const first = validados[0];
  const last = validados.at(-1);
  const mejora = first && last && validados.length > 1 ? last.totalFinal! - first.totalFinal! : null;
  const next = route.siguientePaso;
  const unidades = route.unidades.filter((u) => u.estado !== 'saltada');
  const logradas = unidades.filter((u) => u.estado === 'hecha').length;

  return (
    <div className="progress-page">
      <PageHeader title="Mi avance" subtitle="Solo cuenta lo que validó tu mentora." />
      <ul className="stat-row" aria-label="Resumen">
        <li className="stat">
          <MessagesSquare size={22} aria-hidden="true" />
          <b className="sg-num">{intentos.length}</b>
          <span className="sg-t-s sg-muted">Prácticas</span>
        </li>
        <li className="stat">
          <BookOpen size={22} aria-hidden="true" />
          <b className="sg-num">{clases}</b>
          <span className="sg-t-s sg-muted">Clases con Sofía</span>
        </li>
        <li className="stat">
          <Award size={22} aria-hidden="true" />
          <b className="sg-num">{validados.length}</b>
          <span className="sg-t-s sg-muted">Validadas</span>
        </li>
        <li className="stat">
          <Flag size={22} aria-hidden="true" />
          <b className="sg-num">
            {logradas} de {unidades.length}
          </b>
          <span className="sg-t-s sg-muted">Unidades logradas</span>
        </li>
      </ul>
      <div className="progress-grid">
        <Card className="stack-card">
          <h2 className="sg-t-m">Competencias</h2>
          {unidades.map((u) => {
            const hechas = u.lecciones.filter((l) => l.estado === 'hecha').length;
            return (
              <ProgressBar
                key={u.unidad.id}
                label={u.unidad.titulo}
                value={u.estado === 'hecha' ? 100 : Math.round((100 * hechas) / Math.max(1, u.lecciones.length))}
                tone={u.estado === 'hecha' ? 'ok' : 'blue'}
              />
            );
          })}
          <p className="sg-t-s sg-muted">Una unidad se logra cuando tu mentora valida una práctica con {route.ruta.umbral} o más.</p>
        </Card>
        <div className="progress-side">
          <Card className="stack-card">
            <h2 className="sg-t-m">Esta semana</h2>
            <ol className="week" aria-label="Prácticas por día, de lunes a domingo">
              {bars.map((b) => (
                <li key={b.iso} aria-label={`${b.n} prácticas`}>
                  <span className="week__bar" style={{ height: `${(100 * b.n) / max}%` }} data-n={b.n} />
                  <span className="sg-t-xs sg-muted" aria-hidden="true">
                    {b.label}
                  </span>
                </li>
              ))}
            </ol>
          </Card>
          <Card className="stack-card">
            <h2 className="sg-t-m row-center">
              <TrendingUp size={20} aria-hidden="true" /> Lo que más mejoró
            </h2>
            {mejora !== null ? (
              <p>
                De tu primera a tu última práctica validada pasaste de <b className="sg-num">{first!.totalFinal}</b> a{' '}
                <b className="sg-num">{last!.totalFinal}</b> ({mejora >= 0 ? '+' : ''}
                {mejora}). Validó {last!.validadoPor?.nombre ?? 'tu mentora'}.
              </p>
            ) : (
              <p className="sg-muted">Cuando tu mentora valide dos prácticas verás aquí cuánto mejoraste.</p>
            )}
          </Card>
          <Card tone="ai" className="row-card">
            <SofiaAvatar size={40} decorative />
            <div className="stack-tight">
              <b className="row-center">
                Sofía <AiTag />
              </b>
              <p className="sg-t-s">{next ? `Mañana: ${next.titulo}. Son unos minutos.` : 'Ya terminaste tu ruta. ¡Bien hecho!'}</p>
            </div>
          </Card>
          <Link to="/app" className={buttonClass({ block: true })}>
            Volver a mi ruta
          </Link>
        </div>
      </div>
    </div>
  );
}
