import { cx } from './cx';

export interface StepperProps {
  steps: readonly string[];
  /** Índice del paso actual (los anteriores quedan hechos). */
  current: number;
  label?: string;
  className?: string;
}

/** Pasos de un recorrido corto (Clase → Contexto → Conversación → Devolución). */
export function Stepper({ steps, current, label = 'Pasos de la práctica', className }: StepperProps) {
  return (
    <ol className={cx('sg-stepper', className)} aria-label={label}>
      {steps.map((s, i) => {
        const state = i < current ? 'done' : i === current ? 'now' : 'todo';
        return (
          <li key={s} className={cx('sg-stepper__item', `sg-stepper__item--${state}`)} aria-current={state === 'now' ? 'step' : undefined}>
            {state === 'done' ? <span className="sg-sr-only">Hecho: </span> : null}
            {s}
          </li>
        );
      })}
    </ol>
  );
}
