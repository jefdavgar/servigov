import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Captions, Check, ChevronLeft, Hand, Keyboard, Lightbulb, Mic, Pause, PhoneOff, Play, SendHorizontal } from 'lucide-react';
import type { ChatMessage, Lesson, MyRouteResponse } from '@servigov/contracts';
import { Badge, Bubble, Button, buttonClass, Card, Chip, cx, IconButton, SofiaAvatar } from '@servigov/ui';
import { api } from '../../api';
import { ASPECTO_SOFIA, AvatarPersonaje } from '../../components/AvatarPersonaje';
import { ayudaLlamada, CallEstado, CallPersonaje, CallPrivacidad, CallScreen, CallTop, estadoAvatar, estadoLlamada, MicBoton, PttButton } from '../../components/Call';
import { CalificaSesion } from '../../components/CalificaSesion';
import { useSesion } from '../../lib/sesion';
import { LoadState } from '../../components/LoadState';
import { PageHeader, useDocTitle } from '../../components/PageHeader';
import { useImmersive } from '../../lib/useImmersive';
import { errorText, useLoad } from '../../lib/useLoad';
import { SilenciarBoton, usePulsarParaHablar, useRespuestaHablada, VOZ_MOTIVO_TEXTO, type VozMotivo } from '../../voz';
import { lessonHref } from './MyRoute';

/*
 * Lecciones (M11 video, M12/M13/D04 clase con Sofía, M14 quiz). El contenido llega de la API
 * sin las respuestas correctas: la API califica cada respuesta en `POST /lessons/:id/answer`.
 */

type RouteUnit = MyRouteResponse['unidades'][number];
type RouteLesson = RouteUnit['lecciones'][number];

interface Question {
  id: string;
  texto?: string;
  pregunta?: string;
  opciones: string[];
  segundo?: number;
}

interface Ctx {
  lesson: Lesson;
  progreso: { completada: boolean; mensajes: ChatMessage[] } | null;
  unit: RouteUnit | null;
  /** Posición de la lección dentro de su unidad (1-based) y total de la unidad: «Lección 2 de 5». */
  pos: number;
  total: number;
  /** Siguiente lección de la misma unidad (o de la ruta). */
  next: RouteLesson | null;
  practice: RouteLesson | null;
  video: RouteLesson | null;
  quiz: RouteLesson | null;
}

async function loadLesson(id: string): Promise<Ctx> {
  const [res, route] = await Promise.all([api.getLesson(id), api.myRoute().catch(() => null)]);
  const unit = route?.unidades.find((u) => u.lecciones.some((l) => l.id === id)) ?? null;
  const all = route?.unidades.flatMap((u) => u.lecciones) ?? [];
  const idx = all.findIndex((l) => l.id === id);
  const inUnit = unit?.lecciones ?? [];
  const at = inUnit.findIndex((l) => l.id === id);
  const after = inUnit.slice(at + 1);
  return {
    lesson: res.leccion,
    progreso: res.progreso ?? null,
    unit,
    pos: at + 1,
    total: inUnit.length,
    next: after[0] ?? all[idx + 1] ?? null,
    practice: inUnit.find((l) => l.tipo === 'practica') ?? null,
    video: inUnit.find((l) => l.tipo === 'video') ?? null,
    quiz: inUnit.find((l) => l.tipo === 'quiz') ?? null,
  };
}

/** La API puede repetir el saludo de Sofía y el turno propio: la respuesta es lo que viene después. */
const replyOf = (mensajes: ChatMessage[]) => {
  const k = mensajes.map((m) => m.role).lastIndexOf('servidor');
  return mensajes.slice(k + 1).filter((m) => m.role !== 'servidor');
};

const c = <T,>(l: Lesson, k: string) => (l.contenido as Record<string, unknown>)[k] as T | undefined;
const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** `/app/leccion/:id`: elige la pantalla según el tipo. */
export function LessonPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const { data, error, loading, reload } = useLoad(() => loadLesson(id), [id]);
  if (!data) return <LoadState loading={loading} error={error} onRetry={reload} level={1} />;
  return <LessonView ctx={data} voice={params.get('modo') === 'voz'} />;
}

