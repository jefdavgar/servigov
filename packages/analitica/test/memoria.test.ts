import { describe, expect, it } from 'vitest';
import { AnaliticaMemoria, medianaBaja } from '../src';
import { CON_CORREO, EVENTOS, REPETIDO } from './eventos';

const cargar = async () => {
  const a = new AnaliticaMemoria();
  const r = await a.registrarLote([...EVENTOS, REPETIDO, CON_CORREO]);
  return { a, r };
};

describe('AnaliticaMemoria: registro', () => {
  it('acepta los eventos válidos, descarta el que trae correo y no duplica re-copias', async () => {
    const { a, r } = await cargar();
    expect(r.aceptados).toBe(EVENTOS.length + 1);
    expect(r.descartados).toEqual([{ indice: EVENTOS.length + 1, motivo: expect.stringContaining('payload') }]);
    expect(await a.filasDeEntidad('ent-a')).toHaveLength(11);
    expect(JSON.stringify(await a.filasDeEntidad('ent-a'))).not.toContain('@');
  });

  it('registrar() individual devuelve el mismo resumen', async () => {
    const a = new AnaliticaMemoria();
    expect(await a.registrar(EVENTOS[0])).toEqual({ aceptados: 1, descartados: [] });
    expect((await a.registrar({ nada: 1 })).aceptados).toBe(0);
  });
});

describe('AnaliticaMemoria: consultas del tablero', () => {
  it('avance por entidad y ruta', async () => {
    const { a } = await cargar();
    expect(await a.avancePorRuta()).toEqual([
      { entityId: 'ent-a', routeId: 'r1', inscritos: 2, leccionesCompletadas: 1, practicasEnviadas: 2, practicasValidadas: 2, servidoresConValidacion: 2, certificados: 1, avanceCertificacion: 0.5 },
      { entityId: 'ent-a', routeId: 'r2', inscritos: 1, leccionesCompletadas: 0, practicasEnviadas: 1, practicasValidadas: 1, servidoresConValidacion: 1, certificados: 0, avanceCertificacion: 0 },
      { entityId: 'ent-b', routeId: 'r1', inscritos: 1, leccionesCompletadas: 0, practicasEnviadas: 1, practicasValidadas: 1, servidoresConValidacion: 1, certificados: 1, avanceCertificacion: 1 },
    ]);
  });

  it('criterios más débiles con la nota de la mentora (no la de la IA)', async () => {
    const { a } = await cargar();
    expect(await a.criteriosDebiles()).toEqual([
      { criterio: 'informacion_correcta', promedioMentora: 62.5, revisiones: 4 },
      { criterio: 'empatia', promedioMentora: 70, revisiones: 4 },
      { criterio: 'claridad', promedioMentora: 71.3, revisiones: 4 },
      { criterio: 'cierre', promedioMentora: 71.3, revisiones: 4 },
    ]);
    // Con las notas de la IA, información correcta daría (60+85+70)/3 = 71.7: no es lo que se muestra.
    expect(await a.criteriosDebiles({ entityId: 'ent-a' })).toEqual([
      { criterio: 'informacion_correcta', promedioMentora: 60, revisiones: 3 },
      { criterio: 'empatia', promedioMentora: 70, revisiones: 3 },
      { criterio: 'claridad', promedioMentora: 71.7, revisiones: 3 },
      { criterio: 'cierre', promedioMentora: 71.7, revisiones: 3 },
    ]);
    expect(await a.criteriosDebiles({ entityId: 'nadie' })).toEqual([
      { criterio: 'empatia', promedioMentora: null, revisiones: 0 },
      { criterio: 'claridad', promedioMentora: null, revisiones: 0 },
      { criterio: 'informacion_correcta', promedioMentora: null, revisiones: 0 },
      { criterio: 'cierre', promedioMentora: null, revisiones: 0 },
    ]);
  });

  it('tiempo de la propuesta IA a la validación humana (sin propuesta no cuenta)', async () => {
    const { a } = await cargar();
    expect(await a.tiempoHastaValidacion()).toEqual([
      { entityId: 'ent-a', revisiones: 2, promedioMinutos: 75, medianaMinutos: 30, maximoMinutos: 120 },
      { entityId: 'ent-b', revisiones: 1, promedioMinutos: 10, medianaMinutos: 10, maximoMinutos: 10 },
    ]);
  });

  it('tasa de ajuste de la mentora frente a la IA', async () => {
    const { a } = await cargar();
    expect(await a.tasaDeAjuste()).toEqual([
      { entityId: 'ent-a', revisiones: 2, ajustadas: 1, tasaAjuste: 0.5, deltaPromedio: -6.5, sinPropuesta: 1 },
      { entityId: 'ent-b', revisiones: 1, ajustadas: 0, tasaAjuste: 0, deltaPromedio: 0, sinPropuesta: 0 },
    ]);
  });

  it('certificados emitidos por mes y filtro de fechas', async () => {
    const { a } = await cargar();
    expect(await a.certificadosEmitidos()).toEqual([
      { entityId: 'ent-a', routeId: 'r1', mes: '2026-12', certificados: 1 },
      { entityId: 'ent-b', routeId: 'r1', mes: '2027-01', certificados: 1 },
    ]);
    expect(await a.certificadosEmitidos({ desde: '2027-01-01T00:00:00Z' })).toEqual([
      { entityId: 'ent-b', routeId: 'r1', mes: '2027-01', certificados: 1 },
    ]);
    expect(await a.avancePorRuta({ desde: '2027-01-01T00:00:00Z' })).toEqual([
      { entityId: 'ent-b', routeId: 'r1', inscritos: 0, leccionesCompletadas: 0, practicasEnviadas: 0, practicasValidadas: 0, servidoresConValidacion: 0, certificados: 1, avanceCertificacion: null },
    ]);
  });

  it('filtro por ruta', async () => {
    const { a } = await cargar();
    expect((await a.avancePorRuta({ routeId: 'r2' })).map((x) => x.routeId)).toEqual(['r2']);
  });

  it('mediana baja como quantileExactLow(0.5)', () => {
    expect(medianaBaja([3, 1, 2])).toBe(2);
    expect(medianaBaja([4, 1, 3, 2])).toBe(2);
    expect(medianaBaja([])).toBe(0);
  });
});
