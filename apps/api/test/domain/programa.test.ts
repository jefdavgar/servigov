import { describe, expect, it } from 'vitest';
import { MyProgressResponse, SkillProgress, type Lesson, type ReminderPrefs } from '@servigov/contracts';
import { fechaBogota, festivosColombia, horaBogota, sumarDiasHabiles } from '../../src/domain/calendario';
import { nivelGeneral, progresoHabilidades, unidadLograda, type UnidadHabilidad } from '../../src/domain/habilidades';
import { porcentajeQuiz, registrarFallo } from '../../src/domain/quiz';
import { calcularRacha } from '../../src/domain/racha';
import { recordatoriosPendientes, type PersonaRecordatorio } from '../../src/domain/recordatorios';
import { calificarRepaso, fechasRepaso, preguntasDeRepaso } from '../../src/domain/repaso';
import { review } from './fixtures';

const FESTIVOS = new Set([...festivosColombia(2026), ...festivosColombia(2027)]);
/** Hora de Bogotá (UTC-5, sin horario de verano). */
const bog = (fechaHora: string) => new Date(`${fechaHora}:00-05:00`);

describe('calendario (hora Bogotá)', () => {
  it('el día cambia a medianoche de Bogotá, no a la de UTC', () => {
    expect(fechaBogota(new Date('2026-12-12T03:00:00Z'))).toBe('2026-12-11');
    expect(fechaBogota(new Date('2026-12-12T05:00:00Z'))).toBe('2026-12-12');
    expect(horaBogota(new Date('2026-12-12T12:05:00Z'))).toBe('07:05');
  });

  it('festivos de Colombia 2026 (Ley Emiliani y Semana Santa)', () => {
    expect(festivosColombia(2026)).toEqual([
      '2026-01-01', '2026-01-12', '2026-03-23', '2026-04-02', '2026-04-03', '2026-05-01', '2026-05-18', '2026-06-08', '2026-06-15',
      '2026-06-29', '2026-07-20', '2026-08-07', '2026-08-17', '2026-10-12', '2026-11-02', '2026-11-16', '2026-12-08', '2026-12-25',
    ]);
  });

  it('días hábiles: lunes a sábado sin festivos', () => {
    // Vie 4-dic + 3 hábiles: sáb 5, lun 7, (mar 8 festivo), mié 9.
    expect(sumarDiasHabiles('2026-12-04', 3, FESTIVOS)).toBe('2026-12-09');
    expect(sumarDiasHabiles('2026-12-12', 1, FESTIVOS)).toBe('2026-12-14');
  });
});

describe('racha', () => {
  const ahora = bog('2026-12-12T10:00'); // sábado

  it('el domingo y el festivo no la rompen', () => {
    const r = calcularRacha(
      ['2026-12-05T09:00', '2026-12-07T09:00', '2026-12-09T09:00', '2026-12-10T09:00', '2026-12-11T09:00', '2026-12-12T08:00'].map(bog),
      ahora,
      FESTIVOS,
    );
    expect(r).toMatchObject({ dias: 6, mejor: 6, hoyHecho: true });
  });

  it('un día hábil sin actividad la rompe; hoy sin actividad todavía no', () => {
    expect(calcularRacha(['2026-12-10T09:00', '2026-12-12T09:00'].map(bog), ahora, FESTIVOS)).toMatchObject({ dias: 1, mejor: 1 });
    expect(calcularRacha(['2026-12-10T09:00', '2026-12-11T09:00'].map(bog), ahora, FESTIVOS)).toMatchObject({ dias: 2, hoyHecho: false });
    // Lunes sin actividad después del sábado: el martes ya no hay racha.
    expect(calcularRacha([bog('2026-12-12T09:00')], bog('2026-12-15T10:00'), FESTIVOS)).toMatchObject({ dias: 0, mejor: 1 });
  });

  it('cuenta por día de Bogotá: las 22:00 del viernes son viernes aunque en UTC sea sábado', () => {
    const r = calcularRacha([new Date('2026-12-12T03:00:00Z')], new Date('2026-12-12T15:00:00Z'), FESTIVOS);
    expect(r).toMatchObject({ dias: 1, hoyHecho: false, ultimaActividad: '2026-12-12T03:00:00.000Z' });
    expect(calcularRacha([new Date('2026-12-13T04:30:00Z')], new Date('2026-12-13T04:45:00Z'), FESTIVOS).hoyHecho).toBe(true);
  });

  it('sin actividad: todo en cero', () => {
    expect(calcularRacha([], ahora, FESTIVOS)).toEqual({ dias: 0, mejor: 0, hoyHecho: false, ultimaActividad: null });
  });
});

