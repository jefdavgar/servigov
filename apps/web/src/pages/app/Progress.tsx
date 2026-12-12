import { useState } from 'react';
import { Link } from 'react-router';
import { Award, BookOpen, Flag, Flame, MessagesSquare, Sparkles, TrendingUp } from 'lucide-react';
import type { MyAttemptsResponse, MyProgressResponse, MyRouteResponse, XpMotivo } from '@servigov/contracts';
import { AiTag, buttonClass, Card, ProgressBar, SofiaAvatar } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { cargarProgreso, HabilidadHead, InsigniaCard, NivelBarra } from '../../components/Programa';
import { Recordatorio } from '../../components/Recordatorio';
import { relativeDay } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';

/*
 * M23/D10 · Mi avance. Racha, XP y niveles miden práctica (programa «Cuidadores de la
 * Confianza»); la nota que cuenta sigue siendo la que validó una persona.
 */

type Intento = MyAttemptsResponse['intentos'][number];
const DAYS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

const XP_MOTIVO: Record<XpMotivo, string> = {
  leccion_completada: 'Lección',
  quiz_perfecto: 'Preguntas sin error',
  practica_enviada: 'Práctica enviada',
  practica_validada: 'Práctica validada',
  repaso_completado: 'Repaso',
  actividad_asistida: 'Actividad',
  reporte_enviado: 'Reporte',
};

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

/**
 * Días con práctica de las últimas 4 semanas (lunes a sábado; el domingo no cuenta): los días
 * con XP de práctica (lección, práctica, repaso) y hoy si ya practicó. La API no manda el
 * historial completo de días: lo anterior a la XP reciente queda en el número de la racha.
 */
export function calendarioRacha(p: MyProgressResponse, now = new Date()) {
  const key = (d: Date) => d.toDateString();
  const activos = new Set<string>(p.xpReciente.filter((x) => x.motivo !== 'actividad_asistida' && x.motivo !== 'reporte_enviado').map((x) => key(new Date(x.en))));
  if (p.racha.hoyHecho) activos.add(key(now));
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - 21);
  const semanas = Array.from({ length: 4 }, (_, w) =>
    Array.from({ length: 6 }, (_, k) => {
      const d = new Date(start);
      d.setDate(start.getDate() + w * 7 + k);
      return { d, activo: activos.has(key(d)), hoy: key(d) === key(now), futuro: d > now };
    }),
  );
  return semanas;
}

export function ProgressPage() {
  const { data, error, loading, reload } = useLoad(
    () => Promise.all([api.myRoute(), api.myAttempts ? api.myAttempts() : Promise.resolve({ intentos: [] }), cargarProgreso().catch(() => null)]),
    [],
  );
  if (!data) return <LoadState loading={loading} error={error} onRetry={reload} level={1} />;
  return <ProgressView route={data[0]} intentos={data[1].intentos} prog={data[2]} />;
}

function ProgressView({ route, intentos, prog: initial }: { route: MyRouteResponse; intentos: Intento[]; prog: MyProgressResponse | null }) {
  const [prog, setProg] = useState(initial);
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
      <PageHeader title="Mi avance" subtitle="Tu progreso, solo para ti." />
      <ul className="stat-row stat-row--4" aria-label="Resumen">
        {prog ? (
          <>
            <li className="stat stat--racha">
              <Flame size={22} aria-hidden="true" />
              <b className="sg-num">{prog.racha.dias} {prog.racha.dias === 1 ? 'día' : 'días'}</b>
              <span className="sg-t-s sg-muted">Racha actual</span>
            </li>
            <li className="stat">
              <Sparkles size={22} aria-hidden="true" />
              <b className="sg-num">{prog.xp}</b>
              <span className="sg-t-s sg-muted">XP · nivel {prog.nivelGeneral.nivel}</span>
            </li>
          </>
        ) : (
          <>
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
          </>
        )}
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
        <div className="progress-side">
          {prog ? (
            <Card className="stack-card">
              <h2 className="sg-t-m">Habilidades</h2>
              {prog.habilidades.map((h) => (
                <HabilidadHead key={h.habilidad} s={h} />
              ))}
              <div className="nivel-box">
                <b className="nivel-box__t">
                  <Sparkles size={16} aria-hidden="true" /> Nivel {prog.nivelGeneral.nivel}
                </b>
                <NivelBarra p={prog} />
              </div>
              <p className="sg-t-s sg-muted">XP y racha miden práctica. La nota la valida tu mentora.</p>
            </Card>
          ) : (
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
          )}
          {prog?.insignia ? <InsigniaCard insignia={prog.insignia} /> : null}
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
        </div>
        <div className="progress-side">
          {prog ? (
            <>
              <Card className="stack-card">
                <h2 className="sg-t-m">Racha</h2>
                <Calendario p={prog} />
                <p className="sg-t-s sg-muted">Lunes a sábado. El domingo y los festivos no la rompen. Mejor: {prog.racha.mejor}.</p>
              </Card>
              <Card className="stack-card">
                <h2 className="sg-t-m">XP reciente</h2>
                {prog.xpReciente.length ? (
                  <ul className="xp-list">
                    {prog.xpReciente.slice(0, 6).map((x, i) => (
                      <li key={`${x.motivo}-${x.en}-${i}`}>
                        <span>{XP_MOTIVO[x.motivo]}</span>
                        <span className="sg-t-s sg-muted">{relativeDay(x.en)}</span>
                        <b className="sg-num">+{x.xp}</b>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="sg-muted">Aún sin XP.</p>
                )}
              </Card>
              <Recordatorio prefs={prog.recordatorio} onGuardado={(r) => setProg((p) => p && { ...p, recordatorio: r })} />
            </>
          ) : (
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
          )}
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

const DIAS_CAL = ['L', 'M', 'M', 'J', 'V', 'S'];

function Calendario({ p }: { p: MyProgressResponse }) {
  const semanas = calendarioRacha(p);
  return (
    <div className="cal" role="group" aria-label="Días con práctica de las últimas 4 semanas">
      <div className="cal__row cal__row--head" aria-hidden="true">
        {DIAS_CAL.map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>
      {semanas.map((s, w) => (
        <ul key={w} className="cal__row">
          {s.map(({ d, activo, hoy, futuro }) => (
            <li
              key={d.toISOString()}
              className={`cal__day${activo ? ' cal__day--on' : ''}${hoy ? ' cal__day--hoy' : ''}${futuro ? ' cal__day--fut' : ''}`}
              aria-label={`${d.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'short' })}${activo ? ': con práctica' : ''}${hoy ? ' (hoy)' : ''}`}
            >
              <span aria-hidden="true" className="sg-num">
                {activo ? <Flame size={14} /> : d.getDate()}
              </span>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}
