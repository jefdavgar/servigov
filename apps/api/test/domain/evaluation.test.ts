import { describe, expect, it } from 'vitest';
import { EXAMPLE_AI_EVALUATION, type ChatMessage } from '@servigov/contracts';
import { transcriptText, validateEvaluation } from '../../src/domain/evaluation';
import { elapsedTimestamp } from '../../src/domain/chat';
import { NOW } from './fixtures';

const msg = (role: ChatMessage['role'], texto: string): ChatMessage => ({
  id: `${role}-${texto.length}`,
  role,
  isAi: role === 'ciudadano' || role === 'sofia',
  texto,
  creadoEn: NOW.toISOString(),
});

const transcript: ChatMessage[] = [
  msg('ciudadano', 'Buenos días, vengo por lo del recibo del impuesto y ya es la tercera vez.'),
  msg('servidor', 'Entiendo su molestia, tres veces es mucho. Vamos a resolverlo hoy.'),
  msg('servidor', 'El recibo se descarga en línea con el número de chip del predio.'),
  msg('servidor', 'Le dejo anotado el paso a paso; si algo falla, me escribe a este canal.'),
];

describe('validateEvaluation', () => {
  it('acepta el JSON del contrato con evidencias literales de lo que dijo el servidor', () => {
    const r = validateEvaluation(EXAMPLE_AI_EVALUATION, transcript);
    expect(r.ok).toBe(true);
  });

  it('JSON inválido del evaluador (claves extra, criterio faltante, texto suelto) → esquema_invalido', () => {
    expect(validateEvaluation({ ...EXAMPLE_AI_EVALUATION, nota: 100 }, transcript)).toMatchObject({ ok: false, motivo: 'esquema_invalido' });
    expect(
      validateEvaluation({ ...EXAMPLE_AI_EVALUATION, criterios: EXAMPLE_AI_EVALUATION.criterios.slice(1) }, transcript),
    ).toMatchObject({ ok: false, motivo: 'esquema_invalido' });
    expect(validateEvaluation('{"total": 100}', transcript)).toMatchObject({ ok: false, motivo: 'esquema_invalido' });
    expect(validateEvaluation(null, transcript)).toMatchObject({ ok: false, motivo: 'esquema_invalido' });
  });

  it('evidencia que no está en la transcripción → evidencia_no_encontrada con los criterios', () => {
    const e = structuredClone(EXAMPLE_AI_EVALUATION);
    e.criterios[0]!.evidencia = 'Con mucho gusto le ayudo, señora.';
    expect(validateEvaluation(e, transcript)).toEqual({ ok: false, motivo: 'evidencia_no_encontrada', detalle: ['empatia'] });
  });

  it('la evidencia de un criterio debe salir de lo que dijo el servidor, no el ciudadano', () => {
    const e = structuredClone(EXAMPLE_AI_EVALUATION);
    e.criterios[0]!.evidencia = 'ya es la tercera vez';
    expect(validateEvaluation(e, transcript)).toMatchObject({ ok: false, detalle: ['empatia'] });
  });

  it('un momento con frase inventada también invalida', () => {
    const e = structuredClone(EXAMPLE_AI_EVALUATION);
    e.momentos[0]!.frase = 'frase que nadie dijo';
    expect(validateEvaluation(e, transcript)).toMatchObject({ ok: false, motivo: 'evidencia_no_encontrada', detalle: ['momentos.0'] });
  });

  it('transcriptText filtra por rol', () => {
    expect(transcriptText(transcript, ['servidor'])).not.toContain('tercera vez');
  });
});

describe('elapsedTimestamp', () => {
  it('m:ss desde el inicio', () => {
    expect(elapsedTimestamp(NOW.toISOString(), new Date(NOW.getTime() + 48_000))).toBe('0:48');
    expect(elapsedTimestamp(NOW.toISOString(), new Date(NOW.getTime() + 61_000 * 10))).toBe('10:10');
    expect(elapsedTimestamp(NOW.toISOString(), new Date(NOW.getTime() - 5000))).toBe('0:00');
  });
});
