import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Award, BookOpenCheck, CalendarDays, CheckCircle2, ChevronRight, Inbox, Lock, MessageSquareWarning, MessagesSquare, Mic, PlayCircle, Video } from 'lucide-react';
import { DOMINIO_UMBRAL, SKILL_LABEL, SKILL_LEVEL_LABEL, SKILLS, type LessonType, type MyProgressResponse, type MyRouteResponse, type Skill } from '@servigov/contracts';
import { SofiaAvatar, Badge, buttonClass, Card, ListRow, ProgressBar, type ListRowKind } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { cargarProgreso, conRepaso, HabilidadHead, InsigniaCard, ProgresoChips, RachaCard, RepasoHoy } from '../../components/Programa';
import { firstName } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';
import { useSession } from '../../session';

type Lesson = MyRouteResponse['unidades'][number]['lecciones'][number];

export const KIND: Record<LessonType, ListRowKind> = { video: 'video', clase: 'clase', quiz: 'quiz', practica: 'voz' };
export const KIND_ICON: Record<LessonType, React.ReactNode> = {
  video: <Video size={22} />,
  clase: <Mic size={22} />,
  quiz: <BookOpenCheck size={22} />,
  practica: <MessagesSquare size={22} />,
};

const SUBTITLE: Record<LessonType, string> = {
  video: 'Video con pausa',
  clase: 'Clase con Sofía',
  quiz: 'Preguntas en el chat',
  practica: 'Práctica con un ciudadano simulado',
};

/** Destino de cada lección: las prácticas abren el contexto del caso. */
export const lessonHref = (l: { id: string; tipo: LessonType }) => (l.tipo === 'practica' ? `/app/practica/${l.id}` : `/app/leccion/${l.id}`);

const lessonState = (l: Lesson, isNext: boolean) =>
  l.estado === 'hecha' ? `${SUBTITLE[l.tipo]} · completada` : l.estado === 'bloqueada' ? 'Se abre al terminar el paso anterior' : isNext ? `${SUBTITLE[l.tipo]} · te toca` : SUBTITLE[l.tipo];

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

