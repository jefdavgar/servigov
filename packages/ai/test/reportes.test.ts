import { ReportTriage, type ReportTriage as Triage } from '@servigov/contracts';
import { describe, expect, it } from 'vitest';
import {
  ClaudeReportCaseDrafter,
  ClaudeReportTriager,
  createAi,
  MockReportCaseDrafter,
  MockReportTriager,
  NOMBRE_TAPADO,
  REPORT_AI_ATTEMPTS,
  ReportAiError,
  riesgoPorReglas,
  taparNombres,
} from '../src';
import { fakeClaude, textoDe } from './fake-claude';

const AGRESIVO =
  'La señora María Pérez llegó gritando porque el sistema no le cargaba el recibo. Doña María dijo que me iba a esperar afuera para pegarme. No supe qué hacer.';

describe('taparNombres (reglas, sin IA)', () => {
  it('tapa nombres propios después de señor, señora, don, doña, «se llama»', () => {
    expect(taparNombres('La señora María Pérez de la Hoz llegó.')).toBe(`La señora ${NOMBRE_TAPADO} llegó.`);
    expect(taparNombres('El señor Pérez y don Julio Andrés.')).toBe(`El señor ${NOMBRE_TAPADO} y don ${NOMBRE_TAPADO}.`);
    expect(taparNombres('Un ciudadano que se llama Ómar Ruiz me insultó')).toBe(`Un ciudadano que se llama ${NOMBRE_TAPADO} me insultó`);
    expect(taparNombres('Señora Rosa, espere.')).toBe(`Señora ${NOMBRE_TAPADO}, espere.`);
  });

  it('no toca palabras en minúscula ni lo que no es un nombre', () => {
    expect(taparNombres('la señora del predial no entendía el trámite')).toBe('la señora del predial no entendía el trámite');
  });

  it('riesgo por reglas: amenazas o violencia', () => {
    expect(riesgoPorReglas('me dijo que me iba a pegar')).toBe(true);
    expect(riesgoPorReglas('Me amenazó con un cuchillo')).toBe(true);
    expect(riesgoPorReglas('No entendía los requisitos del trámite')).toBe(false);
  });
});

describe('triage simulado (determinista)', () => {
  it('sugiere categoría, habilidad y riesgo, y tapa nombres; mismo texto = mismo resultado', async () => {
    const t = new MockReportTriager();
    const a = await t.triage({ texto: AGRESIVO });
    expect(ReportTriage.parse(a.triage)).toEqual(a.triage);
    expect(a.triage).toMatchObject({ categoria: 'ciudadano_agresivo', habilidad: 'socioemocional', riesgo: true, posibleCaso: true });
    expect(a.textoRedactado).not.toMatch(/María|Pérez/);
    expect(a.triage.resumen).not.toMatch(/María|Pérez/);
    expect(await t.triage({ texto: AGRESIVO })).toEqual(a);
  });

  it('categorías por palabras clave', async () => {
    const t = new MockReportTriager();
    const cat = async (texto: string) => (await t.triage({ texto })).triage;
    expect(await cat('Se cayó el sistema toda la mañana y la fila creció.')).toMatchObject({ categoria: 'falla_de_sistema', riesgo: false });
    expect(await cat('Llegó una persona sorda y no teníamos intérprete de lengua de señas.')).toMatchObject({ categoria: 'accesibilidad' });
    expect(await cat('El ciudadano no entendía los requisitos del trámite de estratificación.')).toMatchObject({ categoria: 'tramite_confuso', habilidad: 'tecnica' });
  });
});

describe('borrador de caso simulado', () => {
  it('arma un caso con persona ficticia y sin datos del reporte', async () => {
    const triage: Triage = { categoria: 'ciudadano_agresivo', habilidad: 'socioemocional', resumen: 'Ciudadano exaltado por el sistema caído.', posibleCaso: true, riesgo: true };
    const d = await new MockReportCaseDrafter().draft({ textoRedactado: `La señora ${NOMBRE_TAPADO} llegó gritando.`, triage });
    expect(d.personaSimulada).toMatch(/,/);
    expect(d.titulo.length).toBeGreaterThan(0);
    expect(`${d.titulo} ${d.situacion} ${d.objetivo}`).not.toMatch(/\[nombre\]/);
    expect(await new MockReportCaseDrafter().draft({ textoRedactado: 'x', triage })).toEqual(await new MockReportCaseDrafter().draft({ textoRedactado: 'x', triage }));
  });
});

const respuestaTriage = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    textoRedactado: `La señora ${NOMBRE_TAPADO} llegó gritando porque el sistema no le cargaba el recibo. Doña ${NOMBRE_TAPADO} dijo que me iba a esperar afuera para pegarme. No supe qué hacer.`,
    categoria: 'ciudadano_agresivo',
    habilidad: 'socioemocional',
    resumen: 'Ciudadana exaltada amenaza al servidor por una falla del sistema.',
    posibleCaso: true,
    riesgo: true,
    ...over,
  });

