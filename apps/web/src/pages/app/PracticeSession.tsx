import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ChevronLeft, FileSearch, Lightbulb, MessageCircleQuestion, Mic, SendHorizontal, ShieldCheck, UserRound } from 'lucide-react';
import type { Attempt, Case, ChatMessage, Lesson } from '@servigov/contracts';
import { AiTag, Avatar, Badge, Bubble, Button, Card, Chip, IconButton, Stepper, SofiaAvatar } from '@servigov/ui';
import { api } from '../../api';
import { useSesion } from '../../lib/sesion';
import { LoadState } from '../../components/LoadState';
import { PageHeader, useDocTitle } from '../../components/PageHeader';
import { errorText, useLoad } from '../../lib/useLoad';
import { useImmersive } from '../../lib/useImmersive';
import { VOZ_MOTIVO_TEXTO } from '../../voz';
import { personaName, personaRole, VoiceCall, VoiceCaseContext } from './VoicePractice';

const STEPS = ['Clase', 'Contexto', 'Conversación', 'Devolución'] as const;

/**
 * Contenido de una lección de práctica: la API manda `caseId`; el resto es opcional
 * (el equipo de contenido puede agregar competencias, trámite, pistas…).
 */
interface PracticeContent {
  caseId: string;
  competencias?: string[];
  tramite?: { nombre: string; fuente: string };
  recuerda?: string;
  pistas?: string[];
  practicando?: string[];
}

const contentOf = (l: Lesson): PracticeContent => l.contenido as unknown as PracticeContent;

interface Session {
  lesson: Lesson;
  content: PracticeContent;
  caso: Case;
  attempt: Attempt;
  mensajes: ChatMessage[];
}

/** Un inicio por montaje (el modo estricto de React ejecuta los efectos dos veces). */
const starts = new Map<string, Promise<Session>>();
const startOnce = (key: string, lessonId: string, caseHint: string | null, modo: 'voz' | 'chat') => {
  let p = starts.get(key);
  if (!p) {
    p = (async () => {
      // Con `?caso=` (siguientePaso de la API trae el caso) no hace falta leer la lección.
      const leccion: Lesson = caseHint
        ? { id: lessonId, unitId: '', tipo: 'practica', titulo: 'Práctica', contenido: { caseId: caseHint } }
        : (await api.getLesson(lessonId)).leccion;
      const content = contentOf(leccion);
      const res = await api.practiceStart({ caseId: content.caseId, modo });
      return { lesson: { ...leccion, titulo: caseHint ? res.caso.titulo : leccion.titulo }, content, caso: res.caso, attempt: res.attempt, mensajes: res.mensajes };
    })();
    starts.set(key, p);
    p.catch(() => starts.delete(key));
  }
  return p;
};

type Phase = 'contexto' | 'voz' | 'chat';

/**
 * D05 contexto (o M17 con `?modo=voz`) → M18 llamada por voz o M16/D06 chat con el ciudadano
 * simulado → evaluación propuesta. El intento se abre al cargar: así el contexto muestra el
 * caso real que devuelve la API. Si la voz falla, la conversación sigue por chat.
 */
export function PracticeSessionPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const [nonce] = useState(() => Math.random().toString(36).slice(2));
  const caseHint = params.get('caso');
  const direct = params.get('modo');
  const voz = direct === 'voz';
  const { data, error, loading, reload } = useLoad(
    () => startOnce(`${id}:${nonce}`, id, caseHint, voz ? 'voz' : 'chat'),
    [id, nonce, caseHint, voz],
  );
  const [phase, setPhase] = useState<Phase>(direct === 'chat' ? 'chat' : 'contexto');
  const [notice, setNotice] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  // Sesión de uso del programa: se abre con la práctica y se califica en la devolución.
  useSesion('practica', id);

  if (!data) return <LoadState loading={loading} error={error} onRetry={reload} level={1} />;
  const msgs = messages ?? data.mensajes;
  const setMsgs = (fn: (m: ChatMessage[]) => ChatMessage[]) => setMessages((m) => fn(m ?? data.mensajes));
  if (phase === 'contexto') {
    return voz ? (
      <VoiceCaseContext caso={data.caso} onCall={() => setPhase('voz')} onChat={() => setPhase('chat')} />
    ) : (
      <CaseContext session={data} onStart={(voice) => setPhase(voice ? 'voz' : 'chat')} />
    );
  }
  if (phase === 'voz') {
    return (
      <VoiceCall
        caso={data.caso}
        attemptId={data.attempt.id}
        messages={msgs}
        setMessages={setMsgs}
        pistas={data.content.pistas ?? []}
        onFallback={(motivo) => {
          setNotice(motivo ? VOZ_MOTIVO_TEXTO[motivo] : null);
          setPhase('chat');
        }}
      />
    );
  }
  return (
    <Conversation
      session={data}
      notice={notice}
      onNoticeClose={() => setNotice(null)}
      onVoice={() => setPhase('voz')}
      messages={msgs}
      setMessages={setMsgs}
    />
  );
}

