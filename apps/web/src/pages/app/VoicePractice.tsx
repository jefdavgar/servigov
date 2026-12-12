import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ChevronLeft, Keyboard, Lightbulb, MessageSquareText, PhoneOff, ShieldCheck } from 'lucide-react';
import type { Case, ChatMessage } from '@servigov/contracts';
import { Button, Card, SofiaAvatar } from '@servigov/ui';
import { api } from '../../api';
import { CallScreen, CallTop, CallTranscript, CallWho, CitizenFace, estadoLlamada, MicBoton, PttButton, type CallLineData } from '../../components/Call';
import { PageHeader, useDocTitle } from '../../components/PageHeader';
import { useImmersive } from '../../lib/useImmersive';
import { errorText } from '../../lib/useLoad';
import { SilenciarBoton, usePulsarParaHablar, useRespuestaHablada, type VozMotivo } from '../../voz';

/** Criterios de la rúbrica con la frase del tablero M17. */
const CRITERIA = [
  { id: 'empatia', nombre: 'Empatía', desc: 'Nombras lo que siente y lo que perdió.' },
  { id: 'claridad', nombre: 'Claridad', desc: 'Frases cortas, sin términos técnicos.' },
  { id: 'informacion_correcta', nombre: 'Información correcta', desc: 'Lo que dices del trámite es cierto.' },
  { id: 'cierre', nombre: 'Cierre', desc: 'Deja claro qué sigue y cuándo.' },
] as const;

export const personaName = (p: string | undefined) => (p ?? 'Ciudadana').split(/[,:]/)[0]!.trim();
/** «ciudadano» o «ciudadana» según lo que diga el caso (por defecto femenino, como el tablero). */
export const personaRole = (p: string | undefined) => (/\bciudadano\b/i.test(p ?? '') ? 'ciudadano' : 'ciudadana');

// ---------- M17 · Caso de voz ----------
export function VoiceCaseContext({ caso, onCall, onChat }: { caso: Case; onCall: () => void; onChat: () => void }) {
  useImmersive();
  const name = personaName(caso.personaSimulada);
  const role = personaRole(caso.personaSimulada);
  return (
    <div className="case-page voice-case imm-page">
      <div className="imm-top">
        <Link to="/app/practicar" className="sg-iconbtn sg-iconbtn--plain" aria-label="Volver a practicar">
          <ChevronLeft size={24} aria-hidden="true" />
        </Link>
        <span className="sg-t-s sg-muted">Práctica en vivo por voz</span>
        <span className="imm-top__spacer" aria-hidden="true" />
      </div>
      <PageHeader title="Práctica en vivo por voz" subtitle="Atiende la llamada como en tu puesto." srOnlyOnMobile docTitle={`Caso de voz · ${caso.titulo}`} />
      <section className="sg-card sg-card--sea voice-case__card" aria-labelledby="vcase-title">
        <span className="sg-eyebrow">Caso de ejemplo</span>
        <h2 id="vcase-title" className="sg-t-m">
          {caso.titulo}
        </h2>
        <dl className="voice-case__facts">
          <div>
            <dt>Quién te habla:</dt>
            <dd>
              {name}, {role}
            </dd>
          </div>
          <div>
            <dt>Cómo llega:</dt>
            <dd>{caso.situacion}</dd>
          </div>
          <div>
            <dt>Tu meta:</dt>
            <dd>{caso.objetivo}</dd>
          </div>
        </dl>
      </section>
      <section className="stack-section" aria-labelledby="crit-title">
        <h3 id="crit-title" className="sg-eyebrow">
          Te evaluamos en
        </h3>
        <ul className="voice-case__crit">
          {CRITERIA.map((c) => (
            <li key={c.id}>
              <b>{c.nombre}</b>
              <span className="sg-t-s sg-muted">{c.desc}</span>
            </li>
          ))}
        </ul>
      </section>
      <Card tone="ai" className="row-card">
        <span className="tile-icon tile-icon--v" aria-hidden="true">
          <ShieldCheck size={22} />
        </span>
        <p className="sg-t-s">
          {name} es un personaje de práctica. Tu mentora valida la evaluación.
        </p>
      </Card>
      <div className="case-actions imm-foot">
        <Button variant="ok" onClick={onCall}>
          Contestar la llamada
        </Button>
        <button type="button" className="link-strong link-btn" onClick={onChat}>
          ¿No puedes hablar ahora? Practica por chat
        </button>
      </div>
    </div>
  );
}

// ---------- M18 · Voz en vivo ----------
const EMO_LABEL: Record<number, string> = { 4: 'Molesta', 3: 'Dudando', 2: 'Más tranquila', 1: 'Tranquila' };
const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