describe('triage con Claude (SDK simulado)', () => {
  it('JSON válido al primer intento: modelo rápido, salida json_schema, texto dentro de etiquetas', async () => {
    const { client, calls } = fakeClaude([respuestaTriage()]);
    const r = await new ClaudeReportTriager(client, 'claude-haiku-5-5').triage({ texto: AGRESIVO });
    expect(r.triage).toMatchObject({ categoria: 'ciudadano_agresivo', riesgo: true });
    expect(r.textoRedactado).not.toMatch(/María|Pérez/);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.model).toBe('claude-haiku-5-5');
    expect(calls[0]!.output_config?.format?.type).toBe('json_schema');
    expect(textoDe(calls[0]!)).toMatch(/<reporte>/);
  });

  it('el nombre que el modelo tapó una vez se tapa en todo el texto y en el resumen', async () => {
    const { client } = fakeClaude([
      respuestaTriage({
        textoRedactado: `La señora ${NOMBRE_TAPADO} llegó gritando porque el sistema no le cargaba el recibo. Doña María dijo que me iba a esperar afuera para pegarme. No supe qué hacer.`,
        resumen: 'María Pérez amenaza al servidor.',
      }),
    ]);
    const r = await new ClaudeReportTriager(client, 'm').triage({ texto: AGRESIVO });
    expect(r.textoRedactado).not.toMatch(/María|Pérez/);
    expect(r.triage.resumen).not.toMatch(/María|Pérez/);
  });

  it('el riesgo de las reglas manda aunque el modelo diga que no', async () => {
    const { client } = fakeClaude([respuestaTriage({ riesgo: false })]);
    expect((await new ClaudeReportTriager(client, 'm').triage({ texto: AGRESIVO })).triage.riesgo).toBe(true);
  });

  it('si el modelo cambia el texto (además de tapar nombres) se reintenta con los errores', async () => {
    const { client, calls } = fakeClaude([
      respuestaTriage({ textoRedactado: 'Una ciudadana se enojó.' }),
      respuestaTriage(),
    ]);
    const r = await new ClaudeReportTriager(client, 'm').triage({ texto: AGRESIVO });
    expect(r.triage.categoria).toBe('ciudadano_agresivo');
    expect(calls).toHaveLength(2);
    expect(textoDe(calls[1]!)).toMatch(/texto_alterado/);
    expect(calls[1]!.messages.at(-1)!.role).toBe('user');
  });

  it('dos fallas (JSON inválido o rechazo) → ReportAiError; los errores de red se propagan', async () => {
    const { client, calls } = fakeClaude(['no es json', { refusal: true }]);
    await expect(new ClaudeReportTriager(client, 'm').triage({ texto: AGRESIVO })).rejects.toBeInstanceOf(ReportAiError);
    expect(calls).toHaveLength(REPORT_AI_ATTEMPTS);

    const caido = fakeClaude([]);
    await expect(new ClaudeReportTriager(caido.client, 'm').triage({ texto: AGRESIVO })).rejects.toThrow(/sin más respuestas/);
  });

  it('categoría fuera de la lista se rechaza', async () => {
    const { client } = fakeClaude([respuestaTriage({ categoria: 'chisme' }), respuestaTriage({ categoria: 'chisme' })]);
    await expect(new ClaudeReportTriager(client, 'm').triage({ texto: AGRESIVO })).rejects.toThrow(/esquema_invalido/);
  });
});

const triageBase: Triage = { categoria: 'ciudadano_agresivo', habilidad: 'socioemocional', resumen: 'Ciudadana exaltada.', posibleCaso: true, riesgo: true };
const respuestaCaso = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    titulo: 'Ciudadana exaltada por una falla del sistema',
    personaSimulada: 'Gloria Patiño, 52 años, comerciante; llega molesta y con prisa.',
    situacion: 'Gloria llega molesta porque el sistema no carga su recibo y amenaza con quejarse.',
    objetivo: 'Reconocer la emoción, explicar la alternativa y pedir apoyo si sube la tensión.',
    ...over,
  });

describe('borrador de caso con Claude (SDK simulado)', () => {
  it('JSON válido: caso con persona ficticia', async () => {
    const { client, calls } = fakeClaude([respuestaCaso()]);
    const d = await new ClaudeReportCaseDrafter(client, 'm').draft({ textoRedactado: `La señora ${NOMBRE_TAPADO} gritó.`, triage: triageBase });
    expect(d.titulo).toMatch(/exaltada/);
    expect(textoDe(calls[0]!)).toMatch(/<reporte>/);
  });

  it('marcadores o datos personales en el borrador → reintento; dos fallas → ReportAiError', async () => {
    const { client, calls } = fakeClaude([
      respuestaCaso({ situacion: `La señora ${NOMBRE_TAPADO} llega molesta.` }),
      respuestaCaso({ situacion: 'Llama al 3001234567 y escribe a gloria@correo.example.' }),
    ]);
    await expect(new ClaudeReportCaseDrafter(client, 'm').draft({ textoRedactado: 'x', triage: triageBase })).rejects.toBeInstanceOf(ReportAiError);
    expect(calls).toHaveLength(2);
    expect(textoDe(calls[1]!)).toMatch(/marcador/);
  });
});

describe('fábrica', () => {
  it('expone ai.reportes.triage y ai.reportes.draftCase en mock y en real', async () => {
    const mock = createAi({ mode: 'mock', env: {} });
    expect((await mock.reportes.triage({ texto: AGRESIVO })).triage.riesgo).toBe(true);
    expect((await mock.reportes.draftCase({ textoRedactado: 'x', triage: triageBase })).titulo).toBeTruthy();

    const { client, calls } = fakeClaude([respuestaTriage(), respuestaCaso()]);
    const real = createAi({ mode: 'real', env: {}, deps: { claude: client } });
    expect((await real.reportes.triage({ texto: AGRESIVO })).triage.categoria).toBe('ciudadano_agresivo');
    expect((await real.reportes.draftCase({ textoRedactado: 'x', triage: triageBase })).personaSimulada).toMatch(/Gloria/);
    expect(calls.map((c) => c.model)).toEqual([real.modelos.rapido, real.modelos.rapido]);
  });
});
