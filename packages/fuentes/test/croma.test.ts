import { describe, expect, it, vi } from 'vitest';
import { CromaError, extraerSecciones, FichaTramite, FuentesCroma, TramiteResumen, type FetchLike } from '../src';

const procedimiento = {
  id: '44',
  number: 44,
  version: 3,
  state: 'PUBLICADO',
  procedure_class: 'UNICO',
  name: 'Certificado de estratificación',
  purpose: 'Saber el estrato de un inmueble.',
  result: 'Certificado',
  time_to_obtain: '1 día',
  entity_code: '9999',
  entity_name: 'Secretaría Distrital de Planeación',
  entity_order: 'TERRITORIAL',
  entity_level: 'DISTRITAL',
  department_code: '11',
  municipality_code: '11001',
  municipality_name: 'BOGOTÁ, D.C.',
  online: 'TOTALMENTE',
  online_url: 'https://example.org/en-linea',
  manual_url: null,
  entity_url: 'www.example.org',
  modified_at: '2026-10-01T00:00:00.000Z',
  created_at: '2026-01-01T00:00:00.000Z',
  official_url: 'https://www.gov.co/ficha-tramites-y-servicios/T44',
};

const markdown = `# Certificado de estratificación
## Documentos requeridos
- Dirección del inmueble.
- Documento de identidad.
## Costo
- No tiene costo.
## Canales de atención
- Presencial en la sede principal.
- Línea 195.
- Portal web de la entidad.
## Base legal
- Una norma.`;

