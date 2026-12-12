import { useState } from 'react';
import { Link } from 'react-router';
import { Award, BriefcaseBusiness, Copy, FileDown, Medal, Share2, Mail, ShieldCheck } from 'lucide-react';
import { ApiError, BADGE_NOMBRE, type Certificate, type CertificateStatusResponse, type CertificateVerifyResponse, type MyRouteResponse } from '@servigov/contracts';
import { Badge, Button, buttonClass, Card, EmptyState, Switch } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { InsigniaCard } from '../../components/Programa';
import { vigenciaCertificado } from '../../lib/fecha';
import { errorText, isMissingEndpoint, useLoad } from '../../lib/useLoad';

/*
 * M22/D08 certificado y D09 hoja de vida. Abrir la pantalla solo CONSULTA el estado
 * (`GET /certificates/:routeId`); emitir es `POST` y lo pide la persona con «Solicitar
 * certificado». Si la API aún no tiene el GET, lo que falta sale de la ruta (mismas reglas).
 */

type Razon = CertificateStatusResponse['razon'];
type Loaded =
  | { kind: 'ok'; cert: Certificate; publico: CertificateVerifyResponse | null; route: MyRouteResponse }
  | { kind: 'estado'; puedeSolicitar: boolean; pendientes: string[]; razon: Razon; message: string | null; route: MyRouteResponse };

/** Lo que falta según la ruta: obligatorias sin práctica validada (regla 5) y al menos una lograda. */
export function statusFromRoute(route: MyRouteResponse): CertificateStatusResponse {
  const unidadesPendientes = route.unidades.filter((u) => u.obligatoria && u.estado !== 'hecha').map((u) => u.unidad.id);
  const logradas = route.unidades.some((u) => u.estado === 'hecha');
  const razon: Razon = !logradas ? 'sin_unidades_logradas' : unidadesPendientes.length > 0 ? 'faltan_unidades_validadas' : null;
  return { certificado: null, puedeSolicitar: razon === null, unidadesPendientes, razon };
}

async function certificateStatus(route: MyRouteResponse): Promise<CertificateStatusResponse> {
  if (api.certificateStatus) {
    try {
      return await api.certificateStatus(route.ruta.id);
    } catch (e) {
      // Sin el GET en la API se usa la ruta; cualquier otro error se muestra.
      if (!isMissingEndpoint(e)) throw e;
    }
  }
  return statusFromRoute(route);
}

const withPublic = async (cert: Certificate, route: MyRouteResponse): Promise<Loaded> => {
  // La vista pública trae entidad y nombre tal como los verá un tercero.
  const publico = cert.codigo && api.verifyCertificate ? await api.verifyCertificate(cert.codigo).catch(() => null) : null;
  return { kind: 'ok', cert, publico, route };
};

async function loadCertificate(): Promise<Loaded> {
  const route = await api.myRoute();
  const st = await certificateStatus(route);
  if (st.certificado) return withPublic(st.certificado, route);
  return { kind: 'estado', puedeSolicitar: st.puedeSolicitar, pendientes: st.unidadesPendientes, razon: st.razon, message: null, route };
}

const longDate = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
export const verifyUrl = (code: string) => `${typeof location === 'undefined' ? '' : location.origin}/verificar/${code}`;

const RAZON: Record<string, string> = {
  faltan_unidades_validadas: 'Faltan unidades con una práctica validada por tu mentora.',
  sin_unidades_logradas: 'Aún no tienes prácticas validadas por tu mentora.',
};

