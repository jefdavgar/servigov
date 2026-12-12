import type { AiEvaluation, AiFlag, ChatMessage, CriterionId, Moment } from '@servigov/contracts';

/*
 * Evaluador simulado: reglas simples y deterministas para que la demo tenga una
 * propuesta coherente con lo que escribió la persona. Cada evidencia es una frase
 * literal de la transcripción (como exige el contrato). No reemplaza al evaluador real.
 */

const EMPATIA = /\b(entiendo|lamento|comprendo|siento|tiene raz[oó]n|qu[eé] pena|molest|perd[ií]|le entiendo)/i;
const CLARIDAD = /\b(primero|luego|despu[eé]s|paso|traiga|lleve|necesita|documento)/i;
const PROMESA = /(\d+\s*(d[ií]as|horas)|h[aá]biles|hoy mismo|ma[nñ]ana a las|le garantizo)/i;
const CONFIRMA = /\b(confirm|verific|reviso|revisar|consult)/i;
const CIERRE = /(algo m[aá]s|qued[oó] claro|queda claro|alguna duda|le qued[oó]|claro qu[eé])/i;

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/** Parte un mensaje en frases sin perder el texto literal. */
const sentences = (m: ChatMessage) =>
  (m.texto.match(/[^.!?¿¡]*[.!?]+|[^.!?]+$/g) ?? [m.texto]).map((s) => s.trim()).filter((s) => s.length > 3);

export function evaluateTranscript(transcript: ChatMessage[]): AiEvaluation {
  const own = transcript.filter((m) => m.role === 'servidor');
  const all = own.flatMap((m) => sentences(m).map((s) => ({ s, t: m.t ?? '0:00' })));
  const first = all[0] ?? { s: own[0]?.texto.trim() ?? '', t: '0:00' };
  const find = (re: RegExp) => all.find((x) => re.test(x.s));

  const emp = find(EMPATIA);
  const cla = find(CLARIDAD);
  const pro = find(PROMESA);
  const con = find(CONFIRMA);
  const cie = find(CIERRE);
  const avgLen = own.reduce((a, m) => a + m.texto.length, 0) / Math.max(1, own.length);

  const scores: Record<CriterionId, number> = {
    empatia: clamp(64 + (emp ? 26 : 0) + Math.min(own.length, 3) * 2),
    claridad: clamp(68 + (cla ? 14 : 0) + (avgLen > 30 && avgLen < 240 ? 8 : 0)),
    informacion_correcta: clamp(pro ? 72 : 84 + (con ? 6 : 0)),
    cierre: clamp(62 + (cie ? 24 : 0) + (own.length >= 3 ? 6 : 0)),
  };

  const banderas: AiFlag[] = [];
  if (pro) banderas.push('posible_info_incorrecta');
  if (own.length < 2) banderas.push('transcripcion_incompleta');
  let confianza = 0.84 - (pro ? 0.08 : 0) - (own.length < 2 ? 0.3 : 0) - (own.length < 3 ? 0.06 : 0);
  confianza = Math.round(confianza * 100) / 100;
  if (confianza < 0.6) banderas.push('baja_confianza');

  const pick = (x: { s: string } | undefined) => (x ?? first).s;
  const momentos: Moment[] = [];
  if (emp) momentos.push({ t: emp.t, tipo: 'bien', frase: emp.s, nota: 'Nombraste lo que la persona siente. Aquí bajó la tensión.' });
  if (pro) momentos.push({ t: pro.t, tipo: 'mejorar', frase: pro.s, nota: 'Ese plazo no lo confirmaste en la ficha del trámite. Prueba: «Lo confirmo y le digo».' });
  else if (!cie) {
    const last = all[all.length - 1] ?? first;
    momentos.push({ t: last.t, tipo: 'mejorar', frase: last.s, nota: 'Faltó confirmar que quedó claro. Prueba: «¿Le queda claro qué traer?».' });
  }

  return {
    criterios: [
      { id: 'empatia', puntaje: scores.empatia, evidencia: pick(emp), sugerencia: emp ? 'Sigue nombrando lo que la persona perdió.' : 'Nombra la emoción antes de dar la solución.' },
      { id: 'claridad', puntaje: scores.claridad, evidencia: pick(cla), sugerencia: 'Di los pasos en el orden en que los va a hacer.' },
      { id: 'informacion_correcta', puntaje: scores.informacion_correcta, evidencia: pick(pro ?? con), sugerencia: 'Si no lo sabes, dilo y confirma en la ficha del trámite.' },
      { id: 'cierre', puntaje: scores.cierre, evidencia: pick(cie ?? all[all.length - 1]), sugerencia: 'Pregunta si quedó alguna duda antes de despedirte.' },
    ],
    total: clamp((scores.empatia + scores.claridad + scores.informacion_correcta + scores.cierre) / 4),
    confianza,
    banderas,
    momentos,
  };
}
