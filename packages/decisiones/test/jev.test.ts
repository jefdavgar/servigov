import { describe, expect, it } from 'vitest';
import { PERSON, read, readings, request, settle, validarTrack, type Track } from '../src';

const T: Track = validarTrack({
  id: 't',
  name: 'Prueba',
  judgments: [
    { id: 'a', label: 'A', ask: '¿A?', yes: 'sí', no: 'no' },
    { id: 'b', label: 'B', ask: '¿B?', yes: 'sí', no: 'no' },
  ],
  flags: [{ id: 'f', label: 'F', test: (h) => h.f === true }],
  outcomes: [
    { id: 'primero', label: 'Primero', detail: '', accion: 'ordenar_bandeja' },
    { id: 'despues', label: 'Después', detail: '', accion: 'ordenar_bandeja' },
  ],
  rules: [
    { when: { f: 'yes' }, then: 'primero' },
    { when: { a: 'yes', b: 'yes' }, then: 'despues' },
  ],
});

describe('read (certeza 0,7)', () => {
  it('≥ 0,7 sí; ≤ 0,3 no; en medio abierto', () => {
    expect(read(0.7)).toBe('yes');
    expect(read(0.95)).toBe('yes');
    expect(read(0.3)).toBe('no');
    expect(read(0)).toBe('no');
    expect(read(0.31)).toBe('open');
    expect(read(0.69)).toBe('open');
    expect(read(0.5)).toBe('open');
  });
});

describe('settle', () => {
  it('la primera regla que aplica decide; las banderas no dependen de Jev', () => {
    expect(settle(T, null, { f: true }).id).toBe('primero');
    expect(settle(T, { a: 0.9, b: 0.8 }, { f: false }).id).toBe('despues');
    expect(readings(T, { a: 0.9 }, { f: false })).toEqual({ a: 'yes', b: 'open', f: 'no' });
  });

  it('una condición abierta → lo decide una persona', () => {
    expect(settle(T, { a: 0.9, b: 0.5 }, { f: false })).toBe(PERSON);
    expect(settle(T, null, { f: false })).toBe(PERSON); // sin respuestas de Jev, todo abierto
  });

  it('ninguna regla aplica → lo decide una persona', () => {
    expect(settle(T, { a: 0.1, b: 0.1 }, { f: false })).toBe(PERSON);
  });

  it('request arma preguntas noul con criterios sí/no para jev-latest', () => {
    expect(request(T, { x: 'y' })).toEqual({
      model: 'jev-latest',
      state: { x: 'y' },
      questions: {
        a: { type: 'noul', instructions: '¿A?', criteria: { true: 'sí', false: 'no' } },
        b: { type: 'noul', instructions: '¿B?', criteria: { true: 'sí', false: 'no' } },
      },
    });
  });
});

describe('validarTrack (regla dura)', () => {
  const con = (id: string, label = 'x', accion = 'ordenar_bandeja') =>
    ({ ...T, outcomes: [{ id, label, detail: '', accion }], rules: [{ when: { f: 'yes' }, then: id }] }) as Track;
  it('rechaza resultados que aprueban, califican o certifican', () => {
    expect(() => validarTrack(con('aprobar_intento'))).toThrow(/no puede aprobar/);
    expect(() => validarTrack(con('ok', 'Certificar ruta'))).toThrow();
    expect(() => validarTrack(con('ok', 'Poner nota'))).toThrow();
    expect(() => validarTrack(con('ok', 'x', 'validar'))).toThrow(/acción no permitida/);
  });
  it('rechaza reglas que usan juicios o resultados inexistentes', () => {
    expect(() => validarTrack({ ...T, rules: [{ when: { zz: 'yes' }, then: 'primero' }] })).toThrow(/zz/);
    expect(() => validarTrack({ ...T, rules: [{ when: { f: 'yes' }, then: 'nada' }] })).toThrow(/nada/);
  });
});