export function VoiceCall({
  caso,
  attemptId,
  messages,
  setMessages,
  pistas,
  onFallback,
}: {
  caso: Case;
  attemptId: string;
  messages: ChatMessage[];
  setMessages: (fn: (m: ChatMessage[]) => ChatMessage[]) => void;
  pistas: string[];
  onFallback: (motivo: VozMotivo | null) => void;
}) {
  useDocTitle('Práctica en vivo por voz');
  useImmersive();
  const name = personaName(caso.personaSimulada);
  const navigate = useNavigate();
  const [emo, setEmo] = useState(4);
  const [done, setDone] = useState(false);
  const [sending, setSending] = useState(false);
  const [hint, setHint] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [secs, setSecs] = useState(0);
  const finishing = useRef(false);
  const voz = useRespuestaHablada();

  // Al contestar, el ciudadano saluda hablando (el toque en «Contestar» habilita el audio).
  const saludo = useRef(false);
  useEffect(() => {
    if (saludo.current) return;
    saludo.current = true;
    voz.reproducir(messages.slice(-1));
  }, [messages, voz]);

  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [done]);

  const send = useCallback(
    async (texto: string) => {
      const t = texto.trim();
      if (!t) return;
      setSending(true);
      setError(null);
      try {
        const res = await api.practiceTurn(attemptId, { texto: t, modo: 'voz' });
        setMessages((m) => [...m, ...res.mensajes]);
        // El ciudadano responde hablando; el texto queda igual en la transcripción.
        voz.reproducir(res.mensajes);
        if (res.emocion) setEmo(res.emocion);
        if (res.listo) setDone(true);
      } catch (e) {
        setError(errorText(e));
      } finally {
        setSending(false);
      }
    },
    [attemptId, setMessages, voz],
  );

  // Lo último que dijo el personaje: contexto para afinar la transcripción.
  const ultimoRef = useRef<string | undefined>(undefined);
  ultimoRef.current = [...messages].reverse().find((m) => m.isAi)?.texto;
  // Llamada sin botones: el micrófono se abre solo y se pausa mientras Rosa habla o se envía el turno.
  const ptt = usePulsarParaHablar(
    { proposito: 'practica', refId: caso.id, manosLibres: true, ultimo: () => ultimoRef.current },
    { onTexto: send, onFallo: onFallback, pausado: sending || voz.hablando || done },
  );

  const finish = async () => {
    if (finishing.current) return;
    finishing.current = true;
    setSending(true);
    setError(null);
    try {
      const res = await api.practiceFinish(attemptId);
      navigate(`/app/devolucion/${res.attemptId}`, { state: { propuesta: res.propuesta } });
    } catch (e) {
      finishing.current = false;
      setError(errorText(e));
      setSending(false);
    }
  };

  const own = messages.filter((m) => m.role === 'servidor').length;
  const lines: CallLineData[] = messages
    .filter((m) => m.role !== 'sistema')
    .map((m) => ({ id: m.id, who: m.isAi ? 'ia' : 'yo', label: m.isAi ? name : 'Tú', texto: m.texto }));
  if (ptt.estado === 'escuchando' || ptt.estado === 'procesando' || ptt.parcial)
    lines.push({ id: 'live', who: 'yo', label: 'Tú · escuchando', texto: ptt.parcial || '…', live: true });
  const status = done
    ? 'Llamada terminada'
    : estadoLlamada({ quien: name, enviando: sending, hablando: voz.hablando, micApagado: ptt.micApagado, estado: ptt.estado, manosLibres: ptt.manosLibres });

  return (
    <CallScreen label={`Llamada con ${name}`} landmark={false}>
      <CallTop back="/app/practicar" backLabel="Salir de la llamada" right={clock(secs)} />
      <h1 className="sg-sr-only">Práctica en vivo por voz con {name}</h1>
      <CallWho avatar={<CitizenFace name={name} />} name={name} role="Práctica" />
      <div className="call__emo-wrap">
        <div className="call__emo" role="img" aria-label={`Cómo se siente: ${EMO_LABEL[emo]}`}>
          <div className="call__emo-head">
            <span>Cómo se siente</span>
            <b>{EMO_LABEL[emo]}</b>
          </div>
          <div className="call__emo-bar" data-e={emo} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
      </div>
      <CallTranscript lines={lines} />
      {hint > 0 ? (
        <div className="call__card">
          <SofiaAvatar size={32} decorative />
          <p>
            <b>Pista de Sofía (IA):</b> {pistas[hint - 1]}
          </p>
        </div>
      ) : null}
      {error ? (
        <p className="call__notice" role="alert">
          {error}
        </p>
      ) : null}
      <div className="call__foot">
        <div className="call__status-row">
          <p className="call__status" role="status">
            {status}
          </p>
          {ptt.manosLibres ? <MicBoton apagado={ptt.micApagado} onClick={ptt.alternarMic} /> : null}
          <SilenciarBoton silencio={voz.silencio} onClick={voz.alternarSilencio} />
        </div>
        {done ? (
          <Button variant="ok" onClick={() => void finish()} disabled={sending}>
            {sending ? 'Preparando la evaluación…' : 'Ver mi evaluación'}
          </Button>
        ) : (
          <div className="call__ctls">
            <button
              type="button"
              className="call__ctl"
              aria-label="Pedir una pista a Sofía"
              onClick={() => setHint((h) => Math.min(h + 1, pistas.length))}
              disabled={pistas.length === 0 || hint >= pistas.length}
            >
              <Lightbulb size={24} aria-hidden="true" />
            </button>
            <PttButton
              estado={ptt.estado}
              onClick={() => void ptt.alternar()}
              disabled={sending || voz.hablando || ptt.micApagado}
              {...(ptt.manosLibres ? { nivel: ptt.nivel } : {})}
            />
            <button
              type="button"
              className="call__ctl call__ctl--end"
              aria-label="Colgar y ver mi evaluación"
              onClick={() => {
                ptt.cancelar();
                voz.detener();
                if (own > 0) void finish();
                else navigate('/app/practicar');
              }}
            >
              <PhoneOff size={24} aria-hidden="true" />
            </button>
          </div>
        )}
        {!done ? (
          <button
            type="button"
            className="call__switch"
            onClick={() => {
              ptt.cancelar();
              voz.detener();
              onFallback(null);
            }}
          >
            <Keyboard size={16} aria-hidden="true" /> Responder escribiendo
          </button>
        ) : (
          <Link to="/app/practicar" className="call__switch">
            <MessageSquareText size={16} aria-hidden="true" /> Volver a Practicar
          </Link>
        )}
      </div>
    </CallScreen>
  );
}
