import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Copy, FileUp } from 'lucide-react';
import { ApiError, WorkEmail, type AccessState, type AdminUserRow, type Channel, type Role } from '@servigov/contracts';
import { Avatar, Badge, Button, Card, Dialog, ProgressBar, Segmented, SelectField, TextField, Toast, type BadgeTone } from '@servigov/ui';
import { api, apiMode } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { ENTITY_NAME } from '../../layouts/ZoneLayout';
import { ACCESS_LABEL, CHANNEL_LABEL, relativeDay, shortName } from '../../lib/format';
import { errorText, useLoad } from '../../lib/useLoad';

type Filter = 'todos' | AccessState;
const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'todos', label: 'Todos' },
  { value: 'activo', label: 'Activos' },
  { value: 'por_activar', label: 'Por activar' },
  { value: 'vencido', label: 'Vencidos' },
];
const ACCESS_TONE: Record<AccessState, BadgeTone> = { activo: 'ok', por_activar: 'now', vencido: 'ask' };

/** Estado de acceso: el contrato lo trae opcional; si falta se deduce de la última actividad. */
export const accessOf = (u: AdminUserRow): AccessState => u.estadoAcceso ?? (u.ultimaActividad ? 'activo' : 'por_activar');

type Tab = 'uno' | 'masiva' | 'enlace';
const TABS: Array<{ value: Tab; label: string }> = [
  { value: 'uno', label: 'Uno por uno' },
  { value: 'masiva', label: 'Carga masiva' },
  { value: 'enlace', label: 'Enlace' },
];

const ROLES: Array<{ value: Role; label: string }> = [
  { value: 'servidor', label: 'Servidor' },
  { value: 'mentora', label: 'Mentora' },
  { value: 'admin', label: 'Líder (ve el tablero)' },
];

const CHANNEL_OPTIONS = (Object.keys(CHANNEL_LABEL) as Channel[]).map((value) => ({ value, label: CHANNEL_LABEL[value] }));

