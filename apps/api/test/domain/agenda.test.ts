import { describe, expect, it } from 'vitest';
import {
  agendaRegla,
  calendarioSemana,
  CUPO_POR_FRANJA,
  FRANJAS_HORA,
  inicioSesion,
  lunesDe,
  rangoFranja,
  resumirSesiones,
  siguienteNumero,
  SESION_DURACION_MIN,
  type AgendaReglaInput,
  type ServidorSesiones,
} from '@servigov/contracts';

// Sábado 12-dic-2026, 10:00 en Bogotá. Festivo: viernes 25-dic.
const AHORA = new Date('2026-12-12T15:00:00.000Z');
const FEST = new Set(['2026-12-08', '2026-12-25']);
const base = (over: Partial<AgendaReglaInput> = {}): AgendaReglaInput => ({ fecha: '2026-12-15', hora: '08:30', numero: 1, propias: [], festivos: FEST, ahora: AHORA, ocupados: 0, ...over });

describe('agenda: franjas', () => {
  it('son 90 min, caben entre 7:00 y 16:30 y no se cruzan', () => {
    let fin = 7 * 60;
    for (const h of FRANJAS_HORA) {
      const [hh, mm] = h.split(':').map(Number) as [number, number];
      const ini = hh * 60 + mm;
      expect(ini).toBeGreaterThanOrEqual(fin);
      fin = ini + SESION_DURACION_MIN;
      expect(fin).toBeLessThanOrEqual(16 * 60 + 30);
    }
    expect(FRANJAS_HORA[0]).toBe('07:00');
    expect(rangoFranja('15:00')).toBe('15:00 a 16:30');
    expect(rangoFranja('08:30')).toBe('8:30 a 10:00');
  });
});

describe('agenda: reglas de una sesión', () => {
  it('acepta una franja futura en día hábil', () => {
    expect(agendaRegla(base())).toBeNull();
  });

  it('solo las franjas de la lista', () => {
    expect(agendaRegla(base({ hora: '09:00' }))).toBe('franja_invalida');
    expect(agendaRegla(base({ hora: '16:00' }))).toBe('franja_invalida');
  });

  it('lunes a viernes, sin festivos', () => {
    expect(agendaRegla(base({ fecha: '2026-12-19' }))).toBe('dia_no_habil'); // sábado
    expect(agendaRegla(base({ fecha: '2026-12-20' }))).toBe('dia_no_habil'); // domingo
    expect(agendaRegla(base({ fecha: '2026-12-25' }))).toBe('dia_no_habil'); // festivo
    expect(agendaRegla(base({ fecha: '2026-12-18' }))).toBeNull();
  });

  it('nada en el pasado (hora de Bogotá), ni la franja que ya empezó', () => {
    const lunes10 = new Date('2026-12-14T15:00:00.000Z'); // lunes 10:00 Bogotá
    expect(agendaRegla(base({ fecha: '2026-12-14', hora: '08:30', ahora: lunes10 }))).toBe('en_el_pasado');
    expect(agendaRegla(base({ fecha: '2026-12-14', hora: '10:00', ahora: lunes10 }))).toBe('en_el_pasado');
    expect(agendaRegla(base({ fecha: '2026-12-14', hora: '11:30', ahora: lunes10 }))).toBeNull();
    expect(agendaRegla(base({ fecha: '2026-12-11' }))).toBe('en_el_pasado');
  });

  it('una sola sesión por día', () => {
    const propias = [{ numero: 1, fecha: '2026-12-15', hora: '07:00' }];
    expect(agendaRegla(base({ numero: 2, propias, hora: '15:00' }))).toBe('mismo_dia');
    expect(agendaRegla(base({ numero: 2, propias, fecha: '2026-12-16' }))).toBeNull();
  });

  it('la sesión N+1 va después de la N y la N antes de la N+1', () => {
    const propias = [{ numero: 1, fecha: '2026-12-16', hora: '07:00' }];
    expect(agendaRegla(base({ numero: 2, propias, fecha: '2026-12-15' }))).toBe('fuera_de_orden');
    expect(agendaRegla(base({ numero: 2, propias, fecha: '2026-12-17' }))).toBeNull();
    // Reprogramar la 1 con la 2 ya puesta el 17: solo antes del 17.
    const con2 = [{ numero: 2, fecha: '2026-12-17', hora: '07:00' }];
    expect(agendaRegla(base({ numero: 1, propias: con2, fecha: '2026-12-18' }))).toBe('fuera_de_orden');
    expect(agendaRegla(base({ numero: 1, propias: con2, fecha: '2026-12-16' }))).toBeNull();
  });

  it('cupo por franja', () => {
    expect(agendaRegla(base({ ocupados: CUPO_POR_FRANJA - 1 }))).toBeNull();
    expect(agendaRegla(base({ ocupados: CUPO_POR_FRANJA }))).toBe('sin_cupo');
    expect(agendaRegla(base({ ocupados: 2, capacidad: 2 }))).toBe('sin_cupo');
  });

  it('el menor número libre', () => {
    expect(siguienteNumero([])).toBe(1);
    expect(siguienteNumero([{ numero: 1, fecha: 'x', hora: 'y' }, { numero: 3, fecha: 'x', hora: 'y' }])).toBe(2);
    expect(siguienteNumero([1, 2, 3].map((numero) => ({ numero, fecha: 'x', hora: 'y' })))).toBeNull();
  });
});

