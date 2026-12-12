import { CaseContent } from '@servigov/ai';
import { describe, expect, it } from 'vitest';
import {
  aprobarBorrador,
  BorradorCaso,
  casoParaContenido,
  cargarContenido,
  generarCasoDesdeFicha,
  redactarConIa,
  type FichaTramite,
  type RedactorDeCasos,
} from '../src';

const { fichas } = cargarContenido();
const predial = fichas.find((f) => f.id === 'ejemplo-predial')!;

describe('generarCasoDesdeFicha', () => {
  it('nace como borrador, sin aprobación, propuesto por el generador', () => {
    const b = generarCasoDesdeFicha(predial);
    expect(BorradorCaso.safeParse(b).success).toBe(true);
    expect(b).toMatchObject({ estado: 'borrador', aprobadoPor: null, aprobadoEn: null, propuestoPor: 'generador' });
  });

  it('el caso tiene la forma de content/casos (CaseContent de @servigov/ai)', () => {
    for (const f of fichas) {
      const r = CaseContent.safeParse(generarCasoDesdeFicha(f).caso);
      expect(r.success, f.id).toBe(true);
    }
  });

  it('datosCorrectos sale de la ficha y termina con la fuente citada', () => {
    const { caso, fuente, advertencias } = generarCasoDesdeFicha(predial);
    for (const r of predial.requisitos) expect(caso.datosCorrectos.join('\n')).toContain(r.replace(/\.$/, ''));
    for (const c of predial.costos.detalle) expect(caso.datosCorrectos.join('\n')).toContain(c.replace(/\.$/, ''));
    expect(caso.datosCorrectos.at(-1)).toBe(
      'Fuente: ficha SUIT «Declaración y pago del impuesto predial unificado» de Secretaría Distrital de Hacienda (https://www.gov.co/), ficha de ejemplo sin fecha.',
    );
    expect(fuente).toEqual({
      tipo: 'suit',
      fichaId: 'ejemplo-predial',
      tramite: predial.nombre,
      entidad: predial.entidad.nombre,
      enlace: 'https://www.gov.co/',
      as_of: null,
      ejemplo: true,
    });
    expect(advertencias).toEqual(['ficha_de_ejemplo']);
  });

  it('es determinista y respeta las opciones', () => {
    expect(generarCasoDesdeFicha(predial)).toEqual(generarCasoDesdeFicha(predial));
    const b = generarCasoDesdeFicha(predial, { unitId: 'unidad-claridad', canal: 'telefonico' });
    expect(b.caso).toMatchObject({ id: 'caso-suit-ejemplo-predial', unitId: 'unidad-claridad', canal: 'telefonico', tipo: 'practica' });
  });

  it('una ficha real cita su fecha y una vacía levanta advertencias', () => {
    const real: FichaTramite = { ...predial, id: '44', ejemplo: false, as_of: '2026-12-11', requisitos: [], canales: [] };
    const b = generarCasoDesdeFicha(real);
    expect(b.caso.datosCorrectos.at(-1)).toContain('datos al 2026-12-11');
    expect(b.advertencias).toEqual(['ficha_sin_requisitos', 'ficha_sin_canales']);
  });
});

describe('validación humana del borrador', () => {
  it('un borrador no se publica; una persona de contenido lo aprueba', () => {
    const b = generarCasoDesdeFicha(predial);
    expect(() => casoParaContenido(b)).toThrow(/aprobación humana/);
    expect(() => aprobarBorrador(b, { id: 'u-mentora', rol: 'mentora' })).toThrow(/contenido/);
    const ok = aprobarBorrador(b, { id: 'u-contenido', rol: 'contenido' }, new Date('2026-12-12T15:00:00Z'));
    expect(ok).toMatchObject({ estado: 'aprobado', aprobadoPor: 'u-contenido', aprobadoEn: '2026-12-12T15:00:00.000Z' });
    expect(casoParaContenido(ok)).toEqual(b.caso);
    expect(() => aprobarBorrador(ok, { id: 'u-contenido', rol: 'contenido' })).toThrow(/ya estaba/);
  });
});

describe('redactarConIa (gancho para Claude)', () => {
  it('toma solo lo narrativo; datosCorrectos y fuente siguen saliendo de la ficha; sigue en borrador', async () => {
    const redactor: RedactorDeCasos = {
      redactar: async () =>
        ({
          situacion: 'Doña Marta llega con la factura en la mano y no entiende el valor.',
          guion: [{ texto: '¿Por qué me salió tan caro este año?', emocion: 3 }],
          datosCorrectos: ['Dato inventado por la IA'],
          estado: 'aprobado',
        }) as never,
    };
    const b = await redactarConIa(predial, redactor);
    const base = generarCasoDesdeFicha(predial);
    expect(b.estado).toBe('borrador');
    expect(b.propuestoPor).toBe('ia');
    expect(b.caso.situacion).toContain('Doña Marta');
    expect(b.caso.guion).toHaveLength(1);
    expect(b.caso.datosCorrectos).toEqual(base.caso.datosCorrectos);
    expect(b.fuente).toEqual(base.fuente);
  });

  it('una redacción inválida deja el borrador determinista', async () => {
    const b = await redactarConIa(predial, { redactar: async () => ({ personaSimulada: 'sin coma' }) });
    expect(b).toEqual(generarCasoDesdeFicha(predial));
  });
});
