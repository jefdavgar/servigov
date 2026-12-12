import { describe, expect, it } from 'vitest';
import { generarCasoDesdeFicha, cargarContenido } from '@servigov/fuentes';
import { caseDraftView, isPracticeVisible } from '../../src/domain/cases';

const ficha = cargarContenido().fichas[0]!;

describe('casos desde fichas SUIT', () => {
  it('un borrador nunca es visible en la práctica; solo uno aprobado', () => {
    expect(isPracticeVisible('borrador')).toBe(false);
    expect(isPracticeVisible('aprobado')).toBe(true);
  });

  it('vista para contenido: datos correctos con la fuente citada, advertencias y quién aprobó', () => {
    const b = generarCasoDesdeFicha(ficha, { unitId: 'unit-1', canal: 'virtual' });
    const v = caseDraftView({
      row: { id: b.caso.id, unitId: 'unit-1', titulo: b.caso.titulo, personaSimulada: b.caso.personaSimulada, situacion: b.caso.situacion, objetivo: b.caso.objetivo, vozId: null, estado: 'borrador', borrador: b, aprobadoEn: null },
      creadoPor: { id: 'd1', nombre: 'Diana' },
      aprobadoPor: null,
    });
    expect(v).toMatchObject({ estado: 'borrador', canal: 'virtual', propuestoPor: 'generador', aprobadoPor: null, creadoPor: { id: 'd1', nombre: 'Diana' } });
    expect(v.caso.unitId).toBe('unit-1');
    expect(v.datosCorrectos.at(-1)).toMatch(/^Fuente: ficha SUIT/);
    expect(v.advertencias).toContain('ficha_de_ejemplo');
    expect(v.fuente).toMatchObject({ ejemplo: true, asOf: null, tramite: ficha.nombre });
  });
});
