import { useState } from 'react';
import { Link } from 'react-router';
import { Award, BriefcaseBusiness, Copy, FileDown, Lock, Share2, Mail, ShieldCheck } from 'lucide-react';
import { ApiError, type Certificate, type CertificateVerifyResponse, type MyRouteResponse } from '@servigov/contracts';
import { Badge, Button, buttonClass, Card, Switch } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { useLoad } from '../../lib/useLoad';

/*
 * M22/D08 certificado y D09 hoja de vida. El certificado solo existe si la API lo emite
 * (`POST /certificates/:routeId`); si falta algo, la API responde 409 y se muestra qué falta.
 */

type Loaded =
  | { kind: 'ok'; cert: Certificate; publico: CertificateVerifyResponse | null; route: MyRouteResponse }
  | { kind: 'falta'; message: string; pendientes: string[]; razon: string | null; route: MyRouteResponse };

async function loadCertificate(): Promise<Loaded> {
  const route = await api.myRoute();
  try {
    const { certificado } = await api.issueCertificate(route.ruta.id);
    // La vista pública trae entidad y nombre tal como los verá un tercero.
    const publico = certificado.codigo && api.verifyCertificate ? await api.verifyCertificate(certificado.codigo).catch(() => null) : null;
    return { kind: 'ok', cert: certificado, publico, route };
  } catch (e) {
    if (e instanceof ApiError && e.status === 409 && e.code === 'certificado_no_disponible') {
      const d = (e.details ?? {}) as { unidadesPendientes?: string[]; razon?: string };
      return { kind: 'falta', message: e.message, pendientes: d.unidadesPendientes ?? [], razon: d.razon ?? null, route };
    }
    throw e;
  }
}

const longDate = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
export const verifyUrl = (code: string) => `${typeof location === 'undefined' ? '' : location.origin}/verificar/${code}`;

const RAZON: Record<string, string> = {
  faltan_unidades_validadas: 'Faltan unidades con una práctica validada por tu mentora.',
  sin_unidades_logradas: 'Aún no tienes prácticas validadas por tu mentora.',
};

export function CertificatePage() {
  const { data, error, loading, reload } = useLoad(loadCertificate, []);
  if (!data) return <LoadState loading={loading} error={error} onRetry={reload} />;
  return data.kind === 'ok' ? <CertificateView data={data} /> : <CertificateMissing data={data} />;
}

