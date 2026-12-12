import { cx } from './cx';

export interface SwitchProps {
  /** Nombre accesible (si no hay etiqueta visible enlazada). */
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
}

/** Interruptor encendido/apagado (`role="switch"`), 44 px de área táctil. */
export function Switch({ label, checked, onChange, className }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={cx('sg-switch', checked && 'sg-switch--on', className)}
      onClick={() => onChange(!checked)}
    >
      <span className="sg-switch__track" aria-hidden="true" />
    </button>
  );
}