describe('agenda: calendario de la semana', () => {
  it('lunes a viernes; el festivo sin franjas; lo pasado y lo lleno no se elige', () => {
    expect(lunesDe('2026-12-12')).toBe('2026-12-14'); // sábado → lunes siguiente
    expect(lunesDe('2026-12-16')).toBe('2026-12-14');
    const ahora = new Date('2026-12-21T15:00:00.000Z'); // lunes 21, 10:00
    const dias = calendarioSemana({ desde: '2026-12-23', ahora, festivos: FEST, ocupados: (f, h) => (f === '2026-12-22' && h === '07:00' ? CUPO_POR_FRANJA : 3) });
    expect(dias.map((d) => d.fecha)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']);
    expect(dias[4]).toMatchObject({ habil: false, franjas: [] });
    expect(dias[0]!.franjas.map((f) => f.estado)).toEqual(['pasada', 'pasada', 'pasada', 'libre', 'libre', 'libre']);
    expect(dias[1]!.franjas[0]).toMatchObject({ libres: 0, estado: 'llena' });
    expect(dias[1]!.franjas[1]).toMatchObject({ libres: CUPO_POR_FRANJA - 3, estado: 'libre' });
    expect(inicioSesion('2026-12-22', '07:00').toISOString()).toBe('2026-12-22T12:00:00.000Z');
  });
});

describe('agenda: resumen de la entidad', () => {
  const s = (id: string, nombre: string, sesiones: ServidorSesiones['sesiones']): ServidorSesiones => ({ id, nombre, email: `${id}@x.example`, entityId: 'e', entidad: 'E', sesiones });
  it('cuenta completos, en curso y sin agendar, y ordena por día y hora', () => {
    const r = resumirSesiones([
      s('a', 'Ana', [{ numero: 1, fecha: '2026-12-15', hora: '10:00' }, { numero: 2, fecha: '2026-12-17', hora: '07:00' }, { numero: 3, fecha: '2026-12-21', hora: '07:00' }]),
      s('b', 'Beto', [{ numero: 1, fecha: '2026-12-15', hora: '07:00' }]),
      s('c', 'Cata', []),
    ]);
    expect(r.resumen).toEqual({ servidores: 3, completos: 1, enCurso: 1, sinAgendar: 1, sesiones: 4 });
    expect(r.dias.map((d) => d.fecha)).toEqual(['2026-12-15', '2026-12-17', '2026-12-21']);
    expect(r.dias[0]!.sesiones.map((x) => x.servidor.nombre)).toEqual(['Beto', 'Ana']);
  });
});
