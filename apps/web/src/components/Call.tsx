import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronLeft, Lock, Mic, MicOff, SendHorizontal } from 'lucide-react';
import { cx } from '@servigov/ui';
import type { PttEstado } from '../voz';
import type { EstadoAvatar } from './AvatarPersonaje';

/*
 * Piezas de las pantallas de llamada (M08 diagnóstico, M13 clase en vivo, M18 práctica por voz):
 * banda vino con el nombre, el personaje animado, transcripción sobre crema, barra con el botón
 * rojo de hablar, el estado y siempre la salida a escribir.
 */

/** `landmark={false}` dentro del portal: el shell ya tiene su `<main>`, así que la llamada es una `<section>`. */
export function CallScreen({ tone = 'cz', label, landmark = true, children }: { tone?: 'cz' | 'tutor'; label: string; landmark?: boolean; children: ReactNode }) {
  const cls = cx('call', `call--${tone}`);
  return landmark ? (
    <main id="contenido" className={cls} aria-label={label} tabIndex={-1}>
      {children}
    </main>
  ) : (
    <section className={cls} aria-label={label} tabIndex={-1}>
      {children}
    </section>
  );
}

/** Banda vino: volver, nombre de quien habla y «Práctica · En vivo»; a la derecha, ayuda o reloj. */
export function CallTop({ back, backLabel, title, subtitle, right }: { back: string; backLabel: string; title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <div className="call__top">
      <Link to={back} className="call__back" aria-label={backLabel}>
        <ChevronLeft size={26} aria-hidden="true" />
      </Link>
      <div className="call__titulo">
        <b className="call__name">{title}</b>
        {subtitle ? <span className="call__sub">{subtitle}</span> : null}
      </div>
      {right ? <div className="call__right sg-num">{right}</div> : null}
    </div>
  );
}

/**
 * Personaje grande con su estado debajo. El estado se repite abajo como región viva; aquí es
 * solo visual (texto por CSS) para no anunciarlo dos veces.
 */
export function CallPersonaje({ avatar, estado, children }: { avatar: ReactNode; estado?: string; children?: ReactNode }) {
  return (
    <div className="call__who">
      {avatar}
      {estado ? <p className="call__estado" aria-hidden="true" data-texto={estado} /> : null}
      {children}
    </div>
  );
}

export interface CallLineData {
  id: string;
  who: 'ia' | 'yo';
  label: string;
  texto: string;
  live?: boolean;
}

export function CallTranscript({ lines, label = 'Transcripción en vivo' }: { lines: CallLineData[]; label?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length]);
  return (
    <div ref={box} className="call__lines" role="log" aria-live="polite" aria-label={label} tabIndex={0}>
      {lines.map((l) => (
        <div key={l.id} className={cx('call__line', l.who === 'yo' ? 'call__line--me' : 'call__line--ai', l.live && 'call__line--live')}>
          <small>
            {l.label}
          </small>
          {l.texto}
        </div>
      ))}
    </div>
  );
}

const PTT_LABEL: Record<PttEstado, string> = { lista: 'Hablar', conectando: 'Abriendo el micrófono', escuchando: 'Enviar lo que dije', procesando: 'Procesando tu voz' };
export const PTT_STATUS: Record<PttEstado, string> = { lista: 'Tu turno: responde en voz alta', conectando: 'Abriendo el micrófono…', escuchando: 'Te está escuchando', procesando: 'Procesando…' };

/** Estado de una llamada sin botones, en pocas palabras. */
export function estadoLlamada(o: { quien: string; enviando: boolean; hablando: boolean; micApagado: boolean; estado: PttEstado; manosLibres: boolean }) {
  if (o.enviando || o.estado === 'procesando') return 'Pensando…';
  if (o.hablando) return `${o.quien} está hablando`;
  if (o.micApagado) return 'Micrófono en silencio';
  if (!o.manosLibres) return PTT_STATUS[o.estado];
  if (o.estado === 'escuchando') return 'Te escucho';
  return 'Abriendo el micrófono…';
}

/** Cómo se ve el personaje según la llamada (mismas entradas que `estadoLlamada`). */
export function estadoAvatar(o: { enviando: boolean; hablando: boolean; estado: PttEstado }): EstadoAvatar {
  if (o.enviando || o.estado === 'procesando') return 'pensando';
  if (o.hablando) return 'hablando';
  if (o.estado === 'escuchando') return 'escuchando';
  return 'reposo';
}

