import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Keyboard, Mic, Route as RouteIcon, Sparkles, Video } from 'lucide-react';
import type { ChatMessage, DiagnosticFinishResponse, Mode } from '@servigov/contracts';
import { Badge, Button, buttonClass, Card, SofiaAvatar } from '@servigov/ui';
import { api } from '../../api';
import { AvatarPersonaje } from '../../components/AvatarPersonaje';
import { ayudaLlamada, CallComposer, CallEstado, CallPersonaje, CallPrivacidad, CallScreen, CallTop, CallTranscript, estadoAvatar, estadoLlamada, MicBoton, PTT_STATUS, PttButton, type CallLineData } from '../../components/Call';
import { useDocTitle } from '../../components/PageHeader';
import { errorText } from '../../lib/useLoad';
import { SilenciarBoton, usePulsarParaHablar, useRespuestaHablada, VOZ_MOTIVO_TEXTO, type VozMotivo } from '../../voz';

/** Lo que «dice» la voz simulada en cada caso del diagnóstico. */
const GUION_VOZ = [
  'Lamento que le haya tocado venir otra vez, sé que le costó. Le explico qué papel falta.',
  'Es el recibo de un servicio público. Se lo dejo escrito y lo puede enviar por correo, sin venir otra vez.',
  'Claro, don Jairo. Le ayudo a radicar la petición por teléfono, paso a paso.',
  'Hay otra forma: lo radicamos ahora por esta llamada y le doy un número para hacer seguimiento. ¿Le quedó claro?',
  'Entiendo la preocupación. Primero le explico cómo descargar el recibo en la página oficial.',
  'Le piden el número del predio, que sale en la escritura. No quiero darle una fecha que no sea cierta: lo confirmo en la ficha del trámite.',
];

interface Live {
  id: string;
  total: number;
  caso: number;
  mensajes: ChatMessage[];
  listo: boolean;
}

/**
 * M07 invitación → M08 diagnóstico en vivo (3 casos, voz con alternativa por chat) → M09 ruta
 * sugerida. Nunca muestra una nota: solo fortalezas, focos y la ruta que confirma la mentora.
 */
export function DiagnosticPage() {
  const [live, setLive] = useState<Live | null>(null);
  const [mode, setMode] = useState<Mode>('voz');
  const [result, setResult] = useState<DiagnosticFinishResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const start = async (modo: Mode) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.diagnosticStart({ modo });
      setMode(modo);
      setLive({ id: res.diagnosticoId, total: res.totalCasos, caso: res.casoActual, mensajes: res.mensajes, listo: false });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (result) return <DiagnosticResult result={result} />;
  if (live) return <DiagnosticLive live={live} setLive={setLive} mode={mode} setMode={setMode} onDone={setResult} />;
  return <DiagnosticInvite onStart={(m) => void start(m)} busy={busy} error={error} />;
}

