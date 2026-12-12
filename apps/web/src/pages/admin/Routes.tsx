import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { ApiError, type AdminRouteResponse, type Channel, type Unit } from '@servigov/contracts';
import { Badge, Button, Card, IconButton, Segmented, Switch, TextField, Toast } from '@servigov/ui';
import { api, apiMode } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { sampleLearnerRoute, unitCatalog } from '../../lib/entityRoute';
import { CHANNEL_LABEL, CRITERION_LABEL } from '../../lib/format';
import { errorText, isMissingEndpoint, useLoad } from '../../lib/useLoad';

/*
 * D14 · Diseñar una ruta (P1): `GET/PUT /admin/routes/:id`. El líder ordena las unidades,
 * marca cuáles son obligatorias y fija el umbral (nota validada mínima para dar por lograda
 * una unidad). El certificado sigue exigiendo todas las obligatorias validadas por una persona.
 */

const UMBRALES = [60, 70, 80, 90] as const;
const CHANNELS = (Object.keys(CHANNEL_LABEL) as Channel[]).map((value) => ({ value, label: CHANNEL_LABEL[value] }));

interface Loaded {
  route: AdminRouteResponse;
  catalogo: Unit[];
}

/** La analítica conoce las rutas de la entidad; si no, la ruta de un servidor. */
async function findRouteId(): Promise<string | null> {
  try {
    const first = (await api.adminDashboard?.())?.avancePorRuta[0];
    if (first) return first.routeId;
  } catch (e) {
    // Sin permiso: el rol no entra al panel. Si solo falta el tablero, se busca la ruta de otra forma.
    if (e instanceof ApiError && e.status === 403) throw e;
  }
  return (await sampleLearnerRoute())?.ruta.id ?? null;
}

async function loadRoute(): Promise<Loaded> {
  const id = await findRouteId();
  if (!id) throw new ApiError(404, 'sin_ruta', 'Tu entidad aún no tiene una ruta.');
  try {
    const route = await api.adminGetRoute(id);
    return { route, catalogo: await unitCatalog(route.catalogo) };
  } catch (e) {
    if (isMissingEndpoint(e)) throw new ApiError(501, 'rutas_no_disponible', 'El diseñador de rutas aún no está disponible en este servidor.');
    throw e;
  }
}

interface Row {
  unitId: string;
  obligatoria: boolean;
}

export function RoutesPage() {
  const { data, error, loading, reload } = useLoad(loadRoute, []);
  if (!data) {
    return (
      <div className="routes-page">
        <PageHeader title="Diseñar una ruta" subtitle="Elige el orden de las unidades, cuáles son obligatorias y la nota mínima." />
        <LoadState loading={loading} error={error} onRetry={reload} />
      </div>
    );
  }
  return <RouteEditor initial={data} />;
}

