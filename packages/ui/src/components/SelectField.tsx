import { useId, type SelectHTMLAttributes } from 'react';
import { cx } from './cx';

export interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  label: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  hint?: string;
  id?: string;
}

export function SelectField({ label, options, hint, id, className, ...rest }: SelectFieldProps) {
  const auto = useId();
  const inputId = id ?? `f${auto}`;
  const hintId = hint ? `${inputId}-hint` : undefined;
  return (
    <div className={cx('sg-field', className)}>
      <label className="sg-field__label" htmlFor={inputId}>
        {label}
      </label>
      <select id={inputId} className="sg-field__input sg-field__input--select" aria-describedby={hintId} {...rest}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {hint ? (
        <span id={hintId} className="sg-field__hint">
          {hint}
        </span>
      ) : null}
    </div>
  );
}