/** Atajos del programa en el teléfono (en computador están en la barra lateral). */
const ATAJOS = [
  { to: '/app/reportar', label: 'Me pasó esto', icon: <MessageSquareWarning size={18} aria-hidden="true" /> },
  { to: '/app/reportes', label: 'Mis reportes', icon: <Inbox size={18} aria-hidden="true" /> },
  { to: '/app/actividades', label: 'Actividades', icon: <CalendarDays size={18} aria-hidden="true" /> },
];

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

  // Unidades agrupadas por habilidad (Técnicas, Socioemocionales, Estratégicas); sin habilidad, una sola lista.
  const conHabilidad = data.unidades.some((u) => u.unidad.habilidad);
  const items = data.unidades.map((u, ui) => ({ u, ui }));
  const groups: Array<{ skill: Skill | null; progress: MyProgressResponse['habilidades'][number] | null; items: typeof items }> = conHabilidad
    ? [
        ...SKILLS.map((skill) => ({
          skill,
          progress: prog?.habilidades.find((h) => h.habilidad === skill) ?? null,
          items: items.filter(({ u }) => u.unidad.habilidad === skill),
        })),
        { skill: null, progress: null, items: items.filter(({ u }) => !u.unidad.habilidad) },
      ].filter((g) => g.skill !== null || g.items.length > 0)
    : [{ skill: null, progress: null, items }];

  const renderUnit = (u: MyRouteResponse['unidades'][number], ui: number) => {
    // Unidad dominada: franja colapsada «Dominada»; solo vuelve como repaso.
    if (u.estado === 'hecha' && ui !== currentIdx) {
      return (
        <section key={u.unidad.id} className="route-unit" aria-labelledby={`unit-${u.unidad.id}`}>
          <div className="unit-done">
            <CheckCircle2 size={22} aria-hidden="true" className="unit-done__ico" />
            <div className="stack-tight unit-done__text">
              <span className="sg-t-xs sg-muted">Unidad {ui + 1}</span>
              <h3 id={`unit-${u.unidad.id}`} className="unit-done__title">
                {u.unidad.titulo}
              </h3>
            </div>
            <Badge tone="ok">Dominada</Badge>
          </div>
        </section>
      );
    }
    // Solo la unidad en curso despliega sus pasos; las demás quedan como franja.
    const open = ui === currentIdx && u.estado !== 'bloqueada';
    return (
            <section key={u.unidad.id} className="route-unit" aria-labelledby={`unit-${u.unidad.id}`}>
              <div className={`unit-banner ${u.estado === 'bloqueada' ? 'unit-banner--lock' : 'unit-banner--on'}`}>
                <div>
                  <span className="sg-t-xs unit-banner__eyebrow">
                    Unidad {ui + 1}
                    {u.estado === 'bloqueada' ? ` · se abre al terminar la ${ui}` : u.estado === 'hecha' ? ' · completada' : ''}
                  </span>
                  <h3 id={`unit-${u.unidad.id}`} className="sg-t-m unit-banner__title">
                    {u.unidad.titulo}
                  </h3>
                </div>
                {u.estado === 'bloqueada' ? <Lock size={20} aria-hidden="true" /> : null}
              </div>
              {open ? (
                <>
                  <div className="sect-h route-unit__head">
                    <b>Tu ruta en esta unidad</b>
                    <span className="sg-t-s sg-muted">{u.unidad.titulo}</span>
                  </div>
                  <ol className="path">
                    {u.lecciones.map((l, li) => {
                      const isNext = l.id === nextLesson?.id;
                      const status = l.estado === 'hecha' ? 'hecha' : l.estado === 'bloqueada' ? 'bloqueada' : isNext ? 'ahora' : undefined;
                      const row = (
                        <ListRow
                          as={l.estado === 'bloqueada' ? 'div' : Link}
                          {...(l.estado === 'bloqueada' ? {} : { to: lessonHref(l) })}
                          kind={KIND[l.tipo]}
                          icon={l.estado === 'bloqueada' ? <Lock size={20} /> : KIND_ICON[l.tipo]}
                          title={l.titulo}
                          subtitle={lessonState(l, isNext)}
                          status={status}
                          trailing={l.estado === 'bloqueada' ? null : <ChevronRight size={20} aria-hidden="true" />}
                          aria-current={isNext ? 'step' : undefined}
                        />
                      );
                      return (
                        <li key={l.id} className={`path__item path__item--${li % 4}`}>
                          {row}
                        </li>
                      );
                    })}
                    {ui === currentIdx ? (
                      <li className="path__item path__item--cert">
                        <ListRow
                          kind="cert"
                          icon={<Award size={22} />}
                          title="Certificado de la unidad"
                          subtitle={data.puedeCertificar ? 'Listo para emitir' : 'Para tu hoja de vida · requiere validación de tu mentora'}
                          status={data.puedeCertificar ? undefined : 'bloqueada'}
                        />
                      </li>
                    ) : null}
                  </ol>
                </>
              ) : null}
            </section>
    );
  };

  /**
   * Una habilidad muestra lo dominado, la unidad en curso y hasta 2 cerradas de su nivel actual.
   * Lo demás se pliega: «+N más de este nivel» y una franja por cada nivel que aún no se abre.
   */
  const renderGroupItems = (g: (typeof groups)[number]) => {
    const nivelActual = g.progress?.nivel ?? 1;
    const delNivel = g.items.filter(({ u }) => (u.unidad.nivel ?? 1) <= nivelActual);
    const arriba = g.items.filter(({ u }) => (u.unidad.nivel ?? 1) > nivelActual);
    const visibles: typeof items = [];
    const plegadas: typeof items = [];
    let cerradas = 0;
    for (const it of delNivel) {
      const cerrada = it.u.estado === 'bloqueada' && it.ui !== currentIdx;
      if (cerrada && cerradas >= 2) plegadas.push(it);
      else {
        if (cerrada) cerradas++;
        visibles.push(it);
      }
    }
    const niveles = [...new Set(arriba.map(({ u }) => u.unidad.nivel ?? 1))].sort();
    const lista = (xs: typeof items) => (
      <ul className="route-folded__list">
        {xs.map(({ u }) => (
          <li key={u.unidad.id} className="sg-t-s">
            <Lock size={14} aria-hidden="true" /> {u.unidad.titulo}
          </li>
        ))}
      </ul>
    );
    return (
      <>
        {visibles.map(({ u, ui }) => renderUnit(u, ui))}
        {plegadas.length ? (
          <details className="route-folded">
            <summary>
              <Lock size={16} aria-hidden="true" /> +{plegadas.length} más de este nivel
            </summary>
            {lista(plegadas)}
          </details>
        ) : null}
        {niveles.map((n) => {
          const xs = arriba.filter(({ u }) => (u.unidad.nivel ?? 1) === n);
          const previo = SKILL_LEVEL_LABEL[(n - 1) as 1 | 2] ?? '';
          return (
            <details key={n} className="route-folded route-folded--level">
              <summary>
                <Lock size={16} aria-hidden="true" />
                <b>{SKILL_LEVEL_LABEL[n as 1 | 2 | 3]}</b>
                <span className="sg-muted"> · {xs.length} unidades · se abre con {DOMINIO_UMBRAL} % de {previo}</span>
              </summary>
              {lista(xs)}
            </details>
          );
        })}
      </>
    );
  };

  return (
    <div className="route-grid">
      <section className="route-main">
        <p className="route-hello">Hola, {name}</p>
        {prog ? <ProgresoChips p={prog} /> : null}
        <div className="route-progress">
          <ProgressBar value={unitPct} label={`Unidad ${currentIdx + 1}: ${done} de ${total} pasos`} hideLabel tone="ok" />
          <span className="sg-t-s sg-muted sg-num">
            Unidad {currentIdx + 1} · {done} de {total}
          </span>
        </div>

        <div className="route-next-wrap">
          <p className="sg-eyebrow route-next-eyebrow">Tu siguiente paso</p>
          <article className="route-next" aria-labelledby="next-title">
            <div className="route-next__thumb" aria-hidden="true">
              <span className="route-next__cap">{next?.titulo ?? 'Ruta completa'}</span>
              <span className="route-next__tut">
                <SofiaAvatar size={64} decorative />
              </span>
              <PlayCircle size={56} className="route-next__play" />
            </div>
            <div className="route-next__body">
              <h2 id="next-title" className="route-next__title">
                {next ? next.titulo : 'Terminaste tu ruta'}
              </h2>
              <p className="route-next__lead">
                {nextLesson?.tipo === 'clase' ? 'Clase en vivo de 3 minutos con Sofía y luego una práctica corta.' : 'Un paso corto para seguir tu ruta.'}
              </p>
              <div className="chip-wrap">
                {nextLesson ? <Badge tone={nextLesson.tipo === 'clase' ? 'ai' : 'now'}>{SUBTITLE[nextLesson.tipo]}</Badge> : null}
                {practice ? <Badge tone="ask">Luego: práctica</Badge> : null}
              </div>
              <Link to={nextHref} className={buttonClass({ block: true })}>
                {cta}
              </Link>
              <div className="route-next__progress">
                <div className="route-next__progress-head sg-t-s">
                  <span>
                    Unidad {currentIdx + 1} · {current.unidad.titulo}
                  </span>
                  <b className="sg-num">
                    {done} de {total} pasos
                  </b>
                </div>
                <ProgressBar value={unitPct} label={`Avance de la unidad ${current.unidad.titulo}`} hideLabel />
              </div>
            </div>
          </article>
        </div>

        {prog?.repasosHoy[0] ? <RepasoHoy repaso={prog.repasosHoy[0]} onHecho={(r) => setProg((p) => p && conRepaso(p, r))} /> : null}
        {prog?.insignia ? (
          <div className="solo-movil">
            <InsigniaCard insignia={prog.insignia} compact />
          </div>
        ) : null}
        <nav className="atajos solo-movil" aria-label="Programa">
          {ATAJOS.map((a) => (
            <Link key={a.to} to={a.to} className="sg-chip atajo">
              {a.icon}
              {a.label}
            </Link>
          ))}
        </nav>

        {groups.map((g) => (
          <section key={g.skill ?? 'otras'} className="skill-group" aria-labelledby={g.skill ? `skill-${g.skill}` : undefined}>
            {g.skill ? (
              g.progress ? (
                <HabilidadHead s={g.progress} id={`skill-${g.skill}`} />
              ) : (
                <h2 id={`skill-${g.skill}`} className="sg-t-m skill-head__title">
                  {SKILL_LABEL[g.skill]}
                </h2>
              )
            ) : null}
            {g.skill && g.items.length === 0 ? <p className="sg-t-s sg-muted">Aún sin unidades en tu ruta.</p> : null}
            {renderGroupItems(g)}
          </section>
        ))}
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
            <b>Caso con ciudadana simulada</b>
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
