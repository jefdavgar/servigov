import { describe, expect, it } from 'vitest';
import { cargarContenido, FichaTramite, FuentesGuardadas, TramiteResumen } from '../src';

const fuentes = new FuentesGuardadas();
const { fichas, entidades } = cargarContenido();

describe('content/fuentes (fichas de ejemplo con forma SUIT)', () => {
  it('5 fichas válidas de Bogotá, marcadas como ejemplo y sin fecha', () => {
    expect(fichas).toHaveLength(5);
    for (const f of fichas) {
      expect(FichaTramite.safeParse(f).success).toBe(true);
      expect(f.ejemplo).toBe(true);
      expect(f.as_of).toBeNull();
      expect(f.municipio?.codigoDane).toBe('11001');
      expect(f.enlaces.govco).toMatch(/^https:\/\/www\.gov\.co\//);
      expect(f.requisitos.length).toBeGreaterThan(0);
      expect(f.canales.length).toBeGreaterThan(0);
    }
    const nombres = fichas.map((f) => f.nombre.toLowerCase()).join(' | ');
    for (const tema of ['predial', 'estratificación', 'licencia de construcción', 'paz y salvo', 'tránsito']) {
      expect(nombres).toContain(tema);
    }
  });

  it('entidades de ejemplo sin datos de personas', () => {
    expect(entidades.length).toBeGreaterThan(0);
    for (const e of entidades) {
      expect(Object.keys(e)).not.toContain('email');
      expect(Object.keys(e)).not.toContain('representanteLegal');
    }
  });

  it('el esquema rechaza montos, normas exactas, as_of en ejemplos y enlaces fuera de gov.co', () => {
    const base = fichas[0]!;
    const valida = (cambio: Partial<FichaTramite>) => FichaTramite.safeParse({ ...base, ...cambio }).success;
    expect(valida({ costos: { gratuito: false, detalle: ['Cuesta $ 25.000'] } })).toBe(false);
    expect(valida({ requisitos: ['Según el Decreto 123 de 2020'] })).toBe(false);
    expect(valida({ as_of: '2026-12-01' })).toBe(false);
    expect(valida({ enlaces: { ...base.enlaces, govco: 'https://example.com/tramite' } })).toBe(false);
    expect(valida({ extra: 1 } as never)).toBe(false);
    // Una ficha real (no ejemplo) sí puede traer fecha.
    expect(valida({ id: '44', ejemplo: false, as_of: '2026-12-01' })).toBe(true);
  });
});

describe('FuentesGuardadas', () => {
  it('busca trámites sin tildes ni mayúsculas, solo en el municipio pedido', async () => {
    const r = await fuentes.buscarTramites({ texto: 'ESTRATIFICACION', municipio: '11001' });
    expect(r.total).toBe(1);
    expect(r.resultados[0]!.nombre).toContain('estratificación');
    expect(TramiteResumen.safeParse(r.resultados[0]).success).toBe(true);
    expect(r.as_of).toBeNull();
    expect(await fuentes.buscarTramites({ texto: 'predial', municipio: '05001' })).toMatchObject({ total: 0 });
  });

  it('sin texto lista todo Bogotá (municipio por defecto) y pagina', async () => {
    const todo = await fuentes.buscarTramites({ texto: '' });
    expect(todo.total).toBe(5);
    const p2 = await fuentes.buscarTramites({ texto: '', porPagina: 2, pagina: 3 });
    expect(p2.resultados).toHaveLength(1);
  });

  it('ficha por id; null si no existe', async () => {
    expect((await fuentes.fichaTramite('ejemplo-predial'))?.entidad.nombre).toBe('Secretaría Distrital de Hacienda');
    expect(await fuentes.fichaTramite('no-existe')).toBeNull();
  });

  it('busca entidades por departamento en formato SIGEP', async () => {
    const r = await fuentes.buscarEntidades({ texto: 'movilidad', departamento: 'BOGOTÁ. D.C.' });
    expect(r.resultados.map((e) => e.nombre)).toContain('Secretaría Distrital de Movilidad');
    expect((await fuentes.buscarEntidades({ texto: '', departamento: 'bogota d c' })).total).toBe(entidades.length);
    expect((await fuentes.buscarEntidades({ texto: '', departamento: 'CÓRDOBA' })).total).toBe(0);
  });
});
