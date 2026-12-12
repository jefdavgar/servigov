/*
 * Reportes «me pasó esto»: antes de guardar el texto y antes de mandarlo a la IA se tapan
 * correos, teléfonos, cédulas y placas con reglas en código (deterministas y probadas).
 * Los nombres propios los tapa después el triage de la IA, con reglas de respaldo en
 * `@servigov/ai` (`taparNombres`) cuando la IA falla. Ante la duda se tapa: un número de
 * radicado largo también queda como [cédula].
 */

export const MARCAS = { correo: '[correo]', telefono: '[teléfono]', cedula: '[cédula]', placa: '[placa]' } as const;

const CORREO = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** «celular 300…», «tel: 765 43 21»: tras la palabra, cualquier número de 7 a 18 caracteres. */
const TELEFONO_CONTEXTO = /(?<!\p{L})((?:tel[eé]fono|tel|celular|cel|whatsapp|wpp|m[oó]vil|fijo)\.?(?:\s*(?:es|:|n[uú]mero))?\s*)(\+?\d[\d\s.-]{5,16}\d)(?!\d)/giu;
/** Celulares (3xx) y fijos nuevos (60x) de 10 dígitos, con o sin +57 y separadores. */
const TELEFONO = /(?<![\w+])(?:\+?57[\s.-]?)?(?:3\d{2}|60\d)[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/g;

/** 1.023.456.789 · 80 123 456 · 52345678 */
const CEDULA = /(?<![\w.,$])(?:\d{1,3}(?:\.\d{3}){2,3}|\d{1,3}(?: \d{3}){2,3}|\d{6,12})(?![\w]|[.,]\d)/g;
const ES_PLATA_ANTES = /\$\s*$/;
const ES_PLATA_DESPUES = /^\s*(?:pesos|cop|mil|millones)\b/i;

/** «placa bcd-456», «la moto XYZ 12D»: con contexto vale en minúsculas y con espacio. */
const PLACA_CONTEXTO = /(?<!\p{L})((?:placas?|moto|carro|veh[ií]culo|taxi|camioneta)(?:\s+(?:de\s+placa|era|es|n[uú]mero))?\s*:?\s+)([a-z]{3}[\s-]?\d{2}[a-z\d])(?![\p{L}\d])/giu;
/** Sin contexto: tres mayúsculas y tres caracteres (ABC123, ABC 123, XYZ12D), o compacta en minúsculas (abc123). */
const PLACA = /(?<![\p{L}\d])(?:[A-Z]{3}[\s-]?\d{2}[A-Z\d]|[a-z]{3}-?\d{3})(?![\p{L}\d])/gu;

/** Tapa correos, teléfonos, cédulas y placas. Idempotente. */
export function redactarDatos(texto: string): string {
  return texto
    .normalize('NFC')
    .replace(CORREO, MARCAS.correo)
    .replace(TELEFONO_CONTEXTO, (_m, ctx: string) => `${ctx}${MARCAS.telefono}`)
    .replace(TELEFONO, MARCAS.telefono)
    .replace(CEDULA, (m: string, offset: number, all: string) =>
      ES_PLATA_ANTES.test(all.slice(Math.max(0, offset - 3), offset)) || ES_PLATA_DESPUES.test(all.slice(offset + m.length)) ? m : MARCAS.cedula,
    )
    .replace(PLACA_CONTEXTO, (_m, ctx: string) => `${ctx}${MARCAS.placa}`)
    .replace(PLACA, MARCAS.placa);
}
