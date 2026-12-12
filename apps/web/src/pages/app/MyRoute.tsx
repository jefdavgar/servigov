import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { BookOpenCheck, CalendarCheck, CalendarDays, Check, ChevronDown, ChevronRight, ClipboardList, Compass, HeartHandshake, Inbox, Lock, MessageSquareWarning, MessagesSquare, Mic, Play, PlayCircle, Star, Video } from 'lucide-react';
import { DOMINIO_UMBRAL, SKILL_LABEL, SKILL_LEVEL_LABEL, SKILLS, type LessonType, type MyProgressResponse, type MyRouteResponse, type Skill } from '@servigov/contracts';
import { SofiaAvatar, Badge, buttonClass, Card, ProgressBar, type ListRowKind } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { cargarProgreso, conRepaso, InsigniaCard, ProgresoChips, RachaCard, RepasoHoy } from '../../components/Programa';
import { firstName } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';
import { useSession } from '../../session';

export const KIND: Record<LessonType, ListRowKind> = { video: 'video', clase: 'clase', quiz: 'quiz', practica: 'voz' };
export const KIND_ICON: Record<LessonType, React.ReactNode> = {
  video: <Video size={22} />,
  clase: <Mic size={22} />,
  quiz: <BookOpenCheck size={22} />,
  practica: <MessagesSquare size={22} />,
};

/** Destino de cada lección: las prácticas abren el contexto del caso. */
export const lessonHref = (l: { id: string; tipo: LessonType }) => (l.tipo === 'practica' ? `/app/practica/${l.id}` : `/app/leccion/${l.id}`);