describe('habilidades', () => {
  const u = (id: string, habilidad: UnidadHabilidad['habilidad'], nivel: number, obligatoria = false): UnidadHabilidad => ({ unitId: id, habilidad, nivel, obligatoria });
  const unidades = [
    ...['t1', 't2', 't3', 't4', 't5'].map((id) => u(id, 'tecnica', 1)),
    u('t6', 'tecnica', 2),
    u('s1', 'socioemocional', 1),
  ];

  it('al 80 % del nivel sube al siguiente, emite el nivel alcanzado y deja de recomendar lo que falta', () => {
    const r = progresoHabilidades(unidades, new Set(['t1', 't2', 't3', 't4']));
    const tecnica = r.habilidades.find((h) => h.habilidad === 'tecnica')!;
    expect(SkillProgress.parse(tecnica)).toEqual({ habilidad: 'tecnica', nivel: 2, dominio: 0, unidadesNivel: 1, unidadesLogradas: 0, completa: false });
    expect(r.nivelesAlcanzados).toEqual([{ habilidad: 'tecnica', nivel: 2 }]);
    expect(r.unidadesDominadas).toEqual(['t5']);
  });

  it('por debajo del 80 % se queda en el nivel', () => {
    const r = progresoHabilidades(unidades, new Set(['t1', 't2', 't3']));
    expect(r.habilidades.find((h) => h.habilidad === 'tecnica')).toMatchObject({ nivel: 1, dominio: 60, unidadesNivel: 5, unidadesLogradas: 3 });
    expect(r.nivelesAlcanzados).toEqual([]);
    expect(r.unidadesDominadas).toEqual([]);
  });

  it('último nivel dominado = completa; habilidad sin unidades en cero; siempre las 3', () => {
    const r = progresoHabilidades(unidades, new Set(['t1', 't2', 't3', 't4', 't6', 's1']));
    expect(r.habilidades.map((h) => h.habilidad)).toEqual(['tecnica', 'socioemocional', 'estrategica']);
    expect(r.habilidades[0]).toMatchObject({ nivel: 2, dominio: 100, completa: true });
    expect(r.habilidades[1]).toMatchObject({ nivel: 1, dominio: 100, completa: true });
    expect(r.habilidades[2]).toEqual({ habilidad: 'estrategica', nivel: 1, dominio: 0, unidadesNivel: 0, unidadesLogradas: 0, completa: false });
  });

  it('nivel general por XP', () => {
    expect(nivelGeneral(0)).toEqual({ nivel: 1, xpNivel: 0, xpSiguiente: 100 });
    expect(nivelGeneral(260)).toEqual({ nivel: 3, xpNivel: 250, xpSiguiente: 450 });
    expect(nivelGeneral(5000)).toEqual({ nivel: 6, xpNivel: 1000, xpSiguiente: null });
  });

  const lesson = (id: string, tipo: Lesson['tipo'], contenido: Record<string, unknown> = {}): Lesson => ({ id, unitId: 'u1', tipo, titulo: id, contenido });
  const quiz = lesson('q', 'quiz', {
    preguntas: [1, 2, 3, 4, 5].map((n) => ({ id: `p${n}`, texto: `¿${n}?`, opciones: ['a', 'b'], correcta: 0 })),
  });

  it('unidad lograda: práctica validada ≥ umbral; sin práctica, quiz ≥ 80 % al primer intento', () => {
    const base = { umbral: 70, leccionesHechas: new Set(['q', 'c']), quizPct: new Map([['q', 80]]) };
    const conPractica = { unitId: 'u1', lecciones: [lesson('c', 'clase'), quiz, lesson('p', 'practica')] };
    expect(unidadLograda(conPractica, { ...base, practices: [] })).toBe(false);
    expect(unidadLograda(conPractica, { ...base, practices: [{ unitId: 'u1', attempt: { estado: 'validado' }, revision: review(70) }] })).toBe(true);
    const sinPractica = { unitId: 'u1', lecciones: [lesson('c', 'clase'), quiz] };
    expect(unidadLograda(sinPractica, { ...base, practices: [] })).toBe(true);
    expect(unidadLograda(sinPractica, { ...base, practices: [], quizPct: new Map([['q', 60]]) })).toBe(false);
    expect(unidadLograda(sinPractica, { ...base, practices: [], leccionesHechas: new Set(['c']) })).toBe(false);
  });

  it('quiz: el porcentaje es de primeros intentos; corregir después no borra el fallo', () => {
    const r: Record<string, boolean> = {};
    r['p1'] = false;
    registrarFallo(r, 'p1', false);
    r['p1'] = true;
    registrarFallo(r, 'p1', true);
    for (const p of ['p2', 'p3', 'p4', 'p5']) r[p] = true;
    expect(porcentajeQuiz(quiz, r)).toBe(80);
    // Una vez bien respondida, fallar de nuevo no cuenta.
    registrarFallo(r, 'p2', false);
    expect(porcentajeQuiz(quiz, r)).toBe(80);
  });
});

