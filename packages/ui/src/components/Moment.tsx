import { cx } from './cx';

export interface MomentProps {
  /** Marca «m:ss» dentro de la conversación. */
  t: string;
  tipo: 'bien' | 'mejorar';
  /** Frase exacta citada. */
  frase: string;
  nota: string;
  className?: string;
}

/** Momento clave de una conversación: marca de tiempo, frase citada y nota. */
export function Moment({ t, tipo, frase, nota, className }: MomentProps) {
  return (
    <div className={cx('sg-moment', `sg-moment--${tipo}`, className)}>
      <span className="sg-moment__t sg-num">
        <span className="sg-sr-only">{tipo === 'bien' ? 'Bien hecho en el minuto' : 'Para mejorar en el minuto'} </span>
        {t}
      </span>
      <div className="sg-moment__body">
        <q>{frase}</q>
        <p className="sg-moment__note">{nota}</p>
      </div>
    </div>
  );
}
