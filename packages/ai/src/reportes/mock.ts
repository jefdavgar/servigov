import type {
  CaseFromReportDraft,
  ReportCaseDrafter,
  ReportCategory,
  ReportTriage,
  ReportTriager,
  ReportTriageResult,
  Skill,
} from '@servigov/contracts';
import { riesgoPorReglas, sinTildes, taparNombres } from './nombres';

/*
 * Triage y borrador de caso simulados: palabras clave, deterministas y sin red.
 * Solo sugieren: la decisión la toma el equipo de contenido.
 */

const CATEGORIAS: ReadonlyArray<[ReportCategory, RegExp]> = [
  ['ciudadano_agresivo', /grit|insult|amenaz|agresiv|exaltad|groser|pegar|golpe|ofend|furios|bravo|brava/],
  ['accesibilidad', /sord|ciego|ciega|silla de ruedas|discapacidad|rampa|interprete|lengua de senas|baja vision|movilidad reducida/],
  ['falla_de_sistema', /sistema|plataforma|no carga|se cayo|caido|caida|sin conexion|internet|aplicativo|pagina/],
  ['tramite_confuso', /requisito|no entend|confus|tramite|no sabia que llevar|documentos/],
  ['fuera_de_protocolo', /protocolo|no supe que hacer|no sabia que hacer|no hay paso|no estaba en el manual/],
];

const HABILIDAD: Record<ReportCategory, Skill> = {
  ciudadano_agresivo: 'socioemocional',
  accesibilidad: 'tecnica',
  falla_de_sistema: 'estrategica',
  tramite_confuso: 'tecnica',
  fuera_de_protocolo: 'tecnica',
  otro: 'tecnica',
};

const COORDINACION = /fila|pico|muchas personas|redistribu|coordinador|turnos|congestion/;

/** Primera oración del texto ya redactado, máximo 300 caracteres. */
export const resumenDe = (texto: string): string => {
  const primera = texto.trim().split(/(?<=[.!?])\s+/)[0] ?? texto.trim();
  return primera.length <= 300 ? primera : `${primera.slice(0, 299).trimEnd()}…`;
};

export const triageDeterminista = (textoRedactado: string): ReportTriage => {
  const t = sinTildes(textoRedactado);
  const categoria = CATEGORIAS.find(([, re]) => re.test(t))?.[0] ?? 'otro';
  const habilidad = categoria !== 'ciudadano_agresivo' && COORDINACION.test(t) ? 'estrategica' : HABILIDAD[categoria];
  return {
    categoria,
    habilidad,
    resumen: resumenDe(textoRedactado),
    posibleCaso: categoria !== 'otro' && categoria !== 'falla_de_sistema' && textoRedactado.trim().length >= 40,
    riesgo: riesgoPorReglas(textoRedactado),
  };
};

export class MockReportTriager implements ReportTriager {
  async triage({ texto }: { texto: string }): Promise<ReportTriageResult> {
    const textoRedactado = taparNombres(texto);
    return { textoRedactado, triage: triageDeterminista(textoRedactado) };
  }
}

/** Personas ficticias para el ciudadano simulado (siempre se presenta como IA). */
const PERSONAS = [
  'Gloria Patiño, 52 años, comerciante; llega con prisa y se molesta si la hacen esperar.',
  'Hernán Quintero, 61 años, pensionado; desconfía porque ya le dieron información distinta.',
  'Yesica Morales, 29 años, mamá cabeza de hogar; viene con su bebé y poco tiempo.',
  'Wilson Cárdenas, 45 años, conductor; tiene el turno encima y habla fuerte.',
  'Rosalba Díaz, 70 años, vive sola; prefiere que le expliquen paso a paso.',
] as const;

const hash = (s: string): number => [...s].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7);

const TITULO: Record<ReportCategory, string> = {
  fuera_de_protocolo: 'Situación sin paso claro en el protocolo',
  ciudadano_agresivo: 'Ciudadano exaltado en el punto de atención',
  tramite_confuso: 'Ciudadano confundido con un trámite',
  falla_de_sistema: 'Atender mientras falla el sistema',
  accesibilidad: 'Atención con ajustes de accesibilidad',
  otro: 'Situación reportada por un servidor',
};

const OBJETIVO: Record<Skill, string> = {
  socioemocional: 'Reconocer la emoción de la persona, bajar la tensión con frases cortas y pedir apoyo al coordinador o a seguridad si hay riesgo.',
  tecnica: 'Aplicar el protocolo de atención: escuchar, explicar en pasos sencillos lo que sigue y cerrar con el siguiente paso claro.',
  estrategica: 'Organizar la atención cuando algo sale del plan: informar con honestidad, dar una alternativa y coordinar con el punto.',
};

export const borradorDeterminista = (input: { textoRedactado: string; triage: ReportTriage }): CaseFromReportDraft => {
  const { triage } = input;
  const persona = PERSONAS[hash(`${triage.categoria}|${triage.resumen}`) % PERSONAS.length]!;
  const nombre = persona.split(',')[0]!.split(' ')[0]!;
  return {
    titulo: TITULO[triage.categoria],
    personaSimulada: persona,
    situacion: `${nombre} llega al punto de atención en una situación parecida a la que reportó un servidor: ${triage.resumen.replace(/\[[^\]]+\]/g, 'la persona')}`,
    objetivo: OBJETIVO[triage.habilidad],
  };
};

export class MockReportCaseDrafter implements ReportCaseDrafter {
  async draft(input: { textoRedactado: string; triage: ReportTriage }): Promise<CaseFromReportDraft> {
    return borradorDeterminista(input);
  }
}