function RouteEditor({ initial }: { initial: Loaded }) {
  const [saved, setSaved] = useState(initial.route);
  const [nombre, setNombre] = useState(saved.ruta.nombre);
  const [canal, setCanal] = useState<Channel>(saved.ruta.canal);
  const [diag, setDiag] = useState(saved.ruta.diagnosticoActivo);
  const [umbral, setUmbral] = useState(saved.ruta.umbral);
  const [rows, setRows] = useState<Row[]>(() => sortRows(saved));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [focusUnit, setFocusUnit] = useState<string | null>(null);

  const unit = (id: string) => initial.catalogo.find((u) => u.id === id);
  const dirty =
    nombre.trim() !== saved.ruta.nombre ||
    canal !== saved.ruta.canal ||
    diag !== saved.ruta.diagnosticoActivo ||
    umbral !== saved.ruta.umbral ||
    JSON.stringify(rows) !== JSON.stringify(sortRows(saved));
  const obligatorias = rows.filter((r) => r.obligatoria).length;
  const umbralOptions = useMemo(
    () => [...new Set<number>([...UMBRALES, saved.ruta.umbral])].sort((a, b) => a - b).map((n) => ({ value: String(n), label: String(n) })),
    [saved.ruta.umbral],
  );

  // Tras mover una unidad, el foco sigue al mismo botón en su nueva posición.
  useEffect(() => {
    if (!focusUnit) return;
    document.querySelector<HTMLElement>(`[data-move="${focusUnit}"]:not([disabled])`)?.focus();
    setFocusUnit(null);
  }, [rows, focusUnit]);

  const move = (i: number, delta: -1 | 1, key: string) => {
    const j = i + delta;
    if (j < 0 || j >= rows.length) return;
    setRows((rs) => {
      const next = [...rs];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
    setFocusUnit(key);
  };

  const save = async () => {
    setErr(null);
    if (!nombre.trim()) return setErr('Escribe el nombre de la ruta.');
    if (obligatorias === 0) return setErr('Marca al menos una unidad como obligatoria.');
    setBusy(true);
    try {
      const res = await api.adminUpdateRoute(saved.ruta.id, {
        nombre: nombre.trim(),
        canal,
        diagnosticoActivo: diag,
        umbral,
        unidades: rows.map((r, orden) => ({ unitId: r.unitId, orden, obligatoria: r.obligatoria })),
      });
      setSaved(res);
      setRows(sortRows(res));
      setToast('Ruta guardada. Los servidores la ven en su próxima visita.');
      window.setTimeout(() => setToast(null), 6000);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="routes-page">
      <PageHeader
        title={`Ruta: ${saved.ruta.nombre}`}
        docTitle="Diseñar una ruta"
        badge={apiMode === 'mock' ? <Badge tone="lock">Datos de ejemplo</Badge> : null}
        subtitle="Elige el orden de las unidades, cuáles son obligatorias y la nota mínima para darlas por logradas."
        actions={
          <Button onClick={() => void save()} disabled={!dirty || busy}>
            {busy ? 'Guardando…' : 'Guardar ruta'}
          </Button>
        }
      />
      {err ? (
        <p className="sg-t-s notice routes-error" role="alert">
          {err}
        </p>
      ) : null}
      <div className="routes-grid">
        <div className="stack-section">
          <Card className="stack-card">
            <TextField label="Nombre de la ruta" value={nombre} onChange={(e) => setNombre(e.target.value)} />
            <div className="stack-tight">
              <span className="sg-t-s text-strong" id="ruta-canal">
                Para quién
              </span>
              <Segmented label="Canal de la ruta" variant="chips" options={CHANNELS} value={canal} onChange={setCanal} />
            </div>
          </Card>

          <Card as="section" className="stack-card" aria-labelledby="ruta-unidades">
            <h2 id="ruta-unidades" className="sg-t-m">
              Unidades de la ruta
            </h2>
            <ol className="route-units">
              {rows.map((r, i) => {
                const u = unit(r.unitId);
                const titulo = u?.titulo ?? 'Unidad';
                return (
                  <li key={r.unitId} className="route-unit-row">
                    <span className="route-unit-row__n sg-num" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span className="stack-tight grow">
                      <b>{titulo}</b>
                      <span className="sg-t-xs sg-muted">{u ? `Enseña ${CRITERION_LABEL[u.criterioPrincipal].toLowerCase()}` : r.unitId}</span>
                    </span>
                    <span className="route-unit-row__req">
                      <span className="sg-t-xs" aria-hidden="true">
                        {r.obligatoria ? 'Obligatoria' : 'Opcional'}
                      </span>
                      <Switch
                        label={`${titulo} es obligatoria`}
                        checked={r.obligatoria}
                        onChange={(v) => setRows((rs) => rs.map((x) => (x.unitId === r.unitId ? { ...x, obligatoria: v } : x)))}
                      />
                    </span>
                    <span className="route-unit-row__move">
                      <IconButton
                        label={`Subir ${titulo}`}
                        icon={<ArrowUp size={18} />}
                        disabled={i === 0}
                        data-move={`up-${r.unitId}`}
                        onClick={() => move(i, -1, `up-${r.unitId}`)}
                      />
                      <IconButton
                        label={`Bajar ${titulo}`}
                        icon={<ArrowDown size={18} />}
                        disabled={i === rows.length - 1}
                        data-move={`down-${r.unitId}`}
                        onClick={() => move(i, 1, `down-${r.unitId}`)}
                      />
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="sg-t-xs sg-muted">Las unidades obligatorias se hacen siempre; el diagnóstico solo puede saltar las opcionales.</p>
          </Card>
        </div>

        <aside className="stack-section" aria-label="Reglas de la ruta">
          <Card className="stack-card">
            <span className="row-center routes-diag">
              <span className="stack-tight grow">
                <b>Diagnóstico por voz al entrar</b>
                <span className="sg-t-xs sg-muted">3 casos cortos con ciudadanos simulados. Sugiere qué opcionales saltar; la mentora confirma.</span>
              </span>
              <Switch label="Diagnóstico por voz al entrar" checked={diag} onChange={setDiag} />
            </span>
          </Card>
          <Card className="stack-card">
            <b>Nota mínima para lograr una unidad</b>
            <Segmented label="Nota mínima" variant="chips" options={umbralOptions} value={String(umbral)} onChange={(v) => setUmbral(Number(v))} />
            <span className="sg-t-s sg-muted">Una unidad cuenta como lograda si la mentora valida una práctica con al menos {umbral} de 100.</span>
          </Card>
          <Card tone="sea" className="stack-card" role="status">
            <b>Así quedaría</b>
            <span className="sg-t-s">
              {obligatorias} {obligatorias === 1 ? 'obligatoria' : 'obligatorias'} · {rows.length - obligatorias}{' '}
              {rows.length - obligatorias === 1 ? 'opcional' : 'opcionales'}. El certificado exige las {obligatorias} obligatorias validadas por una persona con {umbral} o más.
            </span>
            {!diag ? <span className="sg-t-s">Sin diagnóstico, todos hacen las {rows.length} unidades.</span> : null}
          </Card>
        </aside>
      </div>
      <Toast open={toast !== null}>
        <span role="status">{toast}</span>
      </Toast>
    </div>
  );
}

const sortRows = (r: AdminRouteResponse): Row[] =>
  [...r.unidades].sort((a, b) => a.orden - b.orden).map((u) => ({ unitId: u.unitId, obligatoria: u.obligatoria }));