function CertificateMissing({ data }: { data: Extract<Loaded, { kind: 'falta' }> }) {
  const byId = new Map(data.route.unidades.map((u) => [u.unidad.id, u]));
  const pend = data.pendientes.map((id) => byId.get(id)).filter((u) => u !== undefined);
  return (
    <div className="cert-page">
      <PageHeader title="Certificados" subtitle="Se emite cuando tu mentora valida una práctica de cada unidad obligatoria." />
      <Card className="stack-card cert-missing" role="status">
        <span className="row-center">
          <span className="tile-icon tile-icon--a" aria-hidden="true">
            <Lock size={22} />
          </span>
          <b>Aún no puedes recibir el certificado</b>
        </span>
        <p className="sg-muted">{data.razon ? RAZON[data.razon] ?? data.message : data.message}</p>
        {pend.length > 0 ? (
          <>
            <h2 className="sg-eyebrow">Te falta</h2>
            <ul className="cert-list">
              {pend.map((u) => (
                <li key={u.unidad.id}>
                  <b>{u.unidad.titulo}</b>
                  <Badge tone={u.estado === 'bloqueada' ? 'lock' : 'now'}>{u.estado === 'bloqueada' ? 'Bloqueada' : 'Por validar'}</Badge>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <p className="sg-t-s sg-muted">La IA no emite certificados: cada práctica la valida una persona.</p>
      </Card>
      <Link to="/app" className={buttonClass({ block: false })}>
        Seguir mi ruta
      </Link>
    </div>
  );
}

function CertificateView({ data }: { data: Extract<Loaded, { kind: 'ok' }> }) {
  const { cert, publico, route } = data;
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async () => {
    if (!cert.codigo) return;
    try {
      await navigator.clipboard.writeText(verifyUrl(cert.codigo));
      setCopied('Enlace de verificación copiado.');
    } catch {
      setCopied(`Copia este enlace: ${verifyUrl(cert.codigo)}`);
    }
  };
  return (
    <div className="cert-page">
      <PageHeader title="Certificados" subtitle={publico ? `¡Felicitaciones, ${publico.nombre.split(' ')[0]}! Ganaste tu certificado.` : 'Ganaste tu certificado.'} />
      <div className="cert-grid">
        <section className="cert-card" aria-labelledby="cert-title">
          <div className="cert-card__head">
            <span className="cert-card__seal" aria-hidden="true">
              <Award size={28} />
            </span>
            <Badge tone="ok">Verificable</Badge>
          </div>
          <span className="sg-t-xs cert-card__eyebrow">Certificado de competencia</span>
          <h2 id="cert-title" className="sg-t-l">
            {route.ruta.nombre}
          </h2>
          <dl className="cert-card__facts">
            {publico ? (
              <div>
                <dt>Otorgado a</dt>
                <dd>{publico.nombre}</dd>
              </div>
            ) : null}
            <div>
              <dt>Emite</dt>
              <dd>{publico?.entidad ?? 'Tu entidad'}</dd>
            </div>
            <div>
              <dt>Fecha</dt>
              <dd>{longDate(cert.emitidoEn)}</dd>
            </div>
            {cert.codigo ? (
              <div>
                <dt>Código de verificación</dt>
                <dd className="sg-num">{cert.codigo}</dd>
              </div>
            ) : null}
          </dl>
          {cert.unidades?.length ? (
            <ul className="cert-units" aria-label="Unidades validadas">
              {cert.unidades.map((u) => (
                <li key={u.unitId}>
                  <ShieldCheck size={16} aria-hidden="true" />
                  <span>
                    <b>{u.titulo}</b> · validó {u.validadoPor.nombre}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
        <aside className="cert-side" aria-label="Úsalo donde cuenta">
          <Card className="stack-card">
            <b>Úsalo donde cuenta</b>
            <Link to="/app/certificado/hoja-de-vida" className={buttonClass({ variant: 'ok', block: true })}>
              Agregar a mi hoja de vida
            </Link>
            <Button variant="secondary" block onClick={() => window.print()}>
              <FileDown size={18} aria-hidden="true" /> Descargar PDF
            </Button>
            <Button variant="secondary" block onClick={() => void copy()} disabled={!cert.codigo}>
              <Copy size={18} aria-hidden="true" /> Copiar enlace
            </Button>
            {copied ? (
              <p className="sg-t-s" role="status">
                {copied}
              </p>
            ) : null}
          </Card>
          <Link to="/app" className="link-strong">
            Seguir mi ruta
          </Link>
        </aside>
      </div>
    </div>
  );
}

// ---------- D09 · Agregar a mi hoja de vida ----------
const DESTINOS = [
  { id: 'sigep', icon: <BriefcaseBusiness size={22} />, nombre: 'Hoja de vida del servidor público', desc: 'Se agrega como formación en tu hoja de vida pública (SIGEP).' },
  { id: 'linkedin', icon: <Share2 size={22} />, nombre: 'LinkedIn', desc: 'Se publica en «Licencias y certificaciones» con el enlace de verificación.' },
  { id: 'correo', icon: <Mail size={22} />, nombre: 'Correo a talento humano', desc: 'Le enviamos el certificado al área de talento humano de tu entidad.' },
  { id: 'pdf', icon: <FileDown size={22} />, nombre: 'Descargar PDF', desc: 'Lo guardas en tu equipo para imprimirlo o adjuntarlo.' },
] as const;

export function ResumePage() {
  const { data, error, loading, reload } = useLoad(loadCertificate, []);
  const [on, setOn] = useState<Record<string, boolean>>({ sigep: true, linkedin: false, correo: true, pdf: false });
  const [done, setDone] = useState<string | null>(null);
  if (!data) return <LoadState loading={loading} error={error} onRetry={reload} />;
  if (data.kind === 'falta') return <CertificateMissing data={data} />;
  const n = Object.values(on).filter(Boolean).length;
  const apply = () => {
    if (on.pdf) window.print();
    // P1: las integraciones (SIGEP, LinkedIn, correo) aún no están conectadas: no se envía nada.
    const pend = DESTINOS.filter((d) => on[d.id] && d.id !== 'pdf').map((d) => d.nombre);
    setDone(pend.length > 0 ? `No se envió nada: ${pend.join(', ')} se conecta en la siguiente versión. Mientras tanto usa el enlace de verificación.` : 'Listo.');
  };
  return (
    <div className="cert-page">
      <PageHeader title="Agregar a mi hoja de vida" subtitle="Elige dónde quieres que aparezca tu certificado." />
      <div className="cert-grid">
        <div className="stack-section">
          <Card className="row-card">
            <span className="tile-icon tile-icon--g" aria-hidden="true">
              <Award size={22} />
            </span>
            <div className="stack-tight grow">
              <b>{data.route.ruta.nombre}</b>
              <span className="sg-t-s sg-muted">
                {data.publico?.entidad ?? 'Tu entidad'} · {longDate(data.cert.emitidoEn)}
              </span>
            </div>
          </Card>
          <ul className="cert-dest">
            {DESTINOS.map((d) => (
              <li key={d.id}>
                <span className="tile-icon tile-icon--b" aria-hidden="true">
                  {d.icon}
                </span>
                <span className="stack-tight grow">
                  <b id={`dest-${d.id}`}>{d.nombre}</b>
                  <span className="sg-t-s sg-muted">{d.desc}</span>
                </span>
                <Switch label={d.nombre} checked={Boolean(on[d.id])} onChange={(v) => setOn((o) => ({ ...o, [d.id]: v }))} />
              </li>
            ))}
          </ul>
          <p className="sg-t-s sg-muted">Nada se envía hasta que tocas el botón. Tú decides dónde aparece.</p>
        </div>
        <aside className="cert-side" aria-label="Así se verá">
          <Card className="stack-card">
            <b>Así se verá</b>
            <p className="sg-t-s">
              <b>{data.route.ruta.nombre}</b>
              <br />
              {data.publico?.entidad ?? 'Tu entidad'} · {new Date(data.cert.emitidoEn).getFullYear()}
              <br />
              {data.cert.codigo ? <span className="sg-muted">Verificable en {verifyUrl(data.cert.codigo)}</span> : null}
            </p>
          </Card>
          <Button block onClick={apply} disabled={n === 0}>
            {n === 0 ? 'Elige al menos un lugar' : `Agregar en ${n} ${n === 1 ? 'lugar' : 'lugares'}`}
          </Button>
          {done ? (
            <p className="sg-t-s notice" role="status">
              {done}
            </p>
          ) : null}
          <Link to="/app/certificado" className="link-strong">
            Ahora no
          </Link>
        </aside>
      </div>
    </div>
  );
}