// ---------- M07 · Invitación ----------
function DiagnosticInvite({ onStart, busy, error }: { onStart: (m: Mode) => void; busy: boolean; error: string | null }) {
  useDocTitle('Diagnóstico inicial');
  return (
    <div className="welcome diag">
      <div className="welcome__top">
        <span className="auth-top__spacer" />
        <span className="sg-t-s sg-muted">Antes de empezar</span>
        <Link to="/app" className="link-muted">
          Después
        </Link>
      </div>
      <main id="contenido" className="welcome__body diag__body">
        <section className="welcome__slide" aria-labelledby="diag-title">
          <span className="diag__sofia">
            <SofiaAvatar size={150} />
          </span>
          <p className="sg-eyebrow">Diagnóstico de 3 minutos</p>
          <h1 id="diag-title" className="sg-t-l">
            No te vamos a enseñar lo que ya sabes
          </h1>
          <p className="sg-muted">Atiende 3 casos cortos por voz, como en tu puesto. Con eso armamos una ruta solo con lo que te sirve.</p>
        </section>
        <Card className="stack-card diag__facts">
          <div className="row-center">
            <span className="tile-icon tile-icon--t" aria-hidden="true">
              <Video size={20} />
            </span>
            <p className="sg-t-s grow">
              <b>3 casos de un minuto.</b> Un ciudadano te habla y tú respondes.
            </p>
          </div>
          <div className="row-center">
            <span className="tile-icon tile-icon--a" aria-hidden="true">
              <Sparkles size={20} />
            </span>
            <p className="sg-t-s grow">
              <b>No es un examen.</b> No cuenta para tu certificado ni lo ve tu líder como nota.
            </p>
          </div>
          <div className="row-center">
            <span className="tile-icon tile-icon--g" aria-hidden="true">
              <RouteIcon size={20} />
            </span>
            <p className="sg-t-s grow">
              <b>Te saltas lo que dominas.</b> La ruta queda sugerida y tu mentora la confirmará.
            </p>
          </div>
        </Card>
      </main>
      <div className="welcome__foot">
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <Button variant="ok" block onClick={() => onStart('voz')} disabled={busy}>
          <Mic size={20} aria-hidden="true" /> {busy ? 'Preparando…' : 'Empezar por voz'}
        </Button>
        <button type="button" className="link-strong link-btn diag__center" onClick={() => onStart('chat')} disabled={busy}>
          Prefiero hacerlo por chat
        </button>
      </div>
    </div>
  );
}

// ---------- M08 · Diagnóstico en vivo ----------
const caseTag = (m: ChatMessage | undefined) => (m ? m.texto.replace(/:\s*/, ' · ') : '');