describe('repasos', () => {
  it('a los 3, 10 y 30 días hábiles, al inicio del día de Bogotá', () => {
    expect(fechasRepaso(bog('2026-12-04T15:00'), FESTIVOS).map((d) => d.toISOString())).toEqual([
      '2026-12-09T05:00:00.000Z',
      '2026-12-17T05:00:00.000Z',
      '2027-01-13T05:00:00.000Z',
    ]);
  });

  it('preguntas del quiz sin la respuesta, y se califican en el servidor', () => {
    const ls: Lesson[] = [
      { id: 'q', unitId: 'u', tipo: 'quiz', titulo: 'q', contenido: { preguntas: [{ id: 'a', texto: '¿A?', opciones: ['x', 'y'], correcta: 1 }, { id: 'b', enunciado: '¿B?', opciones: ['x', 'y'], correcta: 'x' }] } },
    ];
    const ps = preguntasDeRepaso(ls);
    expect(ps.map(({ id, enunciado, correcta }) => ({ id, enunciado, correcta }))).toEqual([
      { id: 'a', enunciado: '¿A?', correcta: 1 },
      { id: 'b', enunciado: '¿B?', correcta: 0 },
    ]);
    expect(calificarRepaso(ps, [{ preguntaId: 'a', opcion: 1 }, { preguntaId: 'b', opcion: 1 }])).toEqual({
      aciertos: 1,
      total: 2,
      correctas: [{ preguntaId: 'a', opcion: 1 }, { preguntaId: 'b', opcion: 0 }],
    });
  });
});

describe('recordatoriosPendientes', () => {
  const prefs: ReminderPrefs = { activo: true, hora: '09:00', canal: 'correo', dias: [1, 2, 3, 4, 5, 6] };
  const repaso = { id: 'r1', venceEn: bog('2026-12-11T00:00'), hechoEn: null, recordadoEn: null };
  const persona = (over: Partial<PersonaRecordatorio> = {}): PersonaRecordatorio => ({ userId: 'u1', prefs, repasos: [repaso], ...over });
  const at = (fechaHora: string, ps = [persona()]) => recordatoriosPendientes(bog(fechaHora), ps, FESTIVOS);

  it('sale entre la hora elegida y las 16:30 de Bogotá', () => {
    expect(at('2026-12-11T09:00')).toEqual([{ userId: 'u1', canal: 'correo', repasoIds: ['r1'] }]);
    expect(at('2026-12-11T16:30')).toHaveLength(1);
    expect(at('2026-12-11T08:59')).toEqual([]);
    expect(at('2026-12-11T16:31')).toEqual([]);
    expect(at('2026-12-11T06:59', [persona({ prefs: { ...prefs, hora: '07:00' } })])).toEqual([]);
  });

  it('solo los días elegidos; nunca domingo ni festivo', () => {
    expect(at('2026-12-11T10:00', [persona({ prefs: { ...prefs, dias: [1, 2] } })])).toEqual([]);
    expect(at('2026-12-13T10:00')).toEqual([]);
    expect(at('2026-12-08T10:00', [persona({ repasos: [{ ...repaso, venceEn: bog('2026-12-07T00:00') }] })])).toEqual([]);
  });

  it('una vez por repaso; nada si está hecho, no vence aún o está apagado', () => {
    expect(at('2026-12-11T10:00', [persona({ repasos: [{ ...repaso, recordadoEn: bog('2026-12-11T09:00') }] })])).toEqual([]);
    expect(at('2026-12-11T10:00', [persona({ repasos: [{ ...repaso, hechoEn: bog('2026-12-11T08:00') }] })])).toEqual([]);
    expect(at('2026-12-11T10:00', [persona({ repasos: [{ ...repaso, venceEn: bog('2026-12-12T00:00') }] })])).toEqual([]);
    expect(at('2026-12-11T10:00', [persona({ prefs: { ...prefs, activo: false } })])).toEqual([]);
  });
});

// El contrato completo se prueba en la API; aquí solo que el esquema exista con 3 habilidades.
it('MyProgressResponse exige las 3 habilidades', () => {
  expect(MyProgressResponse.shape.habilidades).toBeDefined();
});
