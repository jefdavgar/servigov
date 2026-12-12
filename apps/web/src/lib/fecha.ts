import { VIGENCIA_CERTIFICADO_MESES } from '@servigov/contracts';

/** «12 dic 2027». */
export const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });

/** «lun 15 dic · 7:00». */
export const fechaHora = (iso: string) => {
  const d = new Date(iso);
  const dia = d.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' });
  const hora = d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
  return `${dia} · ${hora}`;
};

/** Vencimiento del certificado: el que manda la API o 12 meses desde la emisión. */
export function vigenciaCertificado(c: { emitidoEn: string; venceEn?: string; vigente?: boolean }, now = Date.now()) {
  let venceEn = c.venceEn;
  if (!venceEn) {
    const d = new Date(c.emitidoEn);
    d.setMonth(d.getMonth() + VIGENCIA_CERTIFICADO_MESES);
    venceEn = d.toISOString();
  }
  return { venceEn, vigente: c.vigente ?? Date.parse(venceEn) > now };
}