/** D12 · Servidores y accesos: alta uno a uno; CSV y enlace quedan sin servicio por ahora. */
export function UsersPage() {
  const { data, error, loading, reload } = useLoad(() => api.adminListUsers(), []);
  const [filter, setFilter] = useState<Filter>('todos');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; link?: string } | null>(null);

  const rows = useMemo(() => (data?.usuarios ?? []).filter((u) => u.rol !== 'admin'), [data]);
  const counts = useMemo(() => {
    const c = { total: rows.length, activo: 0, por_activar: 0, vencido: 0 };
    for (const u of rows) c[accessOf(u)] += 1;
    return c;
  }, [rows]);
  const shown = rows
    .filter((u) => filter === 'todos' || accessOf(u) === filter)
    .filter((u) => !q.trim() || `${u.nombre} ${u.email}`.toLowerCase().includes(q.trim().toLowerCase()));
  const mentoras = rows.filter((u) => u.rol === 'mentora');

  const notify = (text: string, link?: string) => {
    setToast({ text, link });
    window.setTimeout(() => setToast(null), 6000);
  };

  const resend = async (u: AdminUserRow) => {
    try {
      if (api.adminResendInvitation) await api.adminResendInvitation(u.id);
      else await api.adminCreateUser({ email: u.email, nombre: u.nombre, rol: u.rol, canal: u.canal, mentorId: u.mentorId });
      notify(`Reenviamos la invitación a ${u.nombre}.`);
      reload();
    } catch (err) {
      notify(errorText(err));
    }
  };

  return (
    <div className="users-page">
      <PageHeader
        title="Servidores y accesos"
        badge={apiMode === 'mock' ? <Badge tone="lock">Datos de ejemplo</Badge> : null}
        subtitle="Invita a tu equipo, reenvía invitaciones y mira quién ya está practicando."
        actions={<Button onClick={() => setOpen(true)}>Invitar servidores</Button>}
      />
      <LoadState loading={loading} error={error} onRetry={reload} />
      {data ? (
        <div className="users-body">
          <div className="kpis">
            <Card className="kpi">
              <p className="sg-t-xs sg-muted">Invitados</p>
              <b className="kpi__n sg-num">{counts.total}</b>
            </Card>
            <Card className="kpi">
              <p className="sg-t-xs sg-muted">Activos</p>
              <b className="kpi__n kpi__n--t sg-num">{counts.activo}</b>
              <ProgressBar value={(100 * counts.activo) / Math.max(1, counts.total)} label="Porcentaje de activos" hideLabel />
            </Card>
            <Card className="kpi">
              <p className="sg-t-xs sg-muted">Por activar</p>
              <b className="kpi__n kpi__n--a sg-num">{counts.por_activar}</b>
            </Card>
            <Card className="kpi">
              <p className="sg-t-xs sg-muted">Invitación vencida</p>
              <b className="kpi__n kpi__n--r sg-num">{counts.vencido}</b>
            </Card>
          </div>
          <Card className="table-card">
            <div className="table-card__bar">
              <TextField label="Buscar" className="table-search" placeholder="Buscar por nombre o correo" value={q} onChange={(e) => setQ(e.target.value)} type="search" />
              <Segmented label="Filtrar por estado" variant="chips" options={FILTERS} value={filter} onChange={setFilter} />
            </div>
            <table className="rtable">
              <caption className="sg-sr-only">Servidores de la entidad ({shown.length})</caption>
              <thead>
                <tr>
                  <th scope="col">Servidor</th>
                  <th scope="col">Canal</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Último ingreso</th>
                  <th scope="col">
                    <span className="sg-sr-only">Acción</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((u) => {
                  const st = accessOf(u);
                  return (
                    <tr key={u.id}>
                      <th scope="row" data-label="Servidor">
                        <span className="row-center">
                          <Avatar name={u.nombre} size={34} decorative />
                          <span className="stack-tight">
                            <b>{shortName(u.nombre)}</b>
                            <span className="sg-t-s sg-muted rtable__mail">{u.email}</span>
                          </span>
                        </span>
                      </th>
                      <td data-label="Canal">{CHANNEL_LABEL[u.canal]}</td>
                      <td data-label="Estado">
                        <Badge tone={ACCESS_TONE[st]}>{ACCESS_LABEL[st]}</Badge>
                      </td>
                      <td data-label="Último ingreso" className="sg-muted">
                        {st === 'vencido' ? 'Venció' : relativeDay(u.ultimaActividad)}
                      </td>
                      <td className="rtable__action">
                        {st === 'activo' ? (
                          <Link to="/admin" className="link-strong" aria-label={`Ver avance de ${u.nombre}`}>
                            Ver avance
                          </Link>
                        ) : (
                          <button type="button" className="link-strong link-btn" onClick={() => void resend(u)} aria-label={`Reenviar invitación a ${u.nombre}`}>
                            Reenviar
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {shown.length === 0 ? <p className="sg-muted table-empty">No hay servidores con ese filtro.</p> : null}
          </Card>
        </div>
      ) : null}
      <InviteDialog
        open={open}
        mentoras={mentoras}
        onClose={() => setOpen(false)}
        onDone={(u) => {
          setOpen(false);
          notify(
            'Invitación lista. Les llega un correo con su enlace para activar la cuenta.',
            apiMode === 'mock' ? `/activar?email=${encodeURIComponent(u.email)}&entidad=${encodeURIComponent(ENTITY_NAME)}` : undefined,
          );
          reload();
        }}
      />
      <Toast open={toast !== null}>
        {toast?.text}
        {toast?.link ? <Link to={toast.link}>Ver la invitación (demo)</Link> : null}
      </Toast>
    </div>
  );
}

function InviteDialog({
  open,
  mentoras,
  onClose,
  onDone,
}: {
  open: boolean;
  mentoras: AdminUserRow[];
  onClose: () => void;
  onDone: (u: { email: string }) => void;
}) {
  const [tab, setTab] = useState<Tab>('uno');
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [canal, setCanal] = useState<Channel>('presencial');
  const [rol, setRol] = useState<Role>('servidor');
  const [mentorId, setMentorId] = useState('');
  const [errors, setErrors] = useState<{ nombre?: string; email?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setNombre('');
    setEmail('');
    setCanal('presencial');
    setRol('servidor');
    setMentorId('');
    setErrors({});
    setTab('uno');
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (tab !== 'uno' || busy) return;
    const next: typeof errors = {};
    if (nombre.trim().length < 2) next.nombre = 'Escribe el nombre del servidor.';
    if (!WorkEmail.safeParse(email.trim()).success) next.email = 'Escribe un correo válido de la entidad.';
    setErrors(next);
    if (next.nombre || next.email) return;
    setBusy(true);
    try {
      const res = await api.adminCreateUser({ nombre: nombre.trim(), email: email.trim(), canal, rol, mentorId: mentorId || null });
      reset();
      onDone(res.usuario);
    } catch (err) {
      setErrors({ form: err instanceof ApiError && err.code === 'correo_existente' ? err.message : errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Invitar servidores"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={() => void submit()} disabled={tab !== 'uno' || busy}>
            {busy ? 'Enviando…' : 'Enviar invitación'}
          </Button>
        </>
      }
    >
      <Segmented label="Forma de invitar" options={TABS} value={tab} onChange={setTab} />
      {tab === 'uno' ? (
        <form className="invite-form" onSubmit={submit} noValidate>
          <div className="invite-grid">
            <TextField label="Nombre" placeholder="Nombre del servidor" value={nombre} onChange={(e) => setNombre(e.target.value)} error={errors.nombre} autoComplete="off" />
            <TextField
              label="Correo de la entidad"
              type="email"
              placeholder="nombre@entidad.gov.co"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors.email}
              autoComplete="off"
            />
            <SelectField label="Canal" options={CHANNEL_OPTIONS} value={canal} onChange={(e) => setCanal(e.target.value as Channel)} />
            <SelectField
              label="Mentora"
              options={[{ value: '', label: 'Sin asignar' }, ...mentoras.map((m) => ({ value: m.id, label: m.nombre }))]}
              value={mentorId}
              onChange={(e) => setMentorId(e.target.value)}
            />
          </div>
          <div className="sg-field">
            <span className="sg-field__label" aria-hidden="true">
              Rol
            </span>
            <Segmented label="Rol" variant="chips" options={ROLES} value={rol} onChange={setRol} />
          </div>
          {errors.form ? (
            <p className="form-error" role="alert">
              {errors.form}
            </p>
          ) : null}
          <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
        </form>
      ) : null}
      {tab === 'masiva' ? (
        <div className="stack-section">
          <div className="dropzone">
            <FileUp size={28} aria-hidden="true" />
            <b>Arrastra un archivo CSV o Excel</b>
            <p className="sg-t-s sg-muted">Columnas: nombre, correo, área, canal. Hasta 500 personas por archivo.</p>
          </div>
          <p className="sg-t-s sg-muted">Revisamos los correos antes de enviar y te mostramos los que tengan errores.</p>
          <p className="sg-t-s notice" role="note">
            La carga masiva aún no está conectada. Por ahora invita uno por uno.
          </p>
        </div>
      ) : null}
      {tab === 'enlace' ? (
        <div className="stack-section">
          <p className="sg-muted">Comparte este enlace por el canal interno de tu entidad. Solo entran correos de tu dominio.</p>
          <div className="row-center">
            <TextField label="Enlace de invitación" value="servigov.app/i/entidad" readOnly className="grow field-readonly" />
            <Button variant="secondary" size="sm" disabled className="copy-btn">
              <Copy size={18} aria-hidden="true" /> Copiar
            </Button>
          </div>
          <p className="sg-t-s sg-muted">El enlace vence en 15 días. Puedes desactivarlo cuando quieras.</p>
          <p className="sg-t-s notice" role="note">
            El enlace del dominio aún no está conectado. Por ahora invita uno por uno.
          </p>
        </div>
      ) : null}
    </Dialog>
  );
}
