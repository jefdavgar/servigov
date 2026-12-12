import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronLeft, Mic, MicOff, SendHorizontal, UserRound } from 'lucide-react';
import { cx } from '@servigov/ui';
import type { PttEstado } from '../voz';

/*
 * Piezas de las pantallas de llamada (M08 diagnóstico, M13 clase en vivo, M18 práctica por voz):
 * fondo oscuro, transcripción en vivo, botón de pulsar para hablar y siempre la salida a chat.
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

export function CallTop({ back, backLabel, right, badge = 'Práctica' }: { back: string; backLabel: string; right?: ReactNode; badge?: string }) {
  return (
    <div className="call__top">
      <Link to={back} className="call__back" aria-label={backLabel}>
        <ChevronLeft size={24} aria-hidden="true" />
      </Link>
      <span className="call__badge">{badge}</span>
      <span className="call__right sg-num">{right}</span>
    </div>
  );
}

/** Persona simulada (o Sofía) con su marca de IA. */
export function CallWho({ avatar, name, role }: { avatar: ReactNode; name: string; role: string }) {
  return (
    <div className="call__who">
      {avatar}
      <b className="call__name">
        {name}
      </b>
      <span className="call__role">{role}</span>
    </div>
  );
}

/** Inicial del nombre; sin nombre propio (diagnóstico), una figura genérica. */
export const CitizenFace = ({ name }: { name?: string }) => (
  <span className="call__face" aria-hidden="true">
    {name?.trim() ? name.trim()[0]!.toUpperCase() : <UserRound size={36} />}
  </span>
);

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

/** Silenciar el micrófono propio en la llamada sin botones. */
export function MicBoton({ apagado, onClick }: { apagado: boolean; onClick: () => void }) {
  return (
    <button type="button" className={cx('call__ctl', apagado && 'call__ctl--off')} aria-label="Silenciar mi micrófono" aria-pressed={apagado} onClick={onClick}>
      {apagado ? <MicOff size={22} aria-hidden="true" /> : <Mic size={22} aria-hidden="true" />}
    </button>
  );
}

export function PttButton({ estado, onClick, disabled, nivel }: { estado: PttEstado; onClick: () => void; disabled?: boolean; nivel?: number }) {
  return (
    <button
      type="button"
      className={cx('call__ptt', estado === 'escuchando' && 'call__ptt--rec', nivel !== undefined && 'call__ptt--nivel')}
      style={nivel !== undefined ? ({ ['--nivel' as string]: String(estado === 'escuchando' ? nivel : 0) } as React.CSSProperties) : undefined}
      aria-label={PTT_LABEL[estado]}
      aria-pressed={estado === 'escuchando'}
      onClick={onClick}
      disabled={disabled || estado === 'procesando' || estado === 'conectando'}
    >
      {estado === 'escuchando' ? <SendHorizontal size={34} aria-hidden="true" /> : <Mic size={34} aria-hidden="true" />}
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
