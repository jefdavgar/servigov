import { useRef, type KeyboardEvent } from 'react';
import { cx } from './cx';

export interface FaceRatingProps {
  /** Nombre accesible del grupo, p. ej. «¿Cómo te fue?». */
  label: string;
  /** 1 a 5; null sin elegir. */
  value: number | null;
  onChange: (value: number) => void;
  /** Texto de cada carita (de la peor a la mejor). */
  labels?: readonly [string, string, string, string, string];
  disabled?: boolean;
  className?: string;
}

const DEFAULT_LABELS = ['Muy mal', 'Mal', 'Regular', 'Bien', 'Muy bien'] as const;
/** Curva de la boca por puntaje: de triste (−) a feliz (+). */
const MOUTH = [-5, -2.5, 0, 2.5, 5];

function Face({ n }: { n: number }) {
  const c = MOUTH[n - 1]!;
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="14" cy="14" r="12" />
      <path d="M10 11h.01M18 11h.01" strokeWidth="3" />
      <path d={`M9 ${18 - c / 2}Q14 ${18 + c} 19 ${18 - c / 2}`} />
    </svg>
  );
}

/**
 * Calificación de 1 a 5 caritas de un toque (`radiogroup`): flechas para moverse, una sola
 * parada de tabulación; elegir con clic, Enter o Espacio.
 */
export function FaceRating({ label, value, onChange, labels = DEFAULT_LABELS, disabled = false, className }: FaceRatingProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const focusIdx = value ? value - 1 : 0;
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    refs.current[(i + delta + 5) % 5]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} aria-disabled={disabled || undefined} className={cx('sg-faces', className)}>
      {[1, 2, 3, 4, 5].map((n, i) => (
        <button
          key={n}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={labels[i]}
          tabIndex={i === focusIdx ? 0 : -1}
          disabled={disabled}
          className={cx('sg-faces__opt', `sg-faces__opt--${n}`, value === n && 'sg-faces__opt--on')}
          onClick={() => onChange(n)}
          onKeyDown={(e) => onKeyDown(e, i)}
        >
          <Face n={n} />
        </button>
      ))}
    </div>
  );
}
