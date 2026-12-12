import { useId, useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { cx } from './cx';

const LENGTH = 6;

export interface CodeInputProps {
  /** Dígitos escritos (0 a 6). */
  value: string;
  onChange: (value: string) => void;
  /** Se llama al completar los 6 dígitos. */
  onComplete?: (value: string) => void;
  label?: string;
  error?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
}

const onlyDigits = (s: string) => s.replace(/\D/g, '');

/** Código de 6 dígitos: una casilla por dígito, pegar completo, autocompletar del sistema y teclado. */
export function CodeInput({
  value,
  onChange,
  onComplete,
  label = 'Código de 6 dígitos',
  error,
  disabled,
  autoFocus,
  className,
}: CodeInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const labelId = useId();
  const errorId = useId();
  const digits = onlyDigits(value).slice(0, LENGTH);

  const focus = (i: number) => refs.current[Math.max(0, Math.min(LENGTH - 1, i))]?.focus();

  const commit = (next: string, focusAt: number) => {
    const clean = onlyDigits(next).slice(0, LENGTH);
    onChange(clean);
    focus(focusAt);
    if (clean.length === LENGTH) onComplete?.(clean);
  };

  const writeAt = (i: number, typed: string) => {
    const incoming = onlyDigits(typed);
    if (!incoming) return;
    const start = Math.min(i, digits.length);
    const next = (digits.slice(0, start) + incoming + digits.slice(start + incoming.length)).slice(0, LENGTH);
    commit(next, start + incoming.length);
  };

  const onKeyDown = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const cut = digits[i] !== undefined ? i : i - 1;
      if (cut < 0) return;
      commit(digits.slice(0, cut), cut);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focus(i - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      focus(Math.min(i + 1, digits.length));
    }
  };

  const onPaste = (i: number, e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    writeAt(i, e.clipboardData.getData('text'));
  };

  return (
    <fieldset
      className={cx('sg-code', className)}
      aria-labelledby={labelId}
      aria-describedby={error ? errorId : undefined}
      aria-invalid={error ? true : undefined}
      disabled={disabled}
    >
      <legend id={labelId} className="sg-code__label">
        {label}
      </legend>
      <div className="sg-code__cells">
        {Array.from({ length: LENGTH }, (_, i) => (
          <input
            key={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
            className={cx('sg-code__cell', digits[i] !== undefined && 'sg-code__cell--filled')}
            value={digits[i] ?? ''}
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            maxLength={i === 0 ? LENGTH : 1}
            aria-label={`Dígito ${i + 1} de ${LENGTH}`}
            autoFocus={autoFocus && i === 0}
            onChange={(e) => writeAt(i, e.target.value.replace(digits[i] ?? '', ''))}
            onKeyDown={(e) => onKeyDown(i, e)}
            onPaste={(e) => onPaste(i, e)}
            onFocus={(e) => e.target.select()}
          />
        ))}
      </div>
      {error ? (
        <span id={errorId} className="sg-field__error" role="alert">
          {error}
        </span>
      ) : null}
    </fieldset>
  );
}