/** Línea de ayuda bajo el estado: qué hacer ahora, en pocas palabras. */
export function ayudaLlamada(o: { avatar: EstadoAvatar; micApagado: boolean; manosLibres: boolean; retenido?: boolean }) {
  if (o.avatar === 'pensando') return 'Un momento.';
  if (o.avatar === 'hablando') return 'Escucha; luego te toca.';
  if (o.micApagado) return o.retenido ? 'Lo que dijiste sigue aquí. Actívalo para seguir o toca el botón rojo para enviar.' : 'Activa tu micrófono para seguir.';
  if (o.avatar === 'escuchando') return o.manosLibres ? 'Haz una pausa y le llega.' : 'Toca el botón rojo para enviar.';
  return o.manosLibres ? 'El micrófono se abre solo.' : 'Toca el botón rojo y habla.';
}

/**
 * Estado de la llamada junto al botón de hablar: onda roja, estado en negrita (región viva) y
 * una línea de ayuda. `detalle` (el reloj) va fuera de la región viva para no anunciarse cada segundo.
 */
export function CallEstado({ texto, detalle, ayuda, avatar = 'reposo', nivel = 0 }: { texto: string; detalle?: string; ayuda?: string; avatar?: EstadoAvatar; nivel?: number }) {
  const style = { ['--nivel' as string]: String(avatar === 'escuchando' ? nivel : 0) } as React.CSSProperties;
  return (
    <div className="call__estado-box">
      <span className="call__onda" data-onda={avatar} style={style} aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
        <i />
      </span>
      <div className="call__estado-txt">
        <p className="call__status">
          <span role="status">{texto}</span>
          {detalle ? <span className="call__reloj"> · {detalle}</span> : null}
        </p>
        {ayuda ? <p className="call__ayuda">{ayuda}</p> : null}
      </div>
    </div>
  );
}

/** Aviso de privacidad al pie de toda llamada por voz. */
export function CallPrivacidad() {
  return (
    <p className="call__privacidad">
      <Lock size={14} aria-hidden="true" /> El audio no se guarda. No digas datos reales de ciudadanos.
    </p>
  );
}

/** Silenciar el micrófono propio en la llamada sin botones. */
export function MicBoton({ apagado, onClick }: { apagado: boolean; onClick: () => void }) {
  return (
    <button type="button" className={cx('call__ctl', apagado && 'call__ctl--off')} aria-label="Silenciar mi micrófono" aria-pressed={apagado} onClick={onClick}>
      {apagado ? <MicOff size={22} aria-hidden="true" /> : <Mic size={22} aria-hidden="true" />}
    </button>
  );
}

export function PttButton({ estado, onClick, disabled, nivel, enviaRetenido }: { estado: PttEstado; onClick: () => void; disabled?: boolean; nivel?: number; enviaRetenido?: boolean }) {
  // Micrófono en silencio con algo ya dicho: el botón envía eso.
  const enviar = estado === 'escuchando' || !!enviaRetenido;
  return (
    <button
      type="button"
      className={cx('call__ptt', estado === 'escuchando' && 'call__ptt--rec', nivel !== undefined && 'call__ptt--nivel')}
      style={nivel !== undefined ? ({ ['--nivel' as string]: String(estado === 'escuchando' ? nivel : 0) } as React.CSSProperties) : undefined}
      aria-label={enviaRetenido && estado === 'lista' ? 'Enviar lo que dije' : PTT_LABEL[estado]}
      aria-pressed={estado === 'escuchando'}
      onClick={onClick}
      disabled={disabled || estado === 'procesando' || estado === 'conectando'}
    >
      {enviar ? <SendHorizontal size={34} aria-hidden="true" /> : <Mic size={34} aria-hidden="true" />}
    </button>
  );
}

/** Responder escribiendo dentro de la llamada (alternativa a la voz). */
export function CallComposer({
  value,
  onChange,
  onSend,
  placeholder,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  placeholder: string;
  disabled?: boolean;
}) {
  return (
    <form
      className="call__composer"
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled) onSend();
      }}
    >
      <input
        className="composer__input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Tu respuesta"
        placeholder={placeholder}
        autoComplete="off"
        // eslint-disable-next-line jsx-a11y/no-autofocus -- la persona acaba de elegir escribir
        autoFocus
      />
      <button type="submit" className="sg-iconbtn sg-iconbtn--cta sg-iconbtn--lg" aria-label="Enviar" disabled={disabled || !value.trim()}>
        <SendHorizontal size={22} aria-hidden="true" />
      </button>
    </form>
  );
}