/** `/app/clase`: la clase con Sofía de la unidad en curso (`?modo=voz` = clase en vivo). */
export function ClassPage() {
  const [params] = useSearchParams();
  const { data, error, loading, reload } = useLoad(async () => {
    const route = await api.myRoute();
    const clases = route.unidades.flatMap((u) => u.lecciones).filter((l) => l.tipo === 'clase');
    const pick = clases.find((l) => l.estado === 'ahora') ?? clases.filter((l) => l.estado !== 'bloqueada').at(-1) ?? clases[0];
    if (!pick) throw new Error('Tu ruta no tiene clases con Sofía');
    return loadLesson(pick.id);
  }, []);
  if (!data) return <LoadState loading={loading} error={error} onRetry={reload} level={1} />;
  return <LessonView ctx={data} voice={params.get('modo') === 'voz'} />;
}

function LessonView({ ctx, voice }: { ctx: Ctx; voice: boolean }) {
  // Sesión de uso del programa (la práctica abre la suya en su pantalla).
  useSesion(ctx.lesson.tipo === 'clase' ? 'clase' : 'leccion', ctx.lesson.id, ctx.lesson.tipo !== 'practica');
  switch (ctx.lesson.tipo) {
    case 'video':
      return <VideoLesson ctx={ctx} />;
    case 'quiz':
      return <QuizLesson ctx={ctx} />;
    case 'clase':
      return voice ? <ClassCall ctx={ctx} /> : <ClassChat ctx={ctx} />;
    default:
      return <PracticeRedirect ctx={ctx} />;
  }
}

function PracticeRedirect({ ctx }: { ctx: Ctx }) {
  const navigate = useNavigate();
  useEffect(() => {
    void navigate(`/app/practica/${ctx.lesson.id}`, { replace: true });
  }, [ctx.lesson.id, navigate]);
  return null;
}

