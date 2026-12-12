import { VIGENCIA_CERTIFICADO_MESES } from '@servigov/contracts';

const longDate = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Vigencia anual del certificado y la insignia. Usa `venceEn`/`vigente` de la API; si aún no
 * vienen, la calcula: 12 meses desde la emisión.
 */
export function vigencia(c: { emitidoEn: string; venceEn?: string; vigente?: boolean }, now = Date.now()) {
  let venceEn = c.venceEn;
  if (!venceEn) {
    const d = new Date(c.emitidoEn);
    d.setMonth(d.getMonth() + VIGENCIA_CERTIFICADO_MESES);
    venceEn = d.toISOString();
  }
  const vigente = c.vigente ?? Date.parse(venceEn) > now;
  return { venceEn, vigente, texto: vigente ? `Vigente hasta ${longDate(venceEn)}` : 'Vencido' };
}
