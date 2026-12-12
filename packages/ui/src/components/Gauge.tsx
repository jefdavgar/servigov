import type { CSSProperties, ReactNode } from 'react';
import { cx } from './cx';

export interface GaugeProps {
  /** 0 a 100. */
  value: number;
  /** Nombre accesible, p. ej. «Propuesta de la IA». */
  label: string;
  /** Texto bajo el número (por defecto «de 100»). */
  caption?: ReactNode;
  size?: 'md' | 'lg';
  className?: string;
}

/** Medidor circular de puntaje (prototipo `gauge`). */
export function Gauge({ value, label, caption = 'de 100', size = 'md', className }: GaugeProps) {
  const v = Math.round(Math.min(100, Math.max(0, value)));
  const style = { '--v': v } as CSSProperties;
  return (
    <div className={cx('sg-gauge', size === 'lg' && 'sg-gauge--lg', className)} style={style} role="img" aria-label={`${label}: ${v} de 100`}>
      <span className="sg-gauge__inner" aria-hidden="true">
        <b className="sg-gauge__value sg-num">{v}</b>
        <span className="sg-gauge__caption">{caption}</span>
      </span>
    </div>
  );
}