function DiagnosticLive({
  live,
  setLive,
  mode,
  setMode,
  onDone,
}: {
  live: Live;
  setLive: (fn: (l: Live | null) => Live | null) => void;
  mode: Mode;
  setMode: (m: Mode) => void;
  onDone: (r: DiagnosticFinishResponse) => void;
}) {
  useDocTitle('Diagnóstico en vivo');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const voz = useRespuestaHablada();

  const lastSys = live.mensajes.map((m) => m.role).lastIndexOf('sistema');
  const current = live.mensajes.slice(lastSys + 1);
  const sofia = live.mensajes.find((m) => m.role === 'sofia');
  const tag = live.listo ? 'Listo' : caseTag(live.mensajes[lastSys]);

  useEffect(() => {
    heading.current?.focus();
  }, [lastSys]);

  const send = useCallback(
    async (texto: string, modo: Mode) => {
      const t = texto.trim();
      if (!t || sending) return;
      setSending(true);
      setError(null);
      try {
        const res = await api.diagnosticTurn(live.id, { texto: t, modo });
        setLive((l) => (l ? { ...l, mensajes: [...l.mensajes, ...res.mensajes], caso: res.casoActual, listo: res.listo } : l));
        // Por voz, cada ciudadano responde hablando; el texto queda igual en pantalla.
        voz.reproducir(res.mensajes);
        setDraft('');
      } catch (e) {
        setError(errorText(e));
      } finally {
        setSending(false);
      }
    },
    [live.id, sending, setLive, voz],
  );

  const toChat = useCallback(
    (motivo: VozMotivo) => {
      voz.detener();
      setMode('chat');
      setNotice(VOZ_MOTIVO_TEXTO[motivo]);
    },
    [setMode, voz],
  );
  const ptt = usePulsarParaHablar(
    { proposito: 'diagnostico', refId: live.id, guion: GUION_VOZ, manosLibres: true },
    { onTexto: (t) => send(t, 'voz'), onFallo: toChat, pausado: sending || voz.hablando || mode !== 'voz' || live.listo },
  );

  const finish = async () => {
    setSending(true);
    setError(null);
    try {
      onDone(await api.diagnosticFinish(live.id));
    } catch (e) {
      setError(errorText(e));
      setSending(false);
    }
  };

  const lines: CallLineData[] = current.map((m) => ({
    id: m.id,
    who: m.isAi ? 'ia' : 'yo',
    label: m.isAi ? 'Ciudadano simulado' : 'Tú',
    texto: m.texto,
  }));
  if (ptt.estado !== 'lista' || ptt.parcial) lines.push({ id: 'live', who: 'yo', label: ptt.micApagado ? 'Tú · en pausa' : 'Tú · escuchando', texto: ptt.parcial || '…', live: true });
  const casoN = live.listo ? live.total + 1 : live.caso;
  const status = ptt.manosLibres
    ? estadoLlamada({ quien: 'El ciudadano', enviando: sending, hablando: voz.hablando, micApagado: ptt.micApagado, estado: ptt.estado, manosLibres: true })
    : sending
      ? 'Enviando…'
      : voz.hablando
        ? 'Hablando…'
        : PTT_STATUS[ptt.estado];
  const cara = live.listo || mode !== 'voz' ? 'reposo' : estadoAvatar({ enviando: sending, hablando: voz.hablando, estado: ptt.estado });

  return (
    <CallScreen label="Diagnóstico en vivo">
      <CallTop back="/bienvenida/diagnostico" backLabel="Salir del diagnóstico" title="Ciudadano" subtitle="Diagnóstico · En vivo" />
      <div className="call__progress">
        <ol className="call__dots" aria-label={`Caso ${Math.min(casoN, live.total)} de ${live.total}`}>
          {Array.from({ length: live.total }, (_, k) => (
            <li key={k} data-s={k + 1 < casoN ? 'ok' : k + 1 === casoN ? 'on' : ''} />
          ))}
        </ol>
        <h1 ref={heading} tabIndex={-1} className="call__tag">
          {tag}
        </h1>
      </div>
      <CallPersonaje
        avatar={
          // Cada caso trae otra persona: otra cara.
          <AvatarPersonaje nombre="Ciudadano" rol="ciudadano" semilla={`diagnostico-${Math.min(casoN, live.total)}`} estado={cara} nivel={ptt.nivel} nivelVoz={voz.nivelSalida} />
        }
        estado={live.listo || mode !== 'voz' ? undefined : status}
      />
      <CallTranscript lines={lines} />
      {sofia ? (
        <div className="call__card">
          <SofiaAvatar size={32} decorative />
          <p>
            <b>Sofía (IA):</b> En el diagnóstico Sofía no da pistas. Responde como lo harías en tu puesto.
          </p>
        </div>
      ) : null}
      {notice ? (
        <p className="call__notice" role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="call__notice" role="alert">
          {error}
        </p>
      ) : null}
      <div className="call__foot">
        {live.listo ? (
          <>
            <p className="call__status">Respuestas guardadas</p>
            <Button variant="ok" onClick={() => void finish()} disabled={sending}>
              {sending ? 'Armando tu ruta…' : 'Ver mi ruta personalizada'}
            </Button>
          </>
        ) : mode === 'voz' ? (
          <>
            <div className="call__bar">
              <PttButton
                estado={ptt.estado}
                onClick={() => void ptt.alternar()}
                disabled={sending || voz.hablando || (ptt.micApagado && !ptt.parcial)}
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
              <button
                type="button"
                className="call__switch"
                onClick={() => {
                  ptt.cancelar();
                  voz.detener();
                  setMode('chat');
                }}
              >
                <Keyboard size={18} aria-hidden="true" /> Responder escribiendo
              </button>
            </div>
            <CallPrivacidad />
          </>
        ) : (
          <>
            <CallComposer value={draft} onChange={setDraft} onSend={() => void send(draft, 'chat')} placeholder="Escribe tu respuesta" disabled={sending} />
            <button
              type="button"
              className="call__switch"
              onClick={() => {
                setNotice(null);
                setMode('voz');
              }}
            >
              <Mic size={18} aria-hidden="true" /> Responder con voz
            </button>
          </>
        )}
      </div>
    </CallScreen>
  );
}

