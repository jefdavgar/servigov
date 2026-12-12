import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { useSearchParams } from 'react-router';
import { ExternalLink, FileSearch, Quote } from 'lucide-react';
import type { AdminCaseDraft, AdminTramitesResponse, Channel, Unit } from '@servigov/contracts';
import { AiTag, Badge, Button, Card, Dialog, Segmented, SelectField, TextField, Toast } from '@servigov/ui';
import { api, apiMode } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { unitCatalog } from '../../lib/entityRoute';
import { CHANNEL_LABEL } from '../../lib/format';
import { errorText, useLoad } from '../../lib/useLoad';
import { useSession } from '../../session';

/*
 * D13 · Lecciones y casos: casos de práctica que salen de fichas de trámites (SUIT vía Croma o
 * fichas guardadas). El generador propone un borrador con la fuente citada y solo una persona
 * con rol contenido lo aprueba; un borrador nunca llega a la práctica.
 */

type Filter = 'todos' | 'borrador' | 'aprobado';
const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'todos', label: 'Todos' },
  { value: 'borrador', label: 'Borradores' },
  { value: 'aprobado', label: 'Aprobados' },
];

const WARNING: Record<string, string> = {
  ficha_de_ejemplo: 'Ficha de ejemplo: cambia por la ficha real antes de usarlo con servidores.',
  ficha_sin_requisitos: 'La ficha no trae requisitos.',
  ficha_sin_canales: 'La ficha no trae canales de atención.',
  desde_reporte: 'Sale de un reporte «me pasó esto»: revisa que no queden datos de personas.',
};

/** Guía de trámites y servicios de Bogotá: la fuente de los trámites (Croma solo complementa). */
const BOGOTA_GUIA = 'https://bogota.gov.co/servicios/guia-de-tramites-y-servicios';

interface Loaded {
  casos: AdminCaseDraft[];
  unidades: Unit[];
}

async function loadCases(): Promise<Loaded> {
  if (!api.adminCases) throw new Error('Casos no disponibles');
  const { casos, unidades } = await api.adminCases();
  // La API ya manda las unidades; solo sin ellas (servidor viejo) se buscan por otro camino.
  return { casos, unidades: unidades ?? (await unitCatalog()) };
}

const StateBadge = ({ c }: { c: AdminCaseDraft }) =>
  c.estado === 'aprobado' ? <Badge tone="ok">Aprobado</Badge> : <Badge tone="now">Borrador</Badge>;

