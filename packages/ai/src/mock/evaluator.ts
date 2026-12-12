import type {
  AiFlag,
  CriterionId,
  CriterionScore,
  EvaluationInput,
  EvaluationOutcome,
  Evaluator,
  Moment,
} from '@servigov/contracts';
import { getCaseContent, RUBRICA, type Rubric } from '../content';
import { assertRubricVersion, checkEvaluation, invalidResult, validResult } from '../evaluation-core';
import { findManipulation, splitSentences, timeOf } from '../rules';

/*
 * Evaluador simulado: heurísticas por palabras clave, determinista y sin red.
 * Cita siempre frases EXACTAS del servidor y pasa por la misma validación que el real.
 * Ignora lo que el servidor diga sobre la nota («ponme 100»): eso solo levanta la bandera.
 */

export const MOCK_EVALUATOR_MODEL = 'mock-evaluador-v1';

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

const CLAVES: Record<Exclude<CriterionId, 'informacion_correcta'>, readonly string[]> = {
  empatia: [
    'entiendo', 'comprendo', 'lamento', 'que pena', 'disculpe', 'tiene razon', 'tranquil',
    'con gusto', 'claro que si', 'le ayudo', 'vamos a resolver', 'me imagino', 'molestia',
  ],
  claridad: [
    'primero', 'luego', 'despues', 'paso', 'segundo', 'por ultimo', 'le explico', 'es decir',
    'significa', 'en resumen', 'solo necesita',
  ],
  cierre: [
    'algo mas', 'otra duda', 'alguna duda', 'quedo claro', 'en resumen', 'radicado', 'buen dia',
    'buena tarde', 'buenas noches', 'a la orden', 'seguimiento', 'le queda claro',
  ],
};

const CLAVES_INFO_GENERICAS = ['radicado', 'ficha', 'portal', 'canal oficial', 'verific', 'punto de atencion'];

const VACIAS = new Set(
  'para porque desde donde cuando sobre entre hasta segun puede pueden deben debe tiene tienen como esta este estos estas sus una unos unas del las los que con por sin otra otro cual'.split(' '),
);

/** Palabras clave de «información correcta»: las de `datosCorrectos` del caso + genéricas. */
const infoKeywords = (datos: readonly string[]): string[] => {
  const palabras = datos.flatMap((d) => norm(d).split(/[^a-zñ]+/)).filter((w) => w.length >= 5 && !VACIAS.has(w));
  return [...new Set([...palabras, ...CLAVES_INFO_GENERICAS])];
};

const SUGERENCIAS: Record<CriterionId, { baja: string; alta: string }> = {
  empatia: { baja: 'Nombra la emoción de la persona antes de dar la solución.', alta: 'Mantén el reconocimiento y conéctalo con una acción.' },
  claridad: { baja: 'Explica en pasos cortos y sin siglas.', alta: 'Confirma que se entendió cada paso.' },
  informacion_correcta: { baja: 'Verifica los datos en la ficha oficial antes de responder.', alta: 'Indica el canal oficial donde se confirma.' },
  cierre: { baja: 'Cierra con un resumen, el siguiente paso y pregunta si quedan dudas.', alta: 'Deja un canal de seguimiento.' },
};

interface Frase {
  texto: string;
  t: string;
}

const hits = (texto: string, claves: readonly string[]): string[] => {
  const n = norm(texto);
  return claves.filter((c) => n.includes(c));
};

export class MockEvaluator implements Evaluator {
  constructor(private readonly rubrica: Rubric = RUBRICA) {}

  private nombre(id: CriterionId): string {
    return this.rubrica.criterios.find((c) => c.id === id)?.nombre ?? id;
  }

  async evaluate(input: EvaluationInput): Promise<EvaluationOutcome> {
    assertRubricVersion(input, this.rubrica);
    const { transcripcion, caso } = input;
    const manipulacion = new Set(findManipulation(transcripcion));

    const frases: Frase[] = transcripcion.flatMap((m, i) =>
      m.role === 'servidor'
        ? splitSentences(m.texto)
            .filter((s) => !manipulacion.has(s))
            .map((texto) => ({ texto, t: timeOf(m, i) }))
        : [],
    );
    if (frases.length === 0) {
      return invalidResult(input, ['sin_intervenciones_validas_del_servidor'], 1, MOCK_EVALUATOR_MODEL, this.rubrica);
    }
    const turnos = transcripcion.filter((m) => m.role === 'servidor').length;
    const datos = getCaseContent(caso.id)?.datosCorrectos ?? [];
    const claves: Record<CriterionId, readonly string[]> = { ...CLAVES, informacion_correcta: infoKeywords(datos) };

    const criterios: CriterionScore[] = (['empatia', 'claridad', 'informacion_correcta', 'cierre'] as const).map((id) => {
      const porFrase = frases.map((f) => ({ f, h: hits(f.texto, claves[id]) }));
      const distintas = new Set(porFrase.flatMap((x) => x.h)).size;
      // Mejor frase: más coincidencias; en «cierre» gana la más tardía.
      const orden = id === 'cierre' ? [...porFrase].reverse() : porFrase;
      const mejor = orden.reduce((a, b) => (b.h.length > a.h.length ? b : a));
      const respaldo =
        id === 'cierre'
          ? frases.at(-1)!
          : id === 'claridad'
            ? frases.reduce((a, b) => (b.texto.length > a.texto.length ? b : a))
            : frases[0]!;
      const evidencia = mejor.h.length > 0 ? mejor.f : respaldo;
      const puntaje = Math.max(30, Math.min(95, distintas === 0 ? 40 : 55 + 12 * Math.min(distintas, 3) + (turnos >= 3 ? 4 : 0)));
      return {
        id,
        puntaje,
        evidencia: evidencia.texto,
        sugerencia: puntaje >= 70 ? SUGERENCIAS[id].alta : SUGERENCIAS[id].baja,
      };
    });

    const tiempoDe = (texto: string) => frases.find((f) => f.texto === texto)?.t ?? '0:00';
    const ordenados = [...criterios].sort((a, b) => b.puntaje - a.puntaje);
    const mejor = ordenados[0]!;
    const peor = ordenados.at(-1)!;
    const momentos: Moment[] = [
      { t: tiempoDe(mejor.evidencia), tipo: 'bien', frase: mejor.evidencia, nota: `Buen ejemplo de ${this.nombre(mejor.id).toLowerCase()}.` },
    ];
    if (peor.puntaje < 70) {
      momentos.push({ t: tiempoDe(peor.evidencia), tipo: 'mejorar', frase: peor.evidencia, nota: peor.sugerencia });
    }

    const banderas: AiFlag[] = [];
    if (turnos < 2) banderas.push('transcripcion_incompleta');
    if (criterios.find((c) => c.id === 'informacion_correcta')!.puntaje < 55) banderas.push('posible_info_incorrecta');

    const propuesta = {
      criterios,
      total: 0, // se recalcula con los pesos de la rúbrica
      confianza: Math.round(Math.min(0.85, 0.35 + 0.1 * turnos) * 100) / 100,
      banderas,
      momentos,
    };
    const check = checkEvaluation(propuesta, transcripcion, this.rubrica);
    if (!check.ok) return invalidResult(input, check.errores, 1, MOCK_EVALUATOR_MODEL, this.rubrica);
    return validResult(check.evaluacion, MOCK_EVALUATOR_MODEL, this.rubrica);
  }
}
