import { cx } from './cx';

export interface DotsProps {
  count: number;
  index: number;
  className?: string;
}

/** Puntos de avance de un carrusel corto; el lector oye «Paso n de m». */
export function Dots({ count, index, className }: DotsProps) {
  return (
    <div className={cx('sg-dots', className)}>
      <span className="sg-sr-only">
        Paso {index + 1} de {count}
      </span>
      {Array.from({ length: count }, (_, i) => (
        <i key={i} aria-hidden="true" className={cx(i === index && 'sg-dots__on')} />
      ))}
    </div>
  );
}