// ---------- M11 · Video ----------
function VideoLesson({ ctx }: { ctx: Ctx }) {
  const { lesson } = ctx;
  useDocTitle(`Video · ${lesson.titulo}`);
  useImmersive();
  const dur = c<number>(lesson, 'duracionSeg') ?? 240;
  const pausas = c<Question[]>(lesson, 'pausas') ?? [];
  const capitulos = c<{ t: string; titulo: string }[]>(lesson, 'capitulos') ?? [];
  const claves = c<string[]>(lesson, 'claves') ?? [];
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [subs, setSubs] = useState(true);
  const [answered, setAnswered] = useState<Record<string, { opcion: string; correcta: boolean | null; texto: string }>>({});
  const [error, setError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState(false);
  const navigate = useNavigate();
  const pending = pausas.find((p) => (p.segundo ?? 0) <= time && !answered[p.id]);
  const finished = time >= dur;

  useEffect(() => {
    if (!playing || pending || finished) return;
    // Vista previa: el video de la demo avanza 10× (sin archivo de video todavía).
    const t = setInterval(() => setTime((s) => Math.min(dur, s + 1)), 100);
    return () => clearInterval(t);
  }, [playing, pending, finished, dur]);

  useEffect(() => {
    if (finished) setPlaying(false);
  }, [finished]);

  const answer = async (q: Question, opcion: string) => {
    setError(null);
    try {
      const res = await api.answerLesson(lesson.id, { preguntaId: q.id, respuesta: opcion });
      setAnswered((a) => ({ ...a, [q.id]: { opcion, correcta: res.correcta, texto: replyOf(res.mensajes).map((m) => m.texto).join(' ') } }));
    } catch (e) {
      setError(errorText(e));
    }
  };

  const seek = (t: string) => {
    const [m = '0', s = '0'] = t.split(':');
    setTime(Math.min(dur, Number(m) * 60 + Number(s)));
  };
  const nextHref = ctx.next ? lessonHref(ctx.next) : '/app';
  // «Seguir» solo cuando el video terminó, la persona lo saltó a propósito o ya lo había completado antes.
  const ready = finished || skipped || Boolean(ctx.progreso?.completada);
  const lastAnswer = Object.entries(answered).at(-1)?.[1];

  return (
    <div className="lesson-page imm-page">
      <div className="lesson-top">
        <Link to="/app" className="sg-iconbtn sg-iconbtn--plain" aria-label="Volver a mi ruta">
          <ChevronLeft size={24} aria-hidden="true" />
        </Link>
        <span className="sg-t-s sg-muted grow">{ctx.total > 0 && ctx.pos > 0 ? `Lección ${ctx.pos} de ${ctx.total}` : 'Lección'}</span>
        <button type="button" className="chip-toggle" aria-pressed={subs} onClick={() => setSubs((v) => !v)}>
          <Captions size={18} aria-hidden="true" /> Subtítulos
        </button>
      </div>
      <div className="lesson-grid">
        <div className="lesson-main">
          <div className="player" role="group" aria-label="Video de la lección">
            <SofiaAvatar size={120} />
            {pending ? (
              <div className="player__pause" role="dialog" aria-modal="false" aria-labelledby={`q-${pending.id}`}>
                <b id={`q-${pending.id}`}>{pending.pregunta ?? pending.texto}</b>
                <div className="player__opts">
                  {pending.opciones.map((o, i) => (
                    <button key={o} type="button" className="opt" onClick={() => void answer(pending, o)}>
                      <span className="opt__l" aria-hidden="true">
                        {LETTERS[i]}
                      </span>
                      {o}
                    </button>
                  ))}
                </div>
              </div>
            ) : subs && playing ? (
              <p className="player__subs">Sofía (IA): {captionAt(time, capitulos)}</p>
            ) : null}
            <div className="player__bar">
              <button
                type="button"
                className="player__play"
                aria-label={playing ? 'Pausar' : finished ? 'Volver a ver' : 'Reproducir'}
                onClick={() => {
                  if (finished) setTime(0);
                  setPlaying((p) => !p);
                }}
                disabled={Boolean(pending)}
              >
                {playing ? <Pause size={22} aria-hidden="true" /> : <Play size={22} aria-hidden="true" />}
              </button>
              <input
                type="range"
                className="player__seek"
                aria-label="Avance del video"
                aria-valuetext={`${mmss(time)} de ${mmss(dur)}`}
                min={0}
                max={dur}
                step={5}
                value={time}
                onChange={(e) => setTime(Math.min(dur, Math.max(0, Number(e.target.value))))}
                disabled={Boolean(pending)}
                style={{ '--seek': `${(100 * time) / dur}%` } as CSSProperties}
              />
              <span className="sg-num player__time">
                {mmss(time)} / {mmss(dur)}
              </span>
            </div>
          </div>
          {lastAnswer ? (
            <Card tone="ai" className="row-card" role="status">
              <SofiaAvatar size={36} decorative />
              <p className="sg-t-s">
                <b>Sofía (IA):</b> {lastAnswer.texto}
              </p>
            </Card>
          ) : null}
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          <h1 className="sg-t-l lesson-title">{lesson.titulo}</h1>
          <p className="sg-t-s sg-muted">
            Video de {Math.round(dur / 60)} minutos narrado por Sofía
          </p>
          {capitulos.length > 0 ? (
            <section aria-labelledby="chap-title" className="stack-section">
              <h2 id="chap-title" className="sg-eyebrow">
                Capítulos
              </h2>
              <ol className="chapters">
                {capitulos.map((ch) => (
                  <li key={ch.t}>
                    <button type="button" className="chapters__btn" onClick={() => seek(ch.t)}>
                      <span className="sg-num">{ch.t}</span> {ch.titulo}
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </div>
        <aside className="lesson-side" aria-label="Lo clave">
          {claves.length > 0 ? (
            <Card className="stack-card">
              <b>Lo clave</b>
              <ul className="plain-list">
                {claves.map((k) => (
                  <li key={k}>{k}</li>
                ))}
              </ul>
            </Card>
          ) : null}
          <div className="lesson-actions imm-foot">
            {ready ? <CalificaSesion tipo="leccion" /> : null}
            <Button block onClick={() => navigate(nextHref)} disabled={!ready}>
              {ready ? (ctx.next?.tipo === 'clase' ? 'Seguir con Sofía' : 'Seguir') : 'Mira el video para seguir'}
            </Button>
            {!ready ? (
              <button type="button" className="link-strong link-btn" onClick={() => setSkipped(true)}>
                Saltar el video
              </button>
            ) : null}
            {ctx.quiz ? (
              <Link to={lessonHref(ctx.quiz)} className="link-strong">
                Ir directo a las preguntas
              </Link>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}

function captionAt(t: number, caps: { t: string; titulo: string }[]) {
  const toS = (x: string) => {
    const [m = '0', s = '0'] = x.split(':');
    return Number(m) * 60 + Number(s);
  };
  const cur = [...caps].reverse().find((ch) => toS(ch.t) <= t);
  return cur ? cur.titulo : '…';
}

// ---------- M12 · Clase por chat ----------
const sofiaMsg = (texto: string, i: number): ChatMessage => ({
  id: `g-${i}`,
  role: 'sofia',
  isAi: true,
  texto,
  creadoEn: new Date().toISOString(),
});

function useClass(ctx: Ctx, onRespuesta?: (mensajes: ChatMessage[]) => void) {
  const guion = c<string[]>(ctx.lesson, 'guion') ?? [];
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    ctx.progreso?.mensajes.length ? ctx.progreso.mensajes : guion.map(sofiaMsg),
  );
  const [done, setDone] = useState(ctx.progreso?.completada ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const say = useCallback(
    async (texto: string, modo: 'chat' | 'voz') => {
      const t = texto.trim();
      if (!t) return;
      const own: ChatMessage = { id: `own-${Date.now()}`, role: 'servidor', isAi: false, texto: t, creadoEn: new Date().toISOString() };
      setMessages((m) => [...m, own]);
      setBusy(true);
      setError(null);
      try {
        const res = await api.answerLesson(ctx.lesson.id, { respuesta: t, modo });
        setMessages((m) => [...m, ...replyOf(res.mensajes)]);
        onRespuesta?.(res.mensajes);
        if (res.completada) setDone(true);
      } catch (e) {
        setMessages((m) => m.filter((x) => x.id !== own.id));
        setError(errorText(e));
      } finally {
        setBusy(false);
      }
    },
    [ctx.lesson.id, onRespuesta],
  );
  return { messages, done, busy, error, say };
}

function ClassChat({ ctx }: { ctx: Ctx }) {
  useDocTitle(`Clase con Sofía · ${ctx.lesson.titulo}`);
  useImmersive();
  const { messages, done, busy, error, say } = useClass(ctx);
  const quick = c<string[]>(ctx.lesson, 'respuestasRapidas') ?? [];
  const [draft, setDraft] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const own = messages.some((m) => m.role === 'servidor');

  useEffect(() => {
    const el = list.current;
    if (el && typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight });
  }, [messages.length, busy]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy || done) return;
    void say(draft, 'chat');
    setDraft('');
  };

  return (
    <div className="convo-page">
      <PageHeader title="Clase con Sofía" subtitle={ctx.lesson.titulo} srOnlyOnMobile docTitle={`Clase con Sofía · ${ctx.lesson.titulo}`} />
      <section className="chat chat--class" aria-labelledby="class-who">
        <header className="chat__head">
          <Link to="/app" className="sg-iconbtn sg-iconbtn--plain chat__back" aria-label="Volver a mi ruta">
            <ChevronLeft size={24} aria-hidden="true" />
          </Link>
          <SofiaAvatar size={42} decorative />
          <div className="grow">
            <b id="class-who" className="chat__name">
              Sofía
            </b>
            <span className="sg-t-s chat__case">Tu tutora · en línea</span>
          </div>
          <Link to="/app/clase?modo=voz" className="sg-iconbtn sg-iconbtn--ai" aria-label="Pasar a la clase en vivo por voz">
            <Mic size={22} aria-hidden="true" />
          </Link>
        </header>
        <div className="chat__scroll" ref={list}>
          <div className="chat__list" role="log" aria-live="polite" aria-label="Clase con Sofía">
            {messages.map((m) =>
              m.role === 'servidor' ? (
                <Bubble key={m.id} from="own">
                  {m.texto}
                </Bubble>
              ) : (
                <Bubble key={m.id} from="ai" author="Sofía">
                  {m.texto}
                </Bubble>
              ),
            )}
            {busy ? (
              <p className="chat__typing sg-t-s" role="status">
                Sofía está escribiendo…
              </p>
            ) : null}
          </div>
        </div>
        <div className="chat__foot">
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          {done ? (
            <div className="class-end">
              <CalificaSesion tipo="clase" />
              <Button variant="ok" block onClick={() => navigate(ctx.quiz ? lessonHref(ctx.quiz) : ctx.next ? lessonHref(ctx.next) : '/app')}>
                Comprobar lo aprendido
              </Button>
              <Link to="/app" className={buttonClass({ variant: 'secondary', block: true })}>
                Volver a mi ruta
              </Link>
            </div>
          ) : (
            <>
              {!own && quick.length > 0 ? (
                <div className="chip-wrap" role="group" aria-label="Respuestas rápidas">
                  {quick.map((q) => (
                    <Chip key={q} onClick={() => void say(q, 'chat')}>
                      {q}
                    </Chip>
                  ))}
                </div>
              ) : null}
              <form className="composer" onSubmit={submit}>
                <input
                  className="composer__input"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Escríbele a Sofía"
                  aria-label="Tu respuesta"
                  autoComplete="off"
                />
                <IconButton type="submit" label="Enviar" icon={<SendHorizontal size={22} />} variant="cta" size="lg" disabled={!draft.trim() || busy} />
              </form>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

// ---------- M13 / D04 · Clase en vivo por voz ----------
function ClassCall({ ctx }: { ctx: Ctx }) {
  useDocTitle('Clase en vivo con Sofía');
  useImmersive();
  const voz = useRespuestaHablada();
  // Sofía responde hablando; el subtítulo muestra el mismo texto.
  const { messages, done, busy, error, say } = useClass(ctx, voz.reproducir);
  const [cc, setCc] = useState(true);
  const [secs, setSecs] = useState(0);
  const [typing, setTyping] = useState<VozMotivo | 'elegido' | null>(null);
  const [draft, setDraft] = useState('');
  const [hint, setHint] = useState(false);
  const navigate = useNavigate();
  const dur = c<number>(ctx.lesson, 'duracionSeg') ?? 180;
  const idea = c<string>(ctx.lesson, 'ideaClave');
  const frases = c<{ si: string; evita: string }>(ctx.lesson, 'frases');
  const pasos = c<string[]>(ctx.lesson, 'pasos') ?? [];
  const sofiaLines = messages.filter((m) => m.role === 'sofia');
  const caption = sofiaLines.at(-1)?.texto ?? '';
  const step = Math.min(pasos.length - 1, Math.max(0, sofiaLines.length - 2));

  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setSecs((s) => Math.min(dur, s + 1)), 1000);
    return () => clearInterval(t);
  }, [done, dur]);

  const ptt = usePulsarParaHablar(
    { proposito: 'clase', refId: ctx.lesson.id, manosLibres: true },
    { onTexto: (t) => say(t, 'voz'), onFallo: (m) => setTyping(m), pausado: busy || voz.hablando || done || !!typing },
  );
  const practiceHref = ctx.practice ? `${lessonHref(ctx.practice)}?modo=voz` : '/app/practicar';
  const status = done
    ? 'Clase terminada'
    : ptt.manosLibres
      ? estadoLlamada({ quien: 'Sofía', enviando: busy, hablando: voz.hablando, micApagado: ptt.micApagado, estado: ptt.estado, manosLibres: true })
      : busy
        ? 'Sofía está pensando…'
        : voz.hablando
          ? 'Hablando…'
          : ptt.estado === 'escuchando'
            ? 'Te está escuchando'
            : 'Tu turno: responde en voz alta';
  const cara = done || typing ? 'reposo' : estadoAvatar({ enviando: busy, hablando: voz.hablando, estado: ptt.estado });

  return (
    <div className="class-live">
      <PageHeader title="Clase en vivo con Sofía" subtitle="3 minutos, uno a uno, con voz." srOnlyOnMobile />
      <div className="class-live__grid">
        <CallScreen tone="tutor" label="Clase en vivo con Sofía" landmark={false}>
          <CallTop
            back={`/app/leccion/${ctx.lesson.id}`}
            backLabel="Volver a la clase por chat"
            title="Sofía"
            subtitle="Tu tutora"
            right={
              <>
                {done ? null : <span className="call__live">En vivo</span>} {mmss(secs)} / {mmss(dur)}
              </>
            }
          />
          <CallPersonaje
            avatar={<AvatarPersonaje nombre="Sofía" etiqueta="Sofía, tu tutora" aspecto={ASPECTO_SOFIA} estado={cara} nivel={ptt.nivel} nivelVoz={voz.nivelSalida} />}
            estado={typing ? undefined : status}
          />
          <div className="class-live__caption" aria-live="polite">
            {cc && caption ? (
              <p>
                <small>Subtítulos</small>
                {caption}
              </p>
            ) : null}
            {ptt.parcial ? (
              <p className="class-live__me class-live__me--live">Tú: {ptt.parcial}</p>
            ) : messages.at(-1)?.role === 'servidor' ? (
              <p className="class-live__me">Tú: {messages.at(-1)!.texto}</p>
            ) : null}
          </div>
          <p className="class-live__tile" aria-hidden="true">
            Tú · {typing ? 'escribiendo' : ptt.estado === 'escuchando' ? 'micrófono abierto' : 'micrófono en pausa'}
          </p>
          {hint && idea ? (
            <div className="call__card" role="status">
              <Lightbulb size={20} aria-hidden="true" />
              <p>
                <b>Pista de Sofía (IA):</b> {idea}
              </p>
            </div>
          ) : null}
          {typing ? (
            <p className="call__notice" role="status">
              {typing === 'elegido' ? 'Escríbele a Sofía; ella te responde igual.' : VOZ_MOTIVO_TEXTO[typing].replace('la evaluación es la misma', 'Sofía te responde igual')}
            </p>
          ) : null}
          {error ? (
            <p className="call__notice" role="alert">
              {error}
            </p>
          ) : null}
          <div className="call__foot">
            {done ? (
              <>
                <p className="call__status">
                  <span role="status">{status}</span>
                </p>
                <CalificaSesion tipo="clase" />
                <Button variant="ok" onClick={() => navigate(ctx.quiz ? lessonHref(ctx.quiz) : practiceHref)}>
                  Comprobar lo aprendido
                </Button>
              </>
            ) : typing ? (
              <form
                className="call__composer"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (busy) return;
                  void say(draft, 'chat');
                  setDraft('');
                }}
              >
                <input className="composer__input" value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Tu respuesta" placeholder="Escríbele a Sofía" autoComplete="off" autoFocus />
                <button type="submit" className="sg-iconbtn sg-iconbtn--cta sg-iconbtn--lg" aria-label="Enviar" disabled={!draft.trim() || busy}>
                  <SendHorizontal size={22} aria-hidden="true" />
                </button>
              </form>
            ) : (
              <>
                <div className="call__bar">
                  <PttButton
                    estado={ptt.estado}
                    onClick={() => void ptt.alternar()}
                    disabled={busy || voz.hablando || (ptt.micApagado && !ptt.parcial)}
                enviaRetenido={ptt.micApagado && !!ptt.parcial}
                    {...(ptt.manosLibres ? { nivel: ptt.nivel } : {})}
                  />
                  <CallEstado
                    texto={status}
                    ayuda={ayudaLlamada({ avatar: cara, micApagado: ptt.micApagado, manosLibres: ptt.manosLibres, retenido: !!ptt.parcial })}
                    avatar={cara}
                    nivel={ptt.nivel}
                  />
                  <div className="call__mini">
                    {ptt.manosLibres ? <MicBoton apagado={ptt.micApagado} onClick={ptt.alternarMic} /> : null}
                    <SilenciarBoton silencio={voz.silencio} onClick={voz.alternarSilencio} />
                  </div>
                </div>
                <div className="call__acciones">
                  <button type="button" className="call__ctl" aria-label="Subtítulos" aria-pressed={cc} onClick={() => setCc((v) => !v)}>
                    <Captions size={22} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="call__ctl"
                    aria-label="Tengo una pregunta: escribirla"
                    onClick={() => {
                      ptt.cancelar();
                      voz.detener();
                      setTyping('elegido');
                    }}
                  >
                    <Hand size={22} aria-hidden="true" />
                  </button>
                  {idea ? (
                    <button type="button" className="call__ctl" aria-label="Pedir una pista" aria-pressed={hint} onClick={() => setHint((v) => !v)}>
                      <Lightbulb size={22} aria-hidden="true" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="call__switch"
                    onClick={() => {
                      voz.detener();
                      setTyping('elegido');
                    }}
                  >
                    <Keyboard size={18} aria-hidden="true" /> Responder escribiendo
                  </button>
                  <Link to="/app" className="call__switch call__switch--fin" aria-label="Salir de la clase">
                    <PhoneOff size={18} aria-hidden="true" /> Salir
                  </Link>
                </div>
              </>
            )}
            {done ? null : <CallPrivacidad />}
          </div>
        </CallScreen>
        <aside className="class-live__side" aria-label="Guía de la clase">
          <Card className="stack-card">
            <span className="sg-t-s sg-muted">{ctx.unit ? `Unidad ${ctx.unit.orden + 1} · ${ctx.unit.unidad.titulo}` : ctx.lesson.titulo}</span>
            {pasos.length > 0 ? (
              <ol className="class-steps" aria-label="Pasos de la clase">
                {pasos.map((p, i) => {
                  const s = done || i < step ? 'ok' : i === step ? 'now' : 'next';
                  return (
                    <li key={p} data-s={s} aria-current={s === 'now' ? 'step' : undefined}>
                      <span className="class-steps__n" aria-hidden="true">
                        {s === 'ok' ? <Check size={16} /> : i + 1}
                      </span>
                      <span className="grow">
                        {p}
                        {s === 'ok' ? <span className="sg-sr-only"> (hecho)</span> : s === 'next' ? <span className="sg-sr-only"> (pendiente)</span> : null}
                      </span>
                      {s === 'now' ? <Badge tone="now">Ahora</Badge> : null}
                    </li>
                  );
                })}
              </ol>
            ) : null}
          </Card>
          {idea ? (
            <Card tone="ai" className="stack-card">
              <b className="row-center">
                Idea clave
              </b>
              <p>{idea}</p>
            </Card>
          ) : null}
          {frases ? (
            <Card className="stack-card">
              <b>Frases que ayudan</b>
              <p className="sg-t-s">
                <Badge tone="ok">Sí</Badge> {frases.si}
              </p>
              <p className="sg-t-s">
                <Badge tone="ask">Evita</Badge> {frases.evita}
              </p>
            </Card>
          ) : null}
          <Link to={practiceHref} className={buttonClass({ variant: done ? 'secondary' : 'primary', block: true })}>
            Ir a practicar
          </Link>
        </aside>
      </div>
    </div>
  );
}

// ---------- M14 · Comprobar lo aprendido ----------
function QuizLesson({ ctx }: { ctx: Ctx }) {
  useDocTitle('Comprobar lo aprendido');
  useImmersive();
  const preguntas = c<Question[]>(ctx.lesson, 'preguntas') ?? [];
  const [i, setI] = useState(0);
  const [log, setLog] = useState<{ q: Question; opcion: string; correcta: boolean | null; texto: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const q = preguntas[i];
  const answeredCurrent = log.length > i;
  const chosen = answeredCurrent ? log[i] : undefined;
  const finished = preguntas.length > 0 && log.length >= preguntas.length;
  const aciertos = log.filter((l) => l.correcta).length;

  useEffect(() => {
    const el = list.current;
    if (el && typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight });
  }, [log.length, i]);

  const choose = async (opcion: string) => {
    if (!q || busy || answeredCurrent) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.answerLesson(ctx.lesson.id, { preguntaId: q.id, respuesta: opcion });
      setLog((l) => [...l, { q, opcion, correcta: res.correcta, texto: replyOf(res.mensajes).map((m) => m.texto).join(' ') }]);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="convo-page">
      <PageHeader title="Comprobar lo aprendido" subtitle={ctx.lesson.titulo} srOnlyOnMobile docTitle="Comprobar lo aprendido" />
      <section className="chat chat--class" aria-labelledby="quiz-who">
        <header className="chat__head">
          <Link to="/app" className="sg-iconbtn sg-iconbtn--plain chat__back" aria-label="Volver a mi ruta">
            <ChevronLeft size={24} aria-hidden="true" />
          </Link>
          <SofiaAvatar size={42} decorative />
          <div className="grow">
            <b id="quiz-who" className="chat__name">
              Sofía
            </b>
            <span className="sg-t-s chat__case">Comprobar lo aprendido</span>
          </div>
        </header>
        {preguntas.length > 0 ? (
          <div className="quiz-prog">
            <div
              className="qprog"
              role="progressbar"
              aria-label="Preguntas respondidas"
              aria-valuemin={0}
              aria-valuemax={preguntas.length}
              aria-valuenow={log.length}
              aria-valuetext={`${log.length} de ${preguntas.length}`}
            >
              {preguntas.map((p, k) => (
                <i key={p.id} data-s={k < log.length ? 'ok' : k === i ? 'on' : ''} />
              ))}
            </div>
            <span className="sg-t-xs sg-muted quiz-prog__txt" aria-live="polite">
              {finished ? 'Listo' : `Pregunta ${Math.min(i + 1, preguntas.length)} de ${preguntas.length}`}
            </span>
          </div>
        ) : null}
        <div className="chat__scroll" ref={list}>
          <div className="chat__list" role="log" aria-live="polite" aria-label="Preguntas de Sofía">
            <p className="chat__sys">Estas preguntas no afectan tu certificado; te ayudan a repasar.</p>
            {preguntas.slice(0, i + 1).map((p, k) => {
              const a = log[k];
              return (
                <div key={p.id} className="quiz-turn">
                  <Bubble from="ai" author="Sofía">
                    {p.texto ?? p.pregunta}
                  </Bubble>
                  {a ? (
                    <>
                      <Bubble from="own">{a.opcion}</Bubble>
                      <Bubble from="ai" author="Sofía" className={a.correcta ? 'quiz-ok' : 'quiz-no'}>
                        {a.texto}
                      </Bubble>
                    </>
                  ) : null}
                </div>
              );
            })}
            {finished ? (
              <Bubble from="ai" author="Sofía">
                {aciertos === preguntas.length ? 'Lo tienes claro. Ahora pruébalo hablando.' : 'Vas bien. En la práctica por voz lo refuerzas.'}
              </Bubble>
            ) : null}
          </div>
        </div>
        <div className="chat__foot">
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          {finished ? (
            <div className="class-end">
              <CalificaSesion tipo="leccion" />
              <p className="quiz-score" role="status">
                <b className="sg-num">
                  {aciertos} de {preguntas.length}
                </b>{' '}
                respuestas correctas
              </p>
              <Button block onClick={() => navigate(ctx.practice ? `${lessonHref(ctx.practice)}?modo=voz` : '/app/practicar')}>
                Practicar en vivo por voz
              </Button>
              {ctx.video ? (
                <Link to={lessonHref(ctx.video)} className="link-strong">
                  Repasar el video
                </Link>
              ) : null}
            </div>
          ) : q ? (
            <>
              <div className="quiz-opts" role="group" aria-label="Opciones">
                {q.opciones.map((o, k) => {
                  const sel = chosen?.opcion === o;
                  const tone = !chosen ? null : !sel ? 'opt--dim' : chosen.correcta === true ? 'opt--ok' : chosen.correcta === false ? 'opt--bad' : 'opt--sel';
                  return (
                    <button
                      key={o}
                      type="button"
                      className={cx('opt', tone)}
                      aria-pressed={sel}
                      aria-disabled={chosen ? true : undefined}
                      onClick={() => void choose(o)}
                      disabled={busy}
                    >
                      <span className="opt__l" aria-hidden="true">
                        {LETTERS[k]}
                      </span>
                      {o}
                    </button>
                  );
                })}
              </div>
              {answeredCurrent ? (
                <Button variant="secondary" block onClick={() => setI((n) => n + 1)}>
                  Siguiente pregunta
                </Button>
              ) : null}
            </>
          ) : (
            <p className="sg-muted">Esta lección aún no tiene preguntas.</p>
          )}
        </div>
      </section>
    </div>
  );
}
