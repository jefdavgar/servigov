import { describe, expect, it } from 'vitest';
import { createAi, disclosesAi, getCaseContent, RUBRICA, toCase } from '../src';
import { TRANSCRIPCION_BUENA } from './helpers';

/*
 * Humo contra la API real de Claude. Se salta sola si no hay ANTHROPIC_API_KEY
 * (en esta máquina no hay llaves). Gasta tokens: correr a mano.
 */
describe.skipIf(!process.env.ANTHROPIC_API_KEY)('humo: Claude real', () => {
  // Se crea dentro de cada prueba: el cuerpo del describe se ejecuta aunque se salte.
  const ai = () => createAi({ mode: 'real', env: process.env });
  const caso = toCase(getCaseContent('caso-prac-01')!);

  it('el ciudadano abre presentándose como IA', { timeout: 60_000 }, async () => {
    const r = await ai().citizen.open(caso);
    expect(disclosesAi(r.mensaje.texto)).toBe(true);
  });

  it('el evaluador devuelve una propuesta validada o evaluacion_invalida, nunca otra cosa', { timeout: 180_000 }, async () => {
    const r = await ai().evaluator.evaluate({ caso, transcripcion: TRANSCRIPCION_BUENA, versionRubrica: RUBRICA.version });
    expect(['valida', 'invalida']).toContain(r.estado);
  });
});
