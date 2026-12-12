import { useId, type InputHTMLAttributes } from 'react';
import { cx } from './cx';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  hint?: string;
  error?: string;
  id?: string;
}

export function TextField({ label, hint, error, id, className, ...rest }: TextFieldProps) {
  const auto = useId();
  const inputId = id ?? `f${auto}`;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cx('sg-field', className)}>
      <label className="sg-field__label" htmlFor={inputId}>
        {label}
      </label>
      <input
        id={inputId}
        className="sg-field__input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
      />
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
