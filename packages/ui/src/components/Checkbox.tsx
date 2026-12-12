import { useId, type ReactNode } from 'react';
import { cx } from './cx';

export interface CheckboxProps {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Texto de apoyo bajo la etiqueta. */
  hint?: string;
  error?: string;
  className?: string;
}

/** Casilla nativa con el estilo del prototipo (`chk`); toda la fila es el área táctil. */
export function Checkbox({ label, checked, onChange, hint, error, className }: CheckboxProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className={cx('sg-check', className)}>
      <label className="sg-check__row" htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          className="sg-check__box"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
          aria-invalid={error ? true : undefined}
        />
        <span className="sg-check__label">{label}</span>
      </label>
      {hint ? (
        <span id={hintId} className="sg-field__hint">
          {hint}
        </span>
      ) : null}
      {error ? (
        <span id={errorId} className="sg-field__error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