/** Carga el estado y, si la persona lo pide, emite (POST). Compartido por M22/D08 y D09. */
function useCertificate() {
  const load = useLoad(loadCertificate, []);
  const [issued, setIssued] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string | null>(null);
  const request = async (route: MyRouteResponse) => {
    setBusy(true);
    setFail(null);
    try {
      const { certificado } = await api.issueCertificate(route.ruta.id);
      setIssued(await withPublic(certificado, route));
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.code === 'certificado_no_disponible') {
        const d = (e.details ?? {}) as { unidadesPendientes?: string[]; razon?: Razon };
        setIssued({ kind: 'estado', puedeSolicitar: false, pendientes: d.unidadesPendientes ?? [], razon: d.razon ?? null, message: e.message, route });
      } else setFail(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return { ...load, data: issued ?? load.data, request, busy, fail };
}

export function CertificatePage() {
  const { data, error, loading, reload, request, busy, fail } = useCertificate();
  if (!data) return <LoadState loading={loading} error={error} onRetry={reload} level={1} />;
  return data.kind === 'ok' ? <CertificateView data={data} /> : <CertificateStatus data={data} onRequest={() => void request(data.route)} busy={busy} fail={fail} />;
}

function CertificateStatus({
  data,
  onRequest,
  busy,
  fail,
}: {
  data: Extract<Loaded, { kind: 'estado' }>;
  onRequest: () => void;
  busy: boolean;
  fail: string | null;
}) {
  const byId = new Map(data.route.unidades.map((u) => [u.unidad.id, u]));
  const pend = data.pendientes.map((id) => byId.get(id)).filter((u) => u !== undefined);
  const subtitle = 'Se emite cuando tu mentora valida una práctica de cada unidad obligatoria.';
  if (data.puedeSolicitar) {
    return (
      <div className="cert-page">
        <PageHeader title="Certificados" subtitle={subtitle} />
        <Card className="stack-card" role="status">
          <span className="row-center">
            <span className="tile-icon tile-icon--g" aria-hidden="true">
              <Award size={22} />
            </span>
            <b>Tu ruta está lista para certificar</b>
          </span>
          <p className="sg-muted">Tu mentora validó todas las unidades obligatorias de «{data.route.ruta.nombre}». Pide tu certificado cuando quieras.</p>
          <p className="sg-t-s sg-muted">La IA no emite certificados: cada práctica la validó una persona.</p>
        </Card>
        {fail ? (
          <p className="sg-t-s notice" role="alert">
            {fail}
          </p>
        ) : null}
        <Button onClick={onRequest} disabled={busy}>
          {busy ? 'Solicitando…' : 'Solicitar certificado'}
        </Button>
        <Link to="/app" className="link-strong">
          Seguir mi ruta
        </Link>
      </div>
    );
  }
  const none = data.razon === 'sin_unidades_logradas';
  return (
    <div className="cert-page">
      <PageHeader title="Certificados" subtitle={subtitle} />
      <EmptyState
        role="status"
        className="cert-missing"
        icon={<Award size={28} />}
        title={none ? 'Aún no tienes certificados' : 'Aún no puedes recibir el certificado'}
        action={
          <Link to="/app" className={buttonClass()}>
            Seguir mi ruta
          </Link>
        }
      >
        {data.razon ? (RAZON[data.razon] ?? data.message) : data.message}
      </EmptyState>
      {pend.length > 0 ? (
        <Card as="section" className="stack-card" aria-labelledby="cert-falta">
          <h2 id="cert-falta" className="sg-eyebrow">
            Te falta
          </h2>
          <ul className="cert-list">
            {pend.map((u) => (
              <li key={u.unidad.id}>
                <b>{u.unidad.titulo}</b>
                <Badge tone={u.estado === 'bloqueada' ? 'lock' : 'now'}>{u.estado === 'bloqueada' ? 'Bloqueada' : u.lecciones.every((l) => l.estado === 'hecha') ? 'Por validar' : 'En curso'}</Badge>
              </li>
            ))}
          </ul>
          <p className="sg-t-s sg-muted">La IA no emite certificados: cada práctica la valida una persona.</p>
        </Card>
      ) : null}
    </div>
  );
}

function CertificateView({ data }: { data: Extract<Loaded, { kind: 'ok' }> }) {
  const { cert, publico, route } = data;
  const vigencia = vigenciaCertificado(cert);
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
      <PageHeader title="Certificados" subtitle="Se ganan con hitos de tu ruta y se pueden verificar." />
      <div className="cert-grid">
        <section className="cert-stage" aria-labelledby="cert-congrats">
          {/* Solo existe con el certificado emitido: lo validó una persona, no la IA. */}
          <div className="cert-stage__head">
            <span className="cert-stage__eyebrow">{publico ? `¡Felicitaciones, ${publico.nombre.split(' ')[0]}!` : '¡Felicitaciones!'}</span>
            <h2 id="cert-congrats" className="sg-t-l">
              Ganaste tu certificado
            </h2>
          </div>
          <section className="cert-card" aria-labelledby="cert-title">
            <div className="cert-card__head">
              <span className="cert-card__seal" aria-hidden="true">
                <Medal size={28} />
              </span>
              <Badge tone={vigencia.vigente ? 'ok' : 'lock'}>{vigencia.vigente ? 'Vigente' : 'Vencido'}</Badge>
            </div>
            <span className="sg-t-xs cert-card__eyebrow">Certificado de competencia</span>
            <h3 id="cert-title" className="sg-t-l">
              {route.ruta.nombre}
            </h3>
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
              <div>
                <dt>{vigencia.vigente ? 'Vigente hasta' : 'Venció el'}</dt>
                <dd>{longDate(vigencia.venceEn)}</dd>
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
        </section>
        <aside className="cert-side" aria-label="Úsalo donde cuenta">
          {/* Insignia digital (equivale al PIN): sale con este certificado y vence con él. */}
          <InsigniaCard
            insignia={{ nombre: BADGE_NOMBRE, certificateId: cert.id, codigo: cert.codigo ?? cert.id, emitidaEn: cert.emitidoEn, ...vigencia }}
            compact
          />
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
          <Link to="/app" className={buttonClass({ variant: 'secondary', block: true })}>
            Seguir mi ruta
          </Link>
        </aside>
      </div>
    </div>
  );
}

// ---------- D09 · Agregar a mi hoja de vida ----------
const DESTINOS = [
  { id: 'sigep', icon: <BriefcaseBusiness size={22} />, nombre: 'Hoja de vida del servidor público', desc: 'Se agrega como formación en tu hoja de vida pública (SIGEP), si tu entidad lo habilita.' },
  { id: 'linkedin', icon: <Share2 size={22} />, nombre: 'LinkedIn', desc: 'Se publica en «Licencias y certificaciones» con el enlace de verificación.' },
  { id: 'correo', icon: <Mail size={22} />, nombre: 'Correo a talento humano', desc: 'Le enviamos el certificado al área de talento humano de tu entidad.' },
  { id: 'pdf', icon: <FileDown size={22} />, nombre: 'Descargar PDF', desc: 'Lo guardas en tu equipo para imprimirlo o adjuntarlo.' },
] as const;

export function ResumePage() {
  const { data, error, loading, reload, request, busy, fail } = useCertificate();
  const [on, setOn] = useState<Record<string, boolean>>({ sigep: true, linkedin: false, correo: true, pdf: false });
  const [done, setDone] = useState<string | null>(null);
  if (!data) return <LoadState loading={loading} error={error} onRetry={reload} level={1} />;
  if (data.kind === 'estado') return <CertificateStatus data={data} onRequest={() => void request(data.route)} busy={busy} fail={fail} />;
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
                  <span className="row-center cert-dest__name">
                    <b id={`dest-${d.id}`}>{d.nombre}</b>
                    {d.id === 'sigep' ? <Badge tone="ask">Según la entidad</Badge> : null}
                  </span>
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
          <Button variant="ok" block onClick={apply} disabled={n === 0}>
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