/** M10 / D03 · Mi ruta: un paso principal. */
export function MyRoutePage() {
  const { user } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.myRoute(), []);
  const name = firstName(user?.nombre ?? 'Laura Gómez');
  // Progreso del programa: no bloquea la ruta; si falla, la ruta se ve igual.
  const [prog, setProg] = useState<MyProgressResponse | null>(null);
  useEffect(() => {
    let alive = true;
    cargarProgreso().then(
      (p) => alive && setProg(p),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="route-page">
      <PageHeader title="Mi ruta" subtitle="Paso a paso, como aprender un idioma, pero para atender mejor." srOnlyOnMobile />
      <LoadState loading={loading} error={error} onRetry={reload} />
      {data ? <RouteBody data={data} name={name} prog={prog} setProg={setProg} /> : null}
    </div>
  );
}

type SetProg = (f: (p: MyProgressResponse | null) => MyProgressResponse | null) => void;

/** Atajos del programa: cuatro mosaicos de un toque (en computador también están en la barra lateral). */
const ATAJOS = [
  { to: '/app/reportar', label: 'Me pasó esto', tono: 'naranja', icon: <MessageSquareWarning size={22} aria-hidden="true" /> },
  { to: '/app/reportes', label: 'Mis reportes', tono: 'azul', icon: <Inbox size={22} aria-hidden="true" /> },
  { to: '/app/actividades', label: 'Actividades', tono: 'verde', icon: <CalendarDays size={22} aria-hidden="true" /> },
  { to: '/app/sesiones', label: 'Mis sesiones', tono: 'azul', icon: <CalendarCheck size={22} aria-hidden="true" /> },
];

const SKILL_ICON: Record<Skill, React.ReactNode> = {
  tecnica: <ClipboardList size={20} aria-hidden="true" />,
  socioemocional: <HeartHandshake size={20} aria-hidden="true" />,
  estrategica: <Compass size={20} aria-hidden="true" />,
};

/** En la pestaña: «Socio\u00ADemocionales» parte en dos líneas en el teléfono. */
const SKILL_TAB: Record<Skill, string> = { tecnica: 'Técnicas', socioemocional: 'Socio\u00ADemocionales', estrategica: 'Estratégicas' };

/** Nombre corto del paso: sin repetir el título de la unidad («Unidad: video corto» → «Video»). */
const PASO_CORTO: Record<LessonType, string> = { video: 'Video', clase: 'Clase', quiz: 'Quiz', practica: 'Práctica' };

type Unidad = MyRouteResponse['unidades'][number];
type Item = { u: Unidad; ui: number };

function RouteBody({ data, name, prog, setProg }: { data: MyRouteResponse; name: string; prog: MyProgressResponse | null; setProg: SetProg }) {
  const current = data.unidades.find((u) => u.estado === 'ahora') ?? data.unidades[data.unidades.length - 1]!;
  const currentIdx = data.unidades.indexOf(current);
  const done = current.lecciones.filter((l) => l.estado === 'hecha').length;
  const total = current.lecciones.length;
  const unitPct = Math.round((100 * done) / Math.max(1, total));
  const next = data.siguientePaso;
  // La API marca una sola lección «ahora»; en prácticas `siguientePaso.id` es el caso, no la lección.
  const nextLesson = data.unidades.flatMap((u) => u.lecciones).find((l) => l.estado === 'ahora');
  const nextHref = !next
    ? '/app'
    : next.tipo === 'certificado'
      ? '/app/certificado'
      : next.tipo === 'practica' && nextLesson
        ? `${lessonHref(nextLesson)}?caso=${encodeURIComponent(next.id)}`
        : nextLesson
          ? lessonHref(nextLesson)
          : '/app/practicar';
  const cta =
    !next ? 'Ver mi avance' : next.tipo === 'certificado' ? 'Ver mi certificado' : nextLesson?.tipo === 'clase' ? 'Entrar a la clase' : nextLesson?.tipo === 'practica' ? 'Empezar la práctica' : 'Empezar la lección';
  const practice = current.lecciones.find((l) => l.tipo === 'practica' && l.estado !== 'hecha' && l.id !== nextLesson?.id);
  const clase = current.lecciones.find((l) => l.tipo === 'clase' && l.estado !== 'bloqueada');

  // Una pestaña por habilidad; abre en la de la unidad en curso. Sin habilidades, un solo camino.
  const conHabilidad = data.unidades.some((u) => u.unidad.habilidad);
  const items: Item[] = data.unidades.map((u, ui) => ({ u, ui }));
  const skillActual = (current.unidad.habilidad as Skill | undefined) ?? SKILLS[0]!;
  const [tab, setTab] = useState<Skill>(skillActual);
  const progresoDe = (skill: Skill) => prog?.habilidades.find((h) => h.habilidad === skill) ?? null;

  return (
    <div className="route-grid">
      <section className="route-main">
        <p className="route-hello">Hola, {name}</p>
        {prog ? <ProgresoChips p={prog} /> : null}

        <article className="route-next" aria-labelledby="next-title">
          <div className="route-next__thumb" aria-hidden="true">
            <span className="route-next__tut">
              <SofiaAvatar size={64} decorative />
            </span>
            <PlayCircle size={56} className="route-next__play" />
          </div>
          <div className="route-next__body">
            <p className="sg-eyebrow route-next-eyebrow">
              Tu siguiente paso{current.unidad.habilidad ? ` · ${SKILL_LABEL[current.unidad.habilidad as Skill]}` : ''}
            </p>
            <h2 id="next-title" className="route-next__title">
              {next ? current.unidad.titulo : 'Terminaste tu ruta'}
            </h2>
            {next ? <PasosUnidad unidad={current} nextId={nextLesson?.id} /> : null}
            <Link to={nextHref} className={buttonClass({ block: true })}>
              {cta}
            </Link>
            {practice && nextLesson?.tipo !== 'practica' ? (
              <p className="sg-t-s sg-muted route-next__luego">
                <MessagesSquare size={16} aria-hidden="true" /> Luego: práctica con un ciudadano
              </p>
            ) : null}
          </div>
        </article>

        {prog?.repasosHoy[0] ? <RepasoHoy repaso={prog.repasosHoy[0]} onHecho={(r) => setProg((p) => p && conRepaso(p, r))} /> : null}
        <nav className="atajos solo-movil" aria-label="Programa">
          {ATAJOS.map((a) => (
            <Link key={a.to} to={a.to} className={`atajo atajo--${a.tono}`}>
              <span className="atajo__ico">{a.icon}</span>
              <span className="atajo__txt">{a.label}</span>
            </Link>
          ))}
        </nav>

        {conHabilidad ? (
          <section className="skills" aria-labelledby="skills-title">
            <h2 id="skills-title" className="sg-t-m skills__title">
              Tu camino
            </h2>
            <div className="skill-tabs" role="tablist" aria-label="Habilidades">
              {SKILLS.map((skill) => {
                const pr = progresoDe(skill);
                const on = tab === skill;
                return (
                  <button
                    key={skill}
                    type="button"
                    role="tab"
                    id={`tab-${skill}`}
                    aria-selected={on}
                    aria-label={`${SKILL_LABEL[skill]}: ${pr ? `${pr.dominio} % de dominio, nivel ${SKILL_LEVEL_LABEL[pr.nivel as 1 | 2 | 3]}` : 'sin avance'}`}
                    aria-controls={`panel-${skill}`}
                    className={`skill-tab skill-tab--${skill}${on ? ' is-on' : ''}`}
                    onClick={() => setTab(skill)}
                  >
                    <span className="skill-tab__ring" style={{ ['--pct' as string]: `${pr?.dominio ?? 0}` }}>
                      {SKILL_ICON[skill]}
                    </span>
                    <span className="skill-tab__label">{SKILL_TAB[skill]}</span>
                    <span className="skill-tab__pct sg-num">{pr ? `${pr.dominio} %` : '—'}</span>
                  </button>
                );
              })}
            </div>
            {SKILLS.map((skill) => (
              <div key={skill} role="tabpanel" id={`panel-${skill}`} aria-labelledby={`tab-${skill}`} hidden={tab !== skill} className="skill-panel">
                <Camino
                  items={items.filter(({ u }) => u.unidad.habilidad === skill)}
                  nivelActual={progresoDe(skill)?.nivel ?? 1}
                  currentIdx={currentIdx}
                  nextHref={nextHref}
                />
              </div>
            ))}
          </section>
        ) : (
          <section className="skills" aria-label="Tu camino">
            <Camino items={items} nivelActual={3} currentIdx={currentIdx} nextHref={nextHref} />
          </section>
        )}
      </section>

      <aside className="route-aside" aria-label="Atajos">
        {clase ? (
          <Link to={lessonHref(clase)} className="sg-card aside-link aside-link--ai">
            <span className="stack-tight">
              <Badge tone="ai">En vivo · 3 min</Badge>
              <b>Clase con Sofía</b>
              <span className="sg-t-s sg-muted">Habla o escribe. Ella te responde con voz.</span>
            </span>
            <ChevronRight size={20} aria-hidden="true" />
          </Link>
        ) : null}
        <Link to="/app/practicar" className="sg-card aside-link">
          <span className="stack-tight">
            <Badge tone="now">Práctica</Badge>
            <b>Caso con una ciudadana</b>
            <span className="sg-t-s sg-muted">{practice ? 'Se abre después de la clase.' : 'Elige cómo practicar.'}</span>
          </span>
          <ChevronRight size={20} aria-hidden="true" />
        </Link>
        <Card className="stack-card">
          <b>Próximo certificado</b>
          <p className="sg-t-s sg-muted">{current.unidad.titulo} · Nivel 1</p>
          <ProgressBar value={unitPct} label="Avance hacia el certificado" hideLabel />
          <p className="sg-t-s sg-num cert-progress">
            {unitPct} % · faltan {total - done} pasos
          </p>
        </Card>
        {prog?.insignia ? <InsigniaCard insignia={prog.insignia} /> : null}
        {prog ? <RachaCard p={prog} /> : null}
        <p className="sg-t-s sg-muted">Contenido de ejemplo. Las unidades y los casos los define el equipo de Cuidadores de la Confianza.</p>
      </aside>
    </div>
  );
}

/** Pasos de la unidad en curso como íconos: hecho (verde), te toca (resaltado), cerrado (gris). */
function PasosUnidad({ unidad, nextId }: { unidad: Unidad; nextId?: string }) {
  return (
    <ol className="pasos" aria-label="Pasos de la unidad">
      {unidad.lecciones.map((l) => {
        const estado = l.estado === 'hecha' ? 'hecho' : l.id === nextId ? 'ahora' : l.estado === 'bloqueada' ? 'cerrado' : 'abierto';
        const txt = estado === 'hecho' ? 'hecho' : estado === 'ahora' ? 'te toca' : estado === 'cerrado' ? 'cerrado' : 'disponible';
        const icono = estado === 'hecho' ? <Check size={18} strokeWidth={3} /> : estado === 'cerrado' ? <Lock size={16} /> : KIND_ICON[l.tipo];
        const cuerpo = (
          <>
            <span className="paso__dot" aria-hidden="true">
              {icono}
            </span>
            <span className="paso__txt">{PASO_CORTO[l.tipo]}</span>
            <span className="sg-sr-only">, {txt}</span>
          </>
        );
        return (
          <li key={l.id} className={`paso paso--${estado}`} aria-current={estado === 'ahora' ? 'step' : undefined}>
            {estado === 'cerrado' ? <span className="paso__in">{cuerpo}</span> : <Link to={lessonHref(l)} className="paso__in">{cuerpo}</Link>}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Camino de una habilidad: un nodo por unidad, en zigzag. Lograda = check verde, en curso = nodo grande
 * con «Empieza aquí», cerrada = candado. Los niveles que aún no se abren van plegados en una sola franja.
 */
function Camino({ items, nivelActual, currentIdx, nextHref }: { items: Item[]; nivelActual: number; currentIdx: number; nextHref: string }) {
  const [todo, setTodo] = useState(false);
  if (items.length === 0) return <p className="sg-t-s sg-muted">Aún sin unidades en tu ruta.</p>;
  // Lo logrado arriba, luego la unidad en curso y al final lo cerrado: el camino se lee de arriba abajo.
  const orden = ({ u, ui }: Item) => (u.estado === 'hecha' ? 0 : ui === currentIdx || u.estado === 'ahora' ? 1 : 2);
  const delNivel = items.filter(({ u }) => (u.unidad.nivel ?? 1) <= nivelActual).sort((x, y) => orden(x) - orden(y) || x.ui - y.ui);
  // Menos scroll: se ven 3 unidades (la última lograda, la de ahora y la siguiente); el resto, con «Ver todo».
  const iAhora = Math.max(0, delNivel.findIndex(({ u, ui }) => u.estado !== 'hecha' && (ui === currentIdx || u.estado === 'ahora')));
  const desde = Math.max(0, Math.min(iAhora - 1, delNivel.length - 3));
  const visibles = todo ? delNivel : delNivel.slice(desde, desde + 3);
  const ocultas = delNivel.length - visibles.length;
  const arriba = items.filter(({ u }) => (u.unidad.nivel ?? 1) > nivelActual);
  const niveles = [...new Set(arriba.map(({ u }) => u.unidad.nivel ?? 1))].sort();
  return (
    <div className="camino">
      <p className="camino__nivel">
        <Star size={14} aria-hidden="true" /> {SKILL_LEVEL_LABEL[Math.min(3, Math.max(1, nivelActual)) as 1 | 2 | 3]}
      </p>
      <ol className="camino__lista">
        {visibles.map(({ u, ui }, i) => {
          const enCurso = ui === currentIdx && u.estado !== 'hecha';
          const estado = u.estado === 'hecha' ? 'hecha' : enCurso || u.estado === 'ahora' ? 'ahora' : 'cerrada';
          const nodo = (
            <>
              {estado === 'ahora' ? <span className="nodo__tip">Empieza aquí</span> : null}
              <span className="nodo__circ" aria-hidden="true">
                {estado === 'hecha' ? <Check size={30} strokeWidth={3} /> : estado === 'ahora' ? <Play size={30} fill="currentColor" /> : <Lock size={24} />}
              </span>
              <span className="nodo__titulo">{u.unidad.titulo}</span>
              {estado === 'hecha' ? <span className="sg-sr-only">Dominada</span> : null}
              {estado === 'cerrada' ? <span className="sg-sr-only">, cerrada</span> : null}
            </>
          );
          return (
            <li key={u.unidad.id} className={`nodo nodo--${estado} nodo--pos${i % 4}`} aria-current={estado === 'ahora' ? 'step' : undefined}>
              {estado === 'ahora' ? (
                <Link to={nextHref} className="nodo__in">
                  {nodo}
                </Link>
              ) : (
                <span className="nodo__in">{nodo}</span>
              )}
            </li>
          );
        })}
      </ol>
      {ocultas > 0 || todo ? (
        <button type="button" className="link-strong link-btn camino__todo" aria-expanded={todo} onClick={() => setTodo((t) => !t)}>
          {todo ? 'Ver menos' : `Ver todo (${ocultas} más)`}
        </button>
      ) : null}
      {niveles.map((n) => {
        const xs = arriba.filter(({ u }) => (u.unidad.nivel ?? 1) === n);
        const previo = SKILL_LEVEL_LABEL[(n - 1) as 1 | 2] ?? '';
        return (
          <details key={n} className="nivel-cerrado">
            <summary>
              <span className="nivel-cerrado__ico" aria-hidden="true">
                <Lock size={20} />
              </span>
              <span className="nivel-cerrado__txt">
                <b>{SKILL_LEVEL_LABEL[n as 1 | 2 | 3]}</b>
                <span className="sg-t-s">
                  {xs.length} unidades · se abre con {DOMINIO_UMBRAL} % de {previo}
                </span>
              </span>
              <ChevronDown size={18} aria-hidden="true" className="nivel-cerrado__chev" />
            </summary>
            <ul className="nivel-cerrado__lista">
              {xs.map(({ u }) => (
                <li key={u.unidad.id} className="sg-t-s">
                  {u.unidad.titulo}
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