// ---------- D05 · Contexto del caso ----------
function CaseContext({ session, onStart }: { session: Session; onStart: (voice: boolean) => void }) {
  const { lesson, content, caso } = session;
  return (
    <div className="case-page">
      <PageHeader title="Practicar" subtitle="Responde como lo harías en ventanilla." docTitle={`Contexto del caso · ${caso.titulo}`} />
      <div className="case-steps">
        <Stepper steps={STEPS} current={1} />
        <Badge tone="lock">Ejemplo de interfaz · los casos reales los define el equipo</Badge>
      </div>
      <div className="case-grid">
        <section className="sg-card sg-card--hero case-hero" aria-labelledby="case-title">
          <span className="glow glow--teal" aria-hidden="true" />
          <span className="sg-t-xs case-hero__eyebrow">Caso de práctica · {lesson.titulo}</span>
          <h2 id="case-title" className="sg-t-l">
            {caso.titulo}
          </h2>
          <div className="case-hero__facts">
            <div className="case-fact">
              <span className="case-fact__icon" aria-hidden="true">
                <UserRound size={22} />
              </span>
              <div>
                <b>Quién llega</b>
                <p>{caso.situacion}</p>
              </div>
            </div>
            <div className="case-fact">
              <span className="case-fact__icon" aria-hidden="true">
                <MessageCircleQuestion size={22} />
              </span>
              <div>
                <b>Qué necesita</b>
                <p>{caso.objetivo}</p>
              </div>
            </div>
          </div>
          {content.competencias?.length ? (
            <div className="chip-wrap case-hero__chips">
              {content.competencias.map((c) => (
                <Chip key={c} className="chip-glass">
                  {c}
                </Chip>
              ))}
            </div>
          ) : null}
        </section>
        <div className="case-side">
          {content.tramite ? (
            <Card className="stack-card">
              <span className="row-center">
                <span className="tile-icon tile-icon--b" aria-hidden="true">
                  <FileSearch size={22} />
                </span>
                <b>Lo que sabes del trámite</b>
              </span>
              <p>
                <b>{content.tramite.nombre}</b>
              </p>
              <p className="sg-t-s sg-muted">Requisitos y tiempos según la ficha oficial.</p>
              <span className="sg-t-s source">Fuente: {content.tramite.fuente}</span>
            </Card>
          ) : null}
          {content.recuerda ? (
            <Card tone="ai" className="row-card">
              <SofiaAvatar size={40} decorative />
              <div className="stack-tight">
                <b className="row-center">
                  Sofía te recuerda <AiTag />
                </b>
                <p className="sg-t-s">{content.recuerda}</p>
              </div>
            </Card>
          ) : null}
          <Card className="row-card">
            <span className="tile-icon tile-icon--g" aria-hidden="true">
              <ShieldCheck size={22} />
            </span>
            <p className="sg-t-s sg-muted">
              {personaName(caso.personaSimulada)} es una persona simulada con IA. Tu mentora revisa la conversación; tu entidad solo ve promedios.
            </p>
          </Card>
        </div>
      </div>
      <div className="case-actions">
        <Button onClick={() => onStart(true)}>Empezar con voz</Button>
        <Button variant="secondary" onClick={() => onStart(false)}>
          Prefiero escribir
        </Button>
        <Link to="/app" className="link-strong">
          Repasar la clase
        </Link>
      </div>
    </div>
  );
}

