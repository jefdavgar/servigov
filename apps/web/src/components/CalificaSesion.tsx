import { useState } from 'react';
import type { SessionKind } from '@servigov/contracts';
import { FaceRating, cx } from '@servigov/ui';
import { api } from '../api';
import { olvidarSesion, sesionPorCalificar } from '../lib/sesion';

/**
 * Al cerrar una lección, práctica o repaso: «¿Cómo te fue?» con 1 a 5 caritas, de un toque y
 * opcional (`rateSession`). Solo aparece si hay una sesión abierta de ese tipo sin calificar.
 */
export function CalificaSesion({ tipo, className }: { tipo: SessionKind; className?: string }) {
  const [sesionId] = useState(() => sesionPorCalificar(tipo));
  const [valor, setValor] = useState<number | null>(null);
  const [cerrada, setCerrada] = useState(false);
  if (!sesionId || !api.rateSession || cerrada) return null;

  const elegir = (puntaje: number) => {
    if (valor) return;
    setValor(puntaje);
    olvidarSesion(tipo);
    api.rateSession?.(sesionId, { puntaje }).catch(() => {
      /* opcional: si falla no se insiste */
    });
  };

  return (
    <div className={cx('rate', className)}>
      <FaceRating label="¿Cómo te fue en esta sesión?" value={valor} onChange={elegir} disabled={valor !== null} />
      <p className="sg-t-s sg-muted rate__note" role="status" aria-live="polite">
        {valor ? '¡Gracias!' : '¿Cómo te fue?'}
      </p>
      {valor ? null : (
        <button
          type="button"
          className="link-btn sg-t-s"
          onClick={() => {
            olvidarSesion(tipo);
            setCerrada(true);
          }}
        >
          Ahora no
        </button>
      )}
    </div>
  );
}
