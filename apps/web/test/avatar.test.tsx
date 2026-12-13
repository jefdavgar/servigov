import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ASPECTO_SOFIA, aspectoAvatar, AvatarPersonaje, edadDelCaso } from '../src/components/AvatarPersonaje';
import { ayudaLlamada, estadoAvatar } from '../src/components/Call';
import { personaRole } from '../src/pages/app/VoicePractice';

afterEach(cleanup);

describe('AvatarPersonaje', () => {
  it('se anuncia como personaje de práctica, nunca como IA', () => {
    render(<AvatarPersonaje nombre="Rosa Amaya" rol="ciudadana" />);
    const img = screen.getByRole('img', { name: 'Rosa Amaya, personaje de práctica' });
    expect(img.getAttribute('aria-label')).not.toMatch(/\bIA\b|inteligencia artificial/i);
    // Todo el dibujo es decorativo; sin imágenes externas.
    expect(img.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(img.querySelector('img, image')).toBeNull();
  });

  it('el mismo nombre da siempre la misma cara; nombres distintos, caras distintas', () => {
    expect(aspectoAvatar('Rosa Amaya', 'ciudadana')).toEqual(aspectoAvatar('Rosa Amaya', 'ciudadana'));
    // Mayúsculas, tildes y espacios no cambian la cara.
    expect(aspectoAvatar('  rosa amaya ', 'ciudadana')).toEqual(aspectoAvatar('Rosa Amaya', 'ciudadana'));
    const { unmount } = render(<AvatarPersonaje nombre="Rosa Amaya" />);
    const primera = screen.getByRole('img').getAttribute('data-aspecto');
    unmount();
    render(<AvatarPersonaje nombre="Rosa Amaya" />);
    expect(screen.getByRole('img').getAttribute('data-aspecto')).toBe(primera);

    const nombres = ['Rosa Amaya', 'Gloria Patiño', 'Ana', 'Hernando', 'Jaime', 'Óscar', 'Luz Marina', 'Carmen', 'Diana', 'Pedro'];
    const caras = new Set(nombres.map((n) => JSON.stringify(aspectoAvatar(n, 'ciudadana'))));
    expect(caras.size).toBeGreaterThanOrEqual(6);
  });

  it('ciudadana lleva pelo largo; ciudadano, corto; con 55 años o más, canas', () => {
    for (const n of ['Rosa', 'Gloria', 'Ana', 'Diana', 'Marta']) expect(['largo', 'melena', 'rizado', 'recogido']).toContain(aspectoAvatar(n, 'ciudadana').peinado);
    for (const n of ['Hernando', 'Jaime', 'Óscar', 'Pedro', 'Luis']) expect(['corto', 'lado', 'rapado', 'calvo']).toContain(aspectoAvatar(n, 'ciudadano').peinado);
    expect(aspectoAvatar('Rosa Amaya', 'ciudadana', 58).mayor).toBe(true);
    expect(aspectoAvatar('Rosa Amaya', 'ciudadana', 30).mayor).toBe(false);
    expect(edadDelCaso('Rosa Amaya, 58 años, pensionada')).toBe(58);
    expect(edadDelCaso('Rosa, molesta porque le cambiaron la cita')).toBeUndefined();
  });

  it('el rol sale del caso y, si no lo dice, del nombre', () => {
    expect(personaRole('Rosa Amaya, 58 años')).toBe('ciudadana');
    expect(personaRole('Hernando, llamó tres veces')).toBe('ciudadano');
    expect(personaRole('Carmen, llega con prisa')).toBe('ciudadana');
    expect(personaRole('Ciudadano simulado a partir de un reporte real')).toBe('ciudadano');
    expect(personaRole(undefined)).toBe('ciudadana');
  });

  it('cambia de estado: hablando, escuchando (aro con el nivel del micrófono) y pensando', () => {
    const { rerender } = render(<AvatarPersonaje nombre="Rosa Amaya" estado="reposo" />);
    const img = screen.getByRole('img');
    expect(img.getAttribute('data-estado')).toBe('reposo');

    rerender(<AvatarPersonaje nombre="Rosa Amaya" estado="hablando" nivelVoz={() => 0.2} />);
    expect(img.getAttribute('data-estado')).toBe('hablando');

    rerender(<AvatarPersonaje nombre="Rosa Amaya" estado="escuchando" nivel={0.6} />);
    expect(img.getAttribute('data-estado')).toBe('escuchando');
    expect(img.style.getPropertyValue('--nivel')).toBe('0.6');
    // Al dejar de escuchar el aro vuelve a reposo aunque llegue un nivel.
    rerender(<AvatarPersonaje nombre="Rosa Amaya" estado="pensando" nivel={0.6} />);
    expect(img.getAttribute('data-estado')).toBe('pensando');
    expect(img.style.getPropertyValue('--nivel')).toBe('0');
    expect(img.getAttribute('aria-label')).toBe('Rosa Amaya, personaje de práctica');
  });

  it('Sofía usa su aspecto fijo con diadema y conserva su etiqueta de tutora', () => {
    render(<AvatarPersonaje nombre="Sofía" etiqueta="Sofía, tu tutora" aspecto={ASPECTO_SOFIA} />);
    const img = screen.getByRole('img', { name: 'Sofía, tu tutora' });
    expect(img.querySelector('.avp__diadema')).not.toBeNull();
  });

  it('el estado del personaje sigue a la llamada', () => {
    expect(estadoAvatar({ enviando: true, hablando: false, estado: 'escuchando' })).toBe('pensando');
    expect(estadoAvatar({ enviando: false, hablando: false, estado: 'procesando' })).toBe('pensando');
    expect(estadoAvatar({ enviando: false, hablando: true, estado: 'lista' })).toBe('hablando');
    expect(estadoAvatar({ enviando: false, hablando: false, estado: 'escuchando' })).toBe('escuchando');
    expect(estadoAvatar({ enviando: false, hablando: false, estado: 'lista' })).toBe('reposo');
    expect(ayudaLlamada({ avatar: 'reposo', micApagado: true, manosLibres: true })).toBe('Activa tu micrófono para seguir.');
  });
});
