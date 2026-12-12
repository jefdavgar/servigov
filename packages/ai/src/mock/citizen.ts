import type { Case, CitizenReply, CitizenSimulator, CitizenTurnInput } from '@servigov/contracts';
import { citizenName, getCaseContent, type ScriptLine } from '../content';
import { citizenIntro } from '../rules';

/*
 * Ciudadano simulado determinista: sigue el `guion` del caso en `content/casos` línea por
 * línea y cierra con `cierre`. Para casos que no están en `content/` usa un guion genérico.
 */

const GUION_GENERICO: { guion: ScriptLine[]; cierre: string } = {
  guion: [
    { texto: 'Buenos días. Necesito ayuda con un trámite y no sé por dónde empezar.', emocion: 2 },
    { texto: '¿Y qué tengo que hacer exactamente?', emocion: 2 },
    { texto: '¿Y cómo hago para saber cómo va?', emocion: 1 },
  ],
  cierre: 'Listo, muchas gracias.',
};

const scriptFor = (caso: Case) => getCaseContent(caso.id) ?? GUION_GENERICO;

const ciudadano = (texto: string, emocion: CitizenReply['emocion'], terminado: boolean): CitizenReply => ({
  mensaje: { role: 'ciudadano', isAi: true, texto },
  emocion,
  terminado,
});

export class MockCitizen implements CitizenSimulator {
  async open(caso: Case): Promise<CitizenReply> {
    const primera = scriptFor(caso).guion[0]!;
    return ciudadano(`${citizenIntro(citizenName(caso))} ${primera.texto}`, primera.emocion, false);
  }

  async reply({ caso, historial }: CitizenTurnInput): Promise<CitizenReply> {
    const { guion, cierre } = scriptFor(caso);
    const dichas = historial.filter((m) => m.role === 'ciudadano').length;
    const siguiente = guion[dichas];
    if (siguiente) {
      // Primer turno sin `open`: igual se presenta como IA.
      const texto = dichas === 0 ? `${citizenIntro(citizenName(caso))} ${siguiente.texto}` : siguiente.texto;
      return ciudadano(texto, siguiente.emocion, false);
    }
    return ciudadano(cierre, 1, true);
  }
}
