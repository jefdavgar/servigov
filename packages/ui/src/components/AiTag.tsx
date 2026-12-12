import { cx } from './cx';

export interface AiTagProps {
  className?: string;
}

/**
 * Marca visible «IA» para Sofía y los ciudadanos simulados (siempre se presentan como IA).
 * El lector de pantalla oye «inteligencia artificial».
 */
export function AiTag({ className }: AiTagProps) {
  return (
    <span className={cx('sg-aitag', className)}>
      <span aria-hidden="true">IA</span>
      <span className="sg-sr-only">inteligencia artificial</span>
    </span>
  );
}