// ---------- M09 · Ruta sugerida ----------
const CRITERIA_ORDER = ['empatía', 'claridad', 'información correcta', 'cierre'];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Frase del resultado armada desde fortalezas y focos: nunca dice que falta algo si no hay focos. */
export function leadText(fortalezas: string[], focos: string[]): string {
  const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : (xs[0] ?? ''));
  if (focos.length === 0) return fortalezas.length > 0 ? 'Ya muestras lo básico; tu mentora revisa el resto.' : 'Empezamos por lo básico y avanzas a tu ritmo.';
  if (fortalezas.length === 0) return `Vamos a reforzar ${list(focos)}.`;
  return `Ya muestras ${list(fortalezas)}. Vamos a reforzar ${list(focos)}.`;
}

function DiagnosticResult({ result }: { result: DiagnosticFinishResponse }) {
  useDocTitle('Tu ruta personalizada');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const { ruta, fortalezas, focos, sugerencia } = result;
  const total = ruta.unidades.length;
  const tuyas = ruta.unidades.filter((u) => u.estado !== 'saltada').length;
  const paraPersona = new Set(sugerencia?.paraPersona ?? []);
  const shown = CRITERIA_ORDER.filter((c) => fortalezas.includes(c) || focos.includes(c));

  return (
    <div className="welcome diag">
      <div className="welcome__top">
        <span className="auth-top__spacer" />
        <span className="sg-t-s sg-muted">Tu diagnóstico</span>
        <span className="auth-top__spacer" />
      </div>
      <main id="contenido" className="welcome__body diag__result">
        <section className="sg-card sg-card--hero diag__hero" aria-labelledby="res-title">
          <span className="sg-t-xs diag__eyebrow">Tu ruta personalizada</span>
          <h1 id="res-title" ref={heading} tabIndex={-1} className="sg-t-l">
            {tuyas < total ? `Te sugerimos ${tuyas} de ${total} unidades` : `Tu ruta sugerida tiene ${total} unidades`}
          </h1>
          <p className="diag__lead">{leadText(fortalezas, focos)}</p>
          <span className="badge-glass">
            {sugerencia && sugerencia.estado !== 'pendiente' ? 'Confirmada por tu mentora' : 'Sugerida · tu mentora la confirmará'}
          </span>
        </section>

        {shown.length > 0 ? (
          <section className="stack-section" aria-labelledby="shown-title">
            <h2 id="shown-title" className="sg-eyebrow">
              Lo que mostraste
            </h2>
            <ul className="diag__list">
              {shown.map((c) => (
                <li key={c} className="diag__row">
                  <b>{cap(c)}</b>
                  {fortalezas.includes(c) ? <Badge tone="ok">Lo mostraste</Badge> : <Badge tone="ask">Por reforzar</Badge>}
                </li>
              ))}
            </ul>
            <p className="sg-t-s sg-muted">Propuesta de la IA a partir de 3 casos. No es una nota.</p>
          </section>
        ) : null}

        <section className="stack-section" aria-labelledby="route-title">
          <h2 id="route-title" className="sg-eyebrow">
            Tu ruta
          </h2>
          <ul className="diag__list">
            {ruta.unidades.map((u) => (
              <li key={u.unidad.id} className="diag__row">
                <span className="stack-tight">
                  <b>{u.unidad.titulo}</b>
                  <span className="sg-t-s sg-muted">
                    {u.estado === 'saltada'
                      ? 'Opcional · la confirma tu mentora'
                      : paraPersona.has(u.unidad.id)
                        ? 'Opcional · la decide tu mentora'
                        : `${u.lecciones.length} lecciones${u.obligatoria ? '' : ' · opcional'}`}
                  </span>
                </span>
                {u.estado === 'saltada' ? <Badge tone="lock">Sugerida para saltar</Badge> : <Badge tone="now">Para ti</Badge>}
              </li>
            ))}
          </ul>
          <p className="sg-t-s sg-muted">
            Tu mentora revisa esta ruta y puede cambiarla. Puedes abrir una unidad saltada cuando quieras.
          </p>
        </section>
      </main>
      <div className="welcome__foot">
        <Link to="/app" className={buttonClass({ block: true })}>
          Empezar mi ruta
        </Link>
      </div>
    </div>
  );
}
