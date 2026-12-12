import { ActivityFields } from '@servigov/contracts';
import { describe, expect, it } from 'vitest';
import { ACTIVITY_ATTEMPTS, ClaudeActivityProposer, createAi, MockActivityProposer } from '../src';
import { fakeClaude, textoDe } from './fake-claude';

const input = { idea: 'lunes al parque con gestores', entidad: 'Secretaría Distrital de Trámites (ficticia)' };

/** Lo que devolvería Claude (sin fecha ni lugar: esos salen del enlace, nunca de la IA). */
const salida = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    titulo: 'Pausa activa en el parque',
    objetivo: 'Bajar la tensión del equipo antes de abrir la atención.',
    habilidad: 'socioemocional',
    duracionMin: 30,
    pasos: ['Encuentro en la entrada del parque', 'Respiración guiada de 3 minutos', 'Ronda corta: una situación difícil de la semana'],
    materiales: ['Cronómetro'],
    comoSeMide: 'Asistencia y una pregunta de 1 a 5 al cerrar: ¿te sirvió?',
    ...over,
  });

describe('MockActivityProposer', () => {
  it('es determinista y devuelve campos válidos', async () => {
    const ai = new MockActivityProposer();
    const a = await ai.propose(input);
    expect(ActivityFields.parse(a)).toEqual(a);
    expect(await ai.propose(input)).toEqual(a);
    expect(a.fecha).toBeNull();
    expect(a.lugar).toBeNull();
  });

  it('respeta habilidad, duración, fecha y lugar que da el enlace', async () => {
    const a = await new MockActivityProposer().propose({
      ...input,
      habilidad: 'tecnica',
      duracionMin: 45,
      fecha: '2026-12-14T13:00:00.000Z',
      lugar: 'Parque Nacional',
    });
    expect(a).toMatchObject({ habilidad: 'tecnica', duracionMin: 45, fecha: '2026-12-14T13:00:00.000Z', lugar: 'Parque Nacional' });
  });
});

describe('ClaudeActivityProposer', () => {
  it('pide JSON con el modelo rápido, trata la idea como dato y valida con ActivityFields', async () => {
    const { client, calls } = fakeClaude([salida()]);
    const a = await new ClaudeActivityProposer(client, 'modelo-rapido').propose({ ...input, lugar: 'Parque Nacional' });
    expect(ActivityFields.parse(a)).toEqual(a);
    expect(a).toMatchObject({ titulo: 'Pausa activa en el parque', lugar: 'Parque Nacional', fecha: null });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.model).toBe('modelo-rapido');
    expect(textoDe(calls[0]!)).toContain('<idea>');
    expect(textoDe(calls[0]!)).toContain('lunes al parque con gestores');
  });

  it('lo que da el enlace manda sobre lo que proponga la IA', async () => {
    const { client } = fakeClaude([salida({ habilidad: 'estrategica', duracionMin: 90 })]);
    const a = await new ClaudeActivityProposer(client, 'm').propose({ ...input, habilidad: 'tecnica', duracionMin: 20 });
    expect(a).toMatchObject({ habilidad: 'tecnica', duracionMin: 20 });
  });

  it('salida inválida: un reintento con los errores y luego sirve', async () => {
    const { client, calls } = fakeClaude([salida({ pasos: [] }), salida()]);
    const a = await new ClaudeActivityProposer(client, 'm').propose(input);
    expect(a.pasos.length).toBeGreaterThan(0);
    expect(calls).toHaveLength(2);
    expect(textoDe(calls[1]!)).toContain('pasos');
  });

  it(`tras ${ACTIVITY_ATTEMPTS} intentos inválidos (o rechazos) lanza`, async () => {
    const { client, calls } = fakeClaude(['no es json', { refusal: true }]);
    await expect(new ClaudeActivityProposer(client, 'm').propose(input)).rejects.toThrow(/actividad válida/);
    expect(calls).toHaveLength(ACTIVITY_ATTEMPTS);
  });

  it('un error de red se propaga sin reintentar', async () => {
    const { client, calls } = fakeClaude([]);
    await expect(new ClaudeActivityProposer(client, 'm').propose(input)).rejects.toThrow(/sin más respuestas/);
    expect(calls).toHaveLength(1);
  });
});

describe('fábrica: ai.actividades', () => {
  it('mock sin llaves y Claude en modo real', () => {
    expect(createAi({ env: {} }).actividades).toBeInstanceOf(MockActivityProposer);
    const { client } = fakeClaude([]);
    expect(createAi({ env: { AI_MODE: 'real' }, deps: { claude: client } }).actividades).toBeInstanceOf(ClaudeActivityProposer);
  });
});
