import { useId, type Ref, type TextareaHTMLAttributes } from 'react';
import { cx } from './cx';

export interface TextAreaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  label: string;
  hint?: string;
  error?: string;
  id?: string;
  /** Para llevar el foco al campo cuando falla la validación. */
  ref?: Ref<HTMLTextAreaElement>;
}

export function TextArea({ label, hint, error, id, className, rows = 3, ref, ...rest }: TextAreaProps) {
  const auto = useId();
  const inputId = id ?? `f${auto}`;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  return (
    <div className={cx('sg-field', className)}>
      <label className="sg-field__label" htmlFor={inputId}>
        {label}
      </label>
      <textarea
        ref={ref}
        id={inputId}
        rows={rows}
        className="sg-field__input sg-field__input--area"
        aria-invalid={error ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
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
