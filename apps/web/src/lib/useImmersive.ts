import { useEffect } from 'react';

/**
 * Pantalla inmersiva en teléfono (chat, llamada): oculta la barra superior y la inferior
 * del portal y deja que la pantalla ocupe todo el alto. Solo CSS (`html[data-immersive]`,
 * ≤ 767 px); en computador no cambia nada.
 */
export function useImmersive(on = true) {
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    root.dataset.immersive = '';
    return () => {
      delete root.dataset.immersive;
    };
  }, [on]);
}
