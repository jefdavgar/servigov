import { cx } from './cx';

export interface ProgressBarProps {
  /** 0 a 100. */
  value: number;
  /** Nombre accesible; visible salvo `hideLabel`. */
  label: string;
  hideLabel?: boolean;
  /** `ok`: turquesa→verde (logro). `blue`: azul→turquesa. */
  tone?: 'ok' | 'blue';
  /** Texto tras el número visible (por defecto «%»; «» para puntajes 0-100). */
  suffix?: string;
  className?: string;
}

export function ProgressBar({ value, label, hideLabel = false, tone = 'ok', suffix = '%', className }: ProgressBarProps) {
  const pct = Math.round(Math.min(100, Math.max(0, value)));
  return (
    <div className={cx('sg-progress', tone === 'blue' && 'sg-progress--blue', className)}>
      {hideLabel ? null : (
        <div className="sg-progress__head" aria-hidden="true">
          <span>{label}</span>
          <span className="sg-num">
            {pct}
            {suffix}
          </span>
        </div>
      )}
      <div
        className="sg-progress__track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <span className="sg-progress__fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