// ---------- M16 / D06 · Conversación ----------
function Conversation({
  session,
  notice,
  onNoticeClose,
  onVoice,
  messages,
  setMessages,
}: {
  session: Session;
  notice: string | null;
  onNoticeClose: () => void;
  onVoice: () => void;
  messages: ChatMessage[];
  setMessages: (fn: (m: ChatMessage[]) => ChatMessage[]) => void;
}) {
  const { content, caso, attempt } = session;
  useDocTitle('Práctica con ciudadana simulada');
  useImmersive();
  const name = personaName(caso.personaSimulada);
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState(false);
  const [done, setDone] = useState(false);
  const [hints, setHints] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const own = messages.filter((m) => m.role === 'servidor').length;
  const canFinish = done || own >= 2;
  const pistas = content.pistas ?? [];

  useEffect(() => {
    const el = listRef.current;
    if (el && typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight });
  }, [messages, typing, hints]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const texto = draft.trim();
    if (!texto || typing || done) return;
    const tempId = `tmp-${Date.now()}`;
    const optimistic: ChatMessage = { id: tempId, role: 'servidor', isAi: false, texto, creadoEn: new Date().toISOString() };
    setMessages((m) => [...m, optimistic]);
    setDraft('');
    setTyping(true);
    setError(null);
    try {
      const res = await api.practiceTurn(attempt.id, { texto, modo: 'chat' });
      setMessages((m) => {
        const withoutTemp = res.mensajes.some((x) => x.role === 'servidor') ? m.filter((x) => x.id !== tempId) : m;
        return [...withoutTemp, ...res.mensajes];
      });
      if (res.listo) setDone(true);
    } catch (err) {
      setMessages((m) => m.filter((x) => x.id !== tempId));
      setDraft(texto);
      setError(errorText(err));
    } finally {
      setTyping(false);
      inputRef.current?.focus();
    }
  };

  const finish = async () => {
    setFinishing(true);
    setError(null);
    try {
      const res = await api.practiceFinish(attempt.id);
      navigate(`/app/devolucion/${res.attemptId}`, { state: { propuesta: res.propuesta } });
    } catch (err) {
      setError(errorText(err));
      setFinishing(false);
    }
  };

  return (
    <div className="convo-page">
      <PageHeader
        title="Práctica con ciudadana simulada"
        subtitle="Habla o escribe. Sofía no interviene salvo que le pidas una pista."
        srOnlyOnMobile
        docTitle="Práctica con ciudadana simulada"
      />
      <div className="convo-grid">
        <section className="chat" aria-labelledby="chat-who">
          <header className="chat__head">
            <Link to="/app/practicar" className="sg-iconbtn sg-iconbtn--plain chat__back" aria-label="Volver a Practicar">
              <ChevronLeft size={24} aria-hidden="true" />
            </Link>
            <Avatar name={`${name} S`} size={42} decorative className="chat__avatar" />
            <div className="grow">
              <b id="chat-who" className="chat__name">
                {name} <span className="sg-sr-only">· {personaRole(caso.personaSimulada)}</span> <AiTag />
              </b>
              <span className="sg-t-s chat__case">Caso: {caso.titulo}</span>
            </div>
            <Badge tone="ai" className="chat__badge">
              Simulada con IA
            </Badge>
            <Stepper steps={STEPS} current={2} className="chat__steps" />
            <IconButton
              label="Pedir una pista a Sofía"
              icon={<Lightbulb size={22} />}
              variant="ai"
              className="chat__hint-btn"
              onClick={() => setHints((h) => Math.min(Math.max(h, 0) + 1, Math.max(1, pistas.length)))}
              disabled={pistas.length === 0 || hints >= pistas.length}
            />
          </header>
          <div className="chat__scroll" ref={listRef}>
            <div className="chat__list" role="log" aria-live="polite" aria-label="Conversación">
              <p className="chat__sys">
                Práctica con una ciudadana simulada con IA. Sofía te escucha y tu mentora valida la evaluación al final.
              </p>
              {messages.map((m, i) => (
                <MessageView key={m.id} m={m} name={name} toolAfter={i === 1 && content.tramite ? content.tramite : undefined} />
              ))}
              {pistas.slice(0, hints).map((p, i) => (
                <div key={p} className="chat__hint">
                  <SofiaAvatar size={32} decorative />
                  <div>
                    <b className="row-center chat__hint-title">
                      Pista de Sofía {i + 1} <AiTag />
                    </b>
                    <p>{p}</p>
                  </div>
                </div>
              ))}
              {typing ? (
                <p className="chat__typing sg-t-s" role="status">
                  {name} está escribiendo…
                </p>
              ) : null}
              {done ? (
                <p className="chat__sys" role="status">
                  {name} cerró la conversación. Termina para ver la evaluación propuesta por la IA.
                </p>
              ) : null}
            </div>
          </div>
          <div className="chat__foot">
            {notice ? (
              <p className="chat__notice sg-t-s" role="status">
                {notice}
                <button type="button" className="link-strong link-btn" onClick={onNoticeClose}>
                  Entendido
                </button>
              </p>
            ) : null}
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
            {canFinish ? (
              <div className="chat__end">
                <Button variant="ok" size="sm" onClick={() => void finish()} disabled={finishing || typing}>
                  {finishing ? 'Preparando la evaluación…' : 'Terminar y ver mi evaluación'}
                </Button>
              </div>
            ) : null}
            <form className="composer" onSubmit={send}>
              <IconButton label="Responder con voz" icon={<Mic size={22} />} variant="ai" size="lg" onClick={onVoice} disabled={done} />
              <input
                ref={inputRef}
                className="composer__input"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={done ? 'La conversación terminó' : `Responde a ${name}`}
                aria-label="Tu respuesta"
                disabled={done}
                autoComplete="off"
              />
              <IconButton type="submit" label="Enviar" icon={<SendHorizontal size={22} />} variant="cta" size="lg" disabled={!draft.trim() || typing || done} />
            </form>
          </div>
        </section>
        <aside className="convo-aside" aria-label="Apoyo de la práctica">
          <Card tone="ai" className="stack-card">
            <div className="row-center">
              <SofiaAvatar size={40} decorative />
              <div>
                <b className="row-center">
                  Pistas de Sofía <AiTag />
                </b>
                <p className="sg-t-s sofia-side__role">Solo si las pides</p>
              </div>
            </div>
            {hints > 0 ? <p className="sg-t-s">{pistas[hints - 1]}</p> : <p className="sg-t-s sg-muted">Usa el bombillo del chat cuando la necesites.</p>}
          </Card>
          {content.practicando?.length ? (
            <Card className="stack-card">
              <b>Lo que estás practicando</b>
              <ul className="plain-list">
                {content.practicando.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <p className="sg-t-s sg-muted">La IA propone una evaluación al final y tu mentora la valida.</p>
            </Card>
          ) : null}
          <p className="sg-t-s sg-muted">
            <Badge tone="lock">Ejemplo de interfaz · los casos reales los define el equipo</Badge>
          </p>
        </aside>
      </div>
    </div>
  );
}

function MessageView({ m, name, toolAfter }: { m: ChatMessage; name: string; toolAfter?: { nombre: string; fuente: string } }) {
  const bubble =
    m.role === 'servidor' ? (
      <Bubble from="own" meta={m.t}>
        {m.texto}
      </Bubble>
    ) : m.isAi ? (
      <Bubble from="ai" author={m.role === 'sofia' ? 'Sofía' : `${name} · ciudadana simulada`} meta={m.t}>
        {m.texto}
      </Bubble>
    ) : (
      <p className="chat__sys">{m.texto}</p>
    );
  return (
    <>
      {bubble}
      {toolAfter ? (
        <p className="chat__tool">
          Servigov revisó {toolAfter.nombre} · Fuente: {toolAfter.fuente}
        </p>
      ) : null}
    </>
  );
}
