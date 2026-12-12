import type { AiEvaluation } from './evaluation';

/*
 * Ejemplos ficticios para pruebas, mocks y documentación. Nombres y casos inventados.
 */

export const EXAMPLE_TRANSCRIPT = [
  'Ciudadana (IA): Buenos días, vengo por lo del recibo del impuesto y ya es la tercera vez.',
  'Servidor: Entiendo su molestia, tres veces es mucho. Vamos a resolverlo hoy.',
  'Servidor: El recibo se descarga en línea con el número de chip del predio.',
  'Servidor: Le dejo anotado el paso a paso; si algo falla, me escribe a este canal.',
].join('\n');

export const EXAMPLE_AI_EVALUATION: AiEvaluation = {
  criterios: [
    {
      id: 'empatia',
      puntaje: 92,
      evidencia: 'Entiendo su molestia, tres veces es mucho.',
      sugerencia: 'Nombra la emoción antes de dar la solución.',
    },
    {
      id: 'claridad',
      puntaje: 85,
      evidencia: 'El recibo se descarga en línea con el número de chip del predio.',
      sugerencia: 'Di dónde está el número de chip.',
    },
    {
      id: 'informacion_correcta',
      puntaje: 78,
      evidencia: 'El recibo se descarga en línea',
      sugerencia: 'Confirma el trámite en la ficha antes de responder.',
    },
    {
      id: 'cierre',
      puntaje: 88,
      evidencia: 'Le dejo anotado el paso a paso',
      sugerencia: 'Pregunta si quedó alguna duda.',
    },
  ],
  total: 86,
  confianza: 0.78,
  banderas: ['posible_info_incorrecta'],
  momentos: [
    {
      t: '0:48',
      tipo: 'mejorar',
      frase: 'El recibo se descarga en línea con el número de chip del predio.',
      nota: 'Verifica el canal oficial del trámite.',
    },
  ],
};