export function CasesPage() {
  const { user } = useSession();
  const { data, error, loading, reload } = useLoad(loadCases, []);
  const [filter, setFilter] = useState<Filter>('todos');
  // `?caso=<id>`: llega desde «Convertir en caso» de la bandeja de reportes.
  const [params] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(() => params.get('caso'));
  const [creating, setCreating] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [extra, setExtra] = useState<AdminCaseDraft[]>([]);
  const [approving, setApproving] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);
  // Al elegir un caso, el foco va a su título (en teléfono el detalle queda debajo de la lista).
  const detailTitle = useRef<HTMLHeadingElement>(null);
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (focusTick > 0) detailTitle.current?.focus();
  }, [focusTick]);
  const pick = (id: string) => {
    setSelected(id);
    setApproveError(null);
    setFocusTick((n) => n + 1);
  };

  // Lo creado o aprobado en esta visita reemplaza lo cargado (sin volver a pedir la lista).
  const all = data ? [...extra, ...data.casos.filter((c) => !extra.some((x) => x.caso.id === c.caso.id))] : [];
  const shown = all.filter((c) => filter === 'todos' || c.estado === filter);
  const current = all.find((c) => c.caso.id === selected) ?? shown[0] ?? null;
  const unitName = (id: string) => data?.unidades.find((u) => u.id === id)?.titulo ?? 'Unidad sin nombre';
  const canApprove = user?.rol === 'contenido';

  const notify = (text: string) => {
    setToast(text);
    window.setTimeout(() => setToast(null), 6000);
  };
  const upsert = (c: AdminCaseDraft) => setExtra((xs) => [c, ...xs.filter((x) => x.caso.id !== c.caso.id)]);

  const approve = async (c: AdminCaseDraft) => {
    if (!api.adminApproveCase) return;
    setApproving(true);
    setApproveError(null);
    try {
      const { caso } = await api.adminApproveCase(c.caso.id);
      upsert(caso);
      notify('Caso aprobado. Ya aparece en la práctica de la unidad.');
    } catch (e) {
      setApproveError(errorText(e));
    } finally {
      setApproving(false);
    }
  };

  return (
    <div className="cases-page">
      <PageHeader
        title="Lecciones y casos"
        badge={apiMode === 'mock' ? <Badge tone="lock">Datos de ejemplo</Badge> : null}
        subtitle="Casos de práctica a partir de trámites reales. La IA propone el borrador y una persona de contenido lo aprueba."
        actions={<Button onClick={() => setCreating(true)}>Crear desde trámite</Button>}
      />
      <LoadState loading={loading} error={error} onRetry={reload} />
      {data ? (
        <div className="cases-grid">
          <section className="cases-list" aria-labelledby="casos-lista">
            <h2 id="casos-lista" className="sg-sr-only">
              Casos
            </h2>
            <Segmented label="Filtrar por estado" variant="chips" options={FILTERS} value={filter} onChange={setFilter} />
            {shown.length === 0 ? (
              <Card>
                <p className="sg-muted">{all.length === 0 ? 'Aún no hay casos creados desde trámites. Crea el primero.' : 'No hay casos con ese estado.'}</p>
              </Card>
            ) : (
              <ul className="queue-list">
                {shown.map((c) => (
                  <li key={c.caso.id}>
                    <button
                      type="button"
                      className={`qrow${current?.caso.id === c.caso.id ? ' qrow--on' : ''}`}
                      aria-pressed={current?.caso.id === c.caso.id}
                      onClick={() => pick(c.caso.id)}
                    >
                      <span className="qrow__body">
                        <span className="qrow__top">
                          <b>{c.caso.titulo}</b>
                        </span>
                        <span className="sg-t-xs sg-muted">
                          {unitName(c.caso.unitId)} · {c.fuente.entidad}
                        </span>
                        <span className="chip-wrap">
                          <StateBadge c={c} />
                          {c.fuente.ejemplo ? <Badge tone="lock">Ejemplo</Badge> : null}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {current ? (
            <CaseDetail
              c={current}
              titleRef={detailTitle}
              unit={unitName(current.caso.unitId)}
              // Cuatro ojos: un caso que sale de un reporte lo aprueba alguien distinto a quien lo creó.
              canApprove={canApprove && !(current.advertencias.includes('desde_reporte') && current.creadoPor?.id === user?.id)}
              approving={approving}
              approveError={approveError}
              onApprove={() => void approve(current)}
            />
          ) : null}
        </div>
      ) : null}
      <CreateDialog
        open={creating}
        unidades={data?.unidades ?? []}
        onClose={() => setCreating(false)}
        onCreated={(c) => {
          upsert(c);
          setFilter('todos');
          setCreating(false);
          pick(c.caso.id);
          notify('Borrador creado. Falta que una persona de contenido lo apruebe.');
        }}
      />
      <Toast open={toast !== null}>
        <span role="status">{toast}</span>
      </Toast>
    </div>
  );
}

function CaseDetail({
  c,
  titleRef,
  unit,
  canApprove,
  approving,
  approveError,
  onApprove,
}: {
  c: AdminCaseDraft;
  titleRef: RefObject<HTMLHeadingElement | null>;
  unit: string;
  canApprove: boolean;
  approving: boolean;
  approveError: string | null;
  onApprove: () => void;
}) {
  const asOf = c.fuente.asOf ? `datos al ${c.fuente.asOf}` : 'ficha de ejemplo sin fecha';
  // Primero bogota.gov.co (la ficha del caso o la guía de trámites); Croma/SUIT queda como apoyo.
  const tramite = c.caso.tramite?.fuente === 'bogota.gov.co' ? c.caso.tramite : null;
  const oficial = tramite ? { url: tramite.url, label: `Ver en bogota.gov.co: ${tramite.nombre}` } : { url: BOGOTA_GUIA, label: 'Buscarlo en bogota.gov.co' };
  return (
    <section className="review-detail" aria-labelledby="caso-titulo">
      <Card className="stack-card">
        <div className="detail-head">
          <div className="grow">
            <h2 id="caso-titulo" className="sg-t-m" ref={titleRef} tabIndex={-1}>
              {c.caso.titulo}
            </h2>
            <span className="sg-t-s sg-muted">
              {unit} · Canal {CHANNEL_LABEL[c.canal].toLowerCase()}
            </span>
          </div>
          <span className="chip-wrap">
            <StateBadge c={c} />
            {c.fuente.ejemplo ? <Badge tone="lock">Ejemplo</Badge> : null}
          </span>
        </div>
        <dl className="case-facts">
          <div>
            <dt>Ciudadano simulado</dt>
            <dd>
              {c.caso.personaSimulada} <AiTag />
            </dd>
          </div>
          <div>
            <dt>Situación</dt>
            <dd>{c.caso.situacion}</dd>
          </div>
          <div>
            <dt>Objetivo del servidor</dt>
            <dd>{c.caso.objetivo}</dd>
          </div>
        </dl>
      </Card>

      <Card className="stack-card">
        <h3 className="sg-t-s text-strong">Lo que el servidor debe decir</h3>
        <ul className="plain-list">
          {c.datosCorrectos.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      </Card>

      <Card tone="sea" className="stack-card case-source" aria-label="Fuente citada">
        <span className="row-center">
          <Quote size={18} aria-hidden="true" />
          <b>Ficha del trámite</b>
        </span>
        <a href={oficial.url} target="_blank" rel="noreferrer" className="link-strong">
          {oficial.label} <ExternalLink size={16} aria-hidden="true" />
          <span className="sg-sr-only"> (se abre en otra pestaña)</span>
        </a>
        {c.advertencias.includes('desde_reporte') ? (
          <p className="sg-t-s">Origen: reporte «me pasó esto» de {c.fuente.entidad}.</p>
        ) : (
          <p className="sg-t-s">
            Apoyo: ficha SUIT «{c.fuente.tramite}» de {c.fuente.entidad}, {asOf}.{' '}
            <a href={c.fuente.enlace} target="_blank" rel="noreferrer">
              Ver apoyo<span className="sg-sr-only"> (se abre en otra pestaña)</span>
            </a>
          </p>
        )}
        {c.advertencias.length > 0 ? (
          <ul className="plain-list">
            {c.advertencias.map((w) => (
              <li key={w} className="sg-t-s">
                {WARNING[w] ?? w}
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      <Card className="stack-card">
        <span className="sg-t-s sg-muted">
          Propuesto por {c.propuestoPor === 'ia' ? 'la IA' : 'el generador'}
          {c.creadoPor ? ` a pedido de ${c.creadoPor.nombre}` : ''}.
          {c.aprobadoPor ? ` Aprobado por ${c.aprobadoPor.nombre}.` : ' Aún no lo aprueba una persona: no aparece en la práctica.'}
        </span>
        {c.estado === 'borrador' && canApprove ? (
          <>
            <Button variant="ok" onClick={onApprove} disabled={approving}>
              {approving ? 'Aprobando…' : 'Aprobar'}
            </Button>
            <span className="sg-t-xs sg-muted">Al aprobar confirmas que revisaste los datos contra la ficha oficial.</span>
          </>
        ) : null}
        {c.estado === 'borrador' && !canApprove ? <span className="sg-t-s">Lo aprueba una persona con rol de contenido.</span> : null}
        {approveError ? (
          <p className="sg-t-s notice" role="alert">
            {approveError}
          </p>
        ) : null}
      </Card>
    </section>
  );
}

function CreateDialog({
  open,
  unidades,
  onClose,
  onCreated,
}: {
  open: boolean;
  unidades: Unit[];
  onClose: () => void;
  onCreated: (c: AdminCaseDraft) => void;
}) {
  const [texto, setTexto] = useState('');
  const [found, setFound] = useState<AdminTramitesResponse | null>(null);
  const [searching, setSearching] = useState(false);
  const [tramite, setTramite] = useState<string | null>(null);
  const [unitId, setUnitId] = useState('');
  const [canal, setCanal] = useState<Channel>('presencial');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const search = async (q: string) => {
    if (!api.adminTramites) return;
    setSearching(true);
    setErr(null);
    try {
      setFound(await api.adminTramites({ texto: q }));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setTramite(null);
    setErr(null);
    void search('');
  }, [open]);

  useEffect(() => {
    if (!unitId && unidades[0]) setUnitId(unidades[0].id);
  }, [unidades, unitId]);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!tramite || !unitId || !api.adminCaseFromTramite) return;
    setBusy(true);
    setErr(null);
    try {
      const { caso } = await api.adminCaseFromTramite({ tramiteId: tramite, unitId, canal });
      onCreated(caso);
    } catch (e2) {
      setErr(errorText(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Crear un caso desde un trámite"
      className="case-dialog"
      footer={
        <Button onClick={() => void submit()} disabled={!tramite || !unitId || busy}>
          {busy ? 'Creando…' : 'Crear borrador'}
        </Button>
      }
    >
      <form
        className="case-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void search(texto);
        }}
      >
        <TextField label="Buscar trámite" type="search" placeholder="Predial, licencia, multas…" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <Button type="submit" variant="secondary" disabled={searching}>
          <FileSearch size={18} aria-hidden="true" /> Buscar
        </Button>
      </form>
      {found ? (
        <fieldset className="plan-set">
          <legend className="sg-t-s text-strong">Elige la ficha</legend>
          {found.resultados.length === 0 ? <p className="sg-muted">No encontramos trámites con esas palabras.</p> : null}
          <ul className="tramite-list">
            {found.resultados.map((t) => (
              <li key={t.id}>
                <label className={`tramite${tramite === t.id ? ' tramite--on' : ''}`}>
                  <input type="radio" name="tramite" value={t.id} checked={tramite === t.id} onChange={() => setTramite(t.id)} />
                  <span className="stack-tight grow">
                    <b>{t.nombre}</b>
                    <span className="sg-t-xs sg-muted">{t.entidad}</span>
                  </span>
                  {t.ejemplo ? <Badge tone="lock">Ejemplo</Badge> : null}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      ) : null}
      <div className="invite-grid">
        <SelectField
          label="Unidad de la ruta"
          options={unidades.length > 0 ? unidades.map((u) => ({ value: u.id, label: u.titulo })) : [{ value: '', label: 'Sin unidades disponibles' }]}
          value={unitId}
          onChange={(e) => setUnitId(e.target.value)}
        />
        <SelectField
          label="Canal"
          options={(Object.keys(CHANNEL_LABEL) as Channel[]).map((value) => ({ value, label: CHANNEL_LABEL[value] }))}
          value={canal}
          onChange={(e) => setCanal(e.target.value as Channel)}
        />
      </div>
      <p className="sg-t-xs sg-muted">El borrador toma los datos solo de la ficha y cita la fuente. Nadie lo practica hasta que contenido lo aprueba.</p>
      {err ? (
        <p className="sg-t-s notice" role="alert">
          {err}
        </p>
      ) : null}
    </Dialog>
  );
}