interface Llamada {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

const fetchFalso = (respuestas: { status?: number; body: unknown; saldo?: string }[]) => {
  const llamadas: Llamada[] = [];
  const fn: FetchLike = async (url, init) => {
    llamadas.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const r = respuestas.shift()!;
    const status = r.status ?? 200;
    return {
      ok: status < 400,
      status,
      headers: { get: (n: string) => (n.toLowerCase() === 'x-ratelimit-remaining' ? (r.saldo ?? null) : null) },
      json: async () => r.body,
      text: async () => JSON.stringify(r.body),
    };
  };
  return { fn, llamadas };
};

describe('FuentesCroma (variante real, con fetch simulado)', () => {
  it('busca trámites con POST, bearer y filtros de la guía SUIT; normaliza y registra el saldo', async () => {
    const { fn, llamadas } = fetchFalso([
      { body: { data: { as_of: '2026-12-11', total: 1, count: 1, results: [procedimiento] } }, saldo: '1490' },
    ]);
    const onSaldo = vi.fn();
    const croma = new FuentesCroma({ apiKey: 'croma_test_x', fetch: fn, onSaldo });
    const r = await croma.buscarTramites({ texto: 'estratificación', municipio: '11001' });

    expect(llamadas[0]).toEqual({
      url: 'https://api.croma.run/co/suit/procedures-search/v1',
      headers: { authorization: 'Bearer croma_test_x', 'content-type': 'application/json' },
      body: { query: 'estratificación', municipality_code: '11001', order: 'any', page: 1, per_page: 10 },
    });
    expect(r.total).toBe(1);
    expect(r.as_of).toBe('2026-12-11');
    const t = r.resultados[0]!;
    expect(TramiteResumen.safeParse(t).success).toBe(true);
    expect(t).toMatchObject({
      id: '44',
      ejemplo: false,
      enLinea: 'totalmente',
      entidad: { nombre: 'Secretaría Distrital de Planeación', codigo: '9999' },
      municipio: { codigoDane: '11001' },
      enlaces: { govco: procedimiento.official_url, entidad: 'https://www.example.org' },
    });
    expect(onSaldo).toHaveBeenCalledWith(1490, '/co/suit/procedures-search/v1');
    expect(croma.creditosRestantes).toBe(1490);
  });

  it('ficha: lee el markdown por partes y saca requisitos, costos y canales', async () => {
    const [a, b] = [markdown.slice(0, 60), markdown.slice(60)];
    const { fn, llamadas } = fetchFalso([
      { body: { data: { as_of: 'x', found: true, procedure_id: '44', procedure: { ...procedimiento, content: { text: a, offset: 0, total_length: markdown.length, has_more: true, next_offset: 60 } } } } },
      { body: { data: { as_of: 'x', found: true, procedure_id: '44', procedure: { ...procedimiento, content: { text: b, offset: 60, total_length: markdown.length, has_more: false, next_offset: null } } } } },
    ]);
    const f = (await new FuentesCroma({ apiKey: 'k', fetch: fn }).fichaTramite('44'))!;
    expect(llamadas.map((l) => l.body)).toEqual([{ procedure_id: '44' }, { procedure_id: '44', offset: 60 }]);
    expect(FichaTramite.safeParse(f).success).toBe(true);
    expect(f.requisitos).toEqual(['Dirección del inmueble.', 'Documento de identidad.']);
    expect(f.costos).toEqual({ gratuito: true, detalle: ['No tiene costo.'] });
    expect(f.canales.map((c) => c.tipo)).toEqual(['presencial', 'telefonico', 'en_linea']);
    expect(f.contenido).toBe(markdown);
  });

  it('ficha inexistente → null (found: false es una respuesta, no un error)', async () => {
    const { fn } = fetchFalso([{ body: { data: { as_of: null, found: false, procedure_id: '0', procedure: null } } }]);
    expect(await new FuentesCroma({ apiKey: 'k', fetch: fn }).fichaTramite('0')).toBeNull();
  });

  it('entidades SIGEP: filtro de departamento y sin datos de personas', async () => {
    const entidad = {
      id: 'x', entity_id: 3098, sigep_code: '1', name: 'Alcaldía Mayor de Bogotá', nit: '899999061', verification_digit: '9',
      status: 'ACTIVA', entity_type: null, government_order: 'TERRITORIAL', sub_order: null, organic_classification: null,
      administrative_sector: 'Gestión pública', legal_nature: null, legal_personality: true, own_assets: true, post_conflict: false,
      department: 'BOGOTÁ. D.C.', municipality: 'BOGOTÁ. D.C.', department_key: null, municipality_key: null, dane_code: '11001',
      cuin_code: null, dnp_category: null, zone_type: null, address: 'Calle', email: 'alguien@example.org', website: null,
      phone: '1', mobile: null, legal_representative: 'Una Persona', parent_entity: null, latitude: null, longitude: null,
    };
    const { fn, llamadas } = fetchFalso([{ body: { data: { as_of: 'hoy', query: '', department: 'BOGOTÁ. D.C.', municipality: null, order: null, total: 1, total_pages: 1, page: 1, per_page: 20, count: 1, results: [entidad] } } }]);
    const r = await new FuentesCroma({ apiKey: 'k', fetch: fn }).buscarEntidades({ texto: 'alcaldia' });
    expect(llamadas[0]!.url).toBe('https://api.croma.run/co/sigep/entities-search/v1');
    expect(llamadas[0]!.body).toEqual({ query: 'alcaldia', department: 'BOGOTÁ. D.C.', page: 1, per_page: 20 });
    expect(r.resultados[0]).toMatchObject({ id: '3098', nombre: 'Alcaldía Mayor de Bogotá', ejemplo: false });
    expect(JSON.stringify(r)).not.toContain('alguien@example.org');
    expect(JSON.stringify(r)).not.toContain('Una Persona');
  });

  it('errores con el sobre de Croma (402 sin créditos) salen como CromaError', async () => {
    const { fn } = fetchFalso([
      { status: 402, body: { error: { type: 'billing_error', code: 'plan_limit_reached', message: 'Sin créditos' } }, saldo: '0' },
    ]);
    const croma = new FuentesCroma({ apiKey: 'k', fetch: fn });
    const e = await croma.buscarTramites({ texto: 'x' }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(CromaError);
    expect(e).toMatchObject({ status: 402, code: 'plan_limit_reached' });
    expect(croma.creditosRestantes).toBe(0);
  });

  it('sin llave no arranca', () => {
    expect(() => new FuentesCroma({ apiKey: '' })).toThrow(/CROMA_API_KEY/);
  });

  it('extraerSecciones tolera fichas sin secciones conocidas', () => {
    expect(extraerSecciones('Texto libre sin títulos')).toEqual({ requisitos: [], costos: { gratuito: null, detalle: [] }, canales: [] });
  });
});
