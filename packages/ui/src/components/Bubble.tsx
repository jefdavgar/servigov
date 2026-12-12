import type { ReactNode } from 'react';
import { AiTag } from './AiTag';
import { cx } from './cx';

export interface BubbleProps {
  /** `own`: mensaje propio (verde menta, a la derecha). `ai`: Sofía o ciudadano simulado. */
  from: 'own' | 'ai';
  /** Nombre visible del agente (solo `ai`), p. ej. «Sofía». */
  author?: string;
  /** Hora o marca «m:ss». */
  meta?: string;
  children: ReactNode;
  className?: string;
}

export function Bubble({ from, author, meta, children, className }: BubbleProps) {
  return (
    <div className={cx('sg-bubble', `sg-bubble--${from}`, className)}>
      {from === 'ai' ? (
        <span className="sg-bubble__who">
          {author ?? 'Asistente'} <AiTag />
        </span>
      ) : (
        <span className="sg-sr-only">Tú:</span>
      )}
      <div>{children}</div>
      {meta ? <span className="sg-bubble__meta sg-num">{meta}</span> : null}
    </div>
  );
}
