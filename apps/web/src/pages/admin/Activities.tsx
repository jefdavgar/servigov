import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { CalendarDays, ClipboardList, Sparkles } from 'lucide-react';
import {
  SKILL_LABEL,
  SKILLS,
  type Activity,
  type ActivityFields,
  type ActivityState,
  type Skill,
} from '@servigov/contracts';
import { Badge, Button, Card, EmptyState, Segmented, SelectField, TextArea, TextField, Toast } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { errorText, useLoad } from '../../lib/useLoad';
import { useSession } from '../../session';

/*
 * Actividades propias por entidad. El enlace escribe una idea, la IA arma el borrador
 * («Propuesta de IA»), el enlace lo edita y lo envía; lo aprueba o lo rechaza con motivo una
 * persona de contenido o del programa distinta al autor (quien la propuso no ve «Aprobar»).
 */

const EJEMPLO = 'lunes al parque con gestores';

const STATE_LABEL: Record<ActivityState, string> = { borrador: 'Borrador', en_revision: 'En revisión', aprobada: 'Aprobada', rechazada: 'Rechazada' };
const STATE_TONE = { borrador: 'lock', en_revision: 'now', aprobada: 'ok', rechazada: 'ask' } as const;
const StateBadge = ({ estado }: { estado: ActivityState }) => <Badge tone={STATE_TONE[estado]}>{STATE_LABEL[estado]}</Badge>;
const AiBadge = () => (
  <Badge tone="ai" className="row-center">
    <Sparkles size={14} aria-hidden="true" /> Propuesta de IA
  </Badge>
);

const dateText = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'Sin fecha';
/** ISO → valor de `datetime-local` en la hora del equipo (y de vuelta). */
const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);
const lines = (v: string) =>
  v
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);

export function ActivitiesPage() {
  const { user } = useSession();
  const reviewer = user?.rol === 'contenido' || user?.rol === 'admin';
  const [tab, setTab] = useState<'revisar' | 'proponer'>('revisar');
  if (!reviewer) {
    return (
      <div className="activities-page">
        <PageHeader title="Actividades de tu entidad" subtitle="Escribe la idea, la IA arma la actividad y tú la ajustas." />
        <EntityActivities />
      </div>
    );
  }
  return (
    <div className="activities-page">
      <PageHeader
        title="Actividades"
        subtitle="Propuestas de las entidades. Aprueba o rechaza con motivo."
        actions={
          <Segmented
            label="Vista"
            options={[
              { value: 'revisar', label: 'Por revisar' },
              { value: 'proponer', label: 'Proponer' },
            ]}
            value={tab}
            onChange={setTab}
          />
        }
      />
      {tab === 'revisar' ? <ActivityReview me={user?.id ?? null} /> : <EntityActivities />}
    </div>
  );
}

// ---------- enlace: idea → propuesta de IA → editar → enviar ----------
function EntityActivities() {
  const { data, error, loading, reload } = useLoad(async () => {
    if (!api.entityActivities) throw new Error('Actividades no disponibles');
    return (await api.entityActivities()).actividades;
  }, []);
  const [changed, setChanged] = useState<Activity[]>([]);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const all = [...changed, ...(data ?? []).filter((a) => !changed.some((c) => c.id === a.id))];
  const upsert = (a: Activity) => setChanged((xs) => [a, ...xs.filter((x) => x.id !== a.id)]);
  const notify = (t: string) => {
    setToast(t);
    window.setTimeout(() => setToast(null), 6000);
  };

  return (
    <div className="stack-section">
      {editing ? (
        <ActivityEditor
          key={editing.id}
          a={editing}
          onSaved={(a, sent) => {
            upsert(a);
            if (sent) {
              setEditing(null);
              notify('Enviada a revisión. Te avisamos cuando la revisen.');
            } else {
              setEditing(a);
              notify('Borrador guardado.');
            }
          }}
          onClose={() => setEditing(null)}
        />
      ) : (
        <IdeaForm
          onProposed={(a) => {
            upsert(a);
            setEditing(a);
          }}
        />
      )}
      <Card as="section" className="stack-card" aria-labelledby="act-mias">
        <h2 id="act-mias" className="sg-t-m">
          Tus actividades
        </h2>
        <LoadState loading={loading} error={error} onRetry={reload} />
        {data && all.length === 0 ? <p className="sg-muted">Aún no hay actividades. Escribe la primera idea.</p> : null}
        {all.length > 0 ? (
          <ul className="queue-list">
            {all.map((a) => (
              <li key={a.id} className="qrow qrow--static">
                <span className="qrow__body">
                  <span className="qrow__top">
                    <b>{a.titulo}</b>
                    <StateBadge estado={a.estado} />
                  </span>
                  <span className="sg-t-xs sg-muted">
                    {SKILL_LABEL[a.habilidad]} · {a.duracionMin} min · {dateText(a.fecha)}
                    {a.estado === 'aprobada' ? ` · ${a.asistentes} asistentes` : ''}
                  </span>
                  {a.estado === 'rechazada' && a.motivoRechazo ? (
                    <span className="reject-note sg-t-s">
                      <b>Motivo{a.revisadaPor ? ` de ${a.revisadaPor.nombre}` : ''}</b>
                      {a.motivoRechazo}
                    </span>
                  ) : null}
                  {a.estado === 'borrador' || a.estado === 'rechazada' ? (
                    <span>
                      <Button variant="secondary" size="sm" onClick={() => setEditing(a)} aria-label={`${a.estado === 'rechazada' ? 'Corregir' : 'Editar'}: ${a.titulo}`}>
                        {a.estado === 'rechazada' ? 'Corregir' : 'Editar'}
                      </Button>
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
      <Toast open={toast !== null}>
        <span>{toast}</span>
      </Toast>
    </div>
  );
}

function IdeaForm({ onProposed }: { onProposed: (a: Activity) => void }) {
  const [idea, setIdea] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (idea.trim().length < 5) {
      setErr('Escribe la idea en pocas palabras.');
      ref.current?.focus();
      return;
    }
    if (!api.proposeActivity) return;
    setBusy(true);
    setErr(null);
    try {
      onProposed((await api.proposeActivity({ idea: idea.trim() })).actividad);
    } catch (e2) {
      setErr(errorText(e2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card as="section" className="stack-card" aria-labelledby="act-nueva">
      <h2 id="act-nueva" className="sg-t-m row-center">
        <CalendarDays size={20} aria-hidden="true" /> Nueva actividad
      </h2>
      <form className="idea-form" onSubmit={(e) => void submit(e)} noValidate>
        <TextArea
          ref={ref}
          label="Tu idea"
          rows={2}
          placeholder={`Ej.: ${EJEMPLO}`}
          value={idea}
          maxLength={500}
          error={err ?? undefined}
          onChange={(e) => {
            setIdea(e.target.value);
            setErr(null);
          }}
        />
        <div className="idea-chips">
          <span className="sg-t-xs sg-muted">Ejemplo:</span>
          <button type="button" className="sg-chip" onClick={() => setIdea(EJEMPLO)}>
            {EJEMPLO}
          </button>
        </div>
        <span>
          <Button type="submit" disabled={busy}>
            <Sparkles size={18} aria-hidden="true" /> {busy ? 'Armando…' : 'Armar con IA'}
          </Button>
        </span>
      </form>
    </Card>
  );
}

interface Draft {
  titulo: string;
  objetivo: string;
  habilidad: Skill;
  duracionMin: string;
  fecha: string;
  lugar: string;
  pasos: string;
  materiales: string;
  comoSeMide: string;
}
const toDraft = (a: Activity): Draft => ({
  titulo: a.titulo,
  objetivo: a.objetivo,
  habilidad: a.habilidad,
  duracionMin: String(a.duracionMin),
  fecha: toLocalInput(a.fecha),
  lugar: a.lugar ?? '',
  pasos: a.pasos.join('\n'),
  materiales: a.materiales.join('\n'),
  comoSeMide: a.comoSeMide,
});

function ActivityEditor({ a, onSaved, onClose }: { a: Activity; onSaved: (a: Activity, sent: boolean) => void; onClose: () => void }) {
  const [d, setD] = useState<Draft>(() => toDraft(a));
  const [errors, setErrors] = useState<Partial<Record<keyof Draft, string>>>({});
  const [busy, setBusy] = useState<null | 'guardar' | 'enviar'>(null);
  const [err, setErr] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => titleRef.current?.focus(), []);
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => {
    setD((x) => ({ ...x, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  const validate = (): ActivityFields | null => {
    const dur = Number(d.duracionMin);
    const next: Partial<Record<keyof Draft, string>> = {};
    if (!d.titulo.trim()) next.titulo = 'Escribe un título.';
    if (!d.objetivo.trim()) next.objetivo = 'Escribe el objetivo.';
    if (!Number.isInteger(dur) || dur < 10 || dur > 240) next.duracionMin = 'Entre 10 y 240 minutos.';
    if (lines(d.pasos).length === 0) next.pasos = 'Escribe al menos un paso.';
    if (lines(d.pasos).length > 10) next.pasos = 'Máximo 10 pasos.';
    if (lines(d.materiales).length > 10) next.materiales = 'Máximo 10 materiales.';
    if (!d.comoSeMide.trim()) next.comoSeMide = 'Di cómo se mide.';
    setErrors(next);
    if (Object.keys(next).length > 0) {
      document.getElementById(`act-${Object.keys(next)[0]}`)?.focus();
      return null;
    }
    return {
      titulo: d.titulo.trim(),
      objetivo: d.objetivo.trim(),
      habilidad: d.habilidad,
      duracionMin: dur,
      fecha: fromLocalInput(d.fecha),
      lugar: d.lugar.trim() || null,
      pasos: lines(d.pasos),
      materiales: lines(d.materiales),
      comoSeMide: d.comoSeMide.trim(),
    };
  };

  const save = async (send: boolean) => {
    const fields = validate();
    if (!fields || !api.updateActivity || !api.submitActivity) return;
    setBusy(send ? 'enviar' : 'guardar');
    setErr(null);
    try {
      let { actividad } = await api.updateActivity(a.id, fields);
      if (send) actividad = (await api.submitActivity(a.id)).actividad;
      onSaved(actividad, send);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card as="section" className="stack-card" aria-labelledby="act-editor">
      <div className="detail-head">
        <h2 id="act-editor" className="sg-t-m grow" ref={titleRef} tabIndex={-1}>
          {a.estado === 'rechazada' ? 'Corrige y envía de nuevo' : 'Revisa la propuesta'}
        </h2>
        <span className="chip-wrap">
          {a.propuestaIa ? <AiBadge /> : null}
          <StateBadge estado={a.estado} />
        </span>
      </div>
      {a.estado === 'rechazada' && a.motivoRechazo ? (
        <p className="reject-note sg-t-s">
          <b>Motivo del rechazo</b>
          {a.motivoRechazo}
        </p>
      ) : null}
      <p className="sg-t-s sg-muted">Idea: «{a.idea}». Cambia lo que quieras.</p>
      <form
        className="activity-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save(true);
        }}
      >
        <TextField id="act-titulo" label="Título" value={d.titulo} maxLength={120} error={errors.titulo} onChange={set('titulo')} />
        <TextArea id="act-objetivo" label="Objetivo" rows={2} value={d.objetivo} maxLength={400} error={errors.objetivo} onChange={set('objetivo')} />
        <div className="activity-form__grid">
          <SelectField
            id="act-habilidad"
            label="Habilidad"
            options={SKILLS.map((s) => ({ value: s, label: SKILL_LABEL[s] }))}
            value={d.habilidad}
            onChange={(e) => setD((x) => ({ ...x, habilidad: e.target.value as Skill }))}
          />
          <TextField id="act-duracionMin" label="Duración (min)" type="number" inputMode="numeric" min={10} max={240} value={d.duracionMin} error={errors.duracionMin} onChange={set('duracionMin')} />
          <TextField id="act-fecha" label="Fecha y hora" type="datetime-local" value={d.fecha} onChange={set('fecha')} />
          <TextField id="act-lugar" label="Lugar" value={d.lugar} maxLength={200} onChange={set('lugar')} />
        </div>
        <TextArea id="act-pasos" label="Pasos" hint="Uno por línea." rows={4} value={d.pasos} error={errors.pasos} onChange={set('pasos')} />
        <TextArea id="act-materiales" label="Materiales" hint="Uno por línea." rows={2} value={d.materiales} error={errors.materiales} onChange={set('materiales')} />
        <TextArea id="act-comoSeMide" label="Cómo se mide" rows={2} value={d.comoSeMide} maxLength={300} error={errors.comoSeMide} onChange={set('comoSeMide')} />
        <div className="action-row">
          <Button type="submit" disabled={busy !== null}>
            {busy === 'enviar' ? 'Enviando…' : 'Enviar a revisión'}
          </Button>
          <Button type="button" variant="secondary" onClick={() => void save(false)} disabled={busy !== null}>
            {busy === 'guardar' ? 'Guardando…' : 'Guardar borrador'}
          </Button>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy !== null}>
            Cerrar
          </Button>
        </div>
        {err ? (
          <p className="sg-t-s notice" role="alert">
            {err}
          </p>
        ) : null}
      </form>
    </Card>
  );
}

// ---------- contenido y programa: bandeja de revisión ----------
function ActivityReview({ me }: { me: string | null }) {
  const { data, error, loading, reload } = useLoad(async () => {
    if (!api.pendingActivities) throw new Error('Revisión no disponible');
    return (await api.pendingActivities()).actividades;
  }, []);
  const [done, setDone] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const detailTitle = useRef<HTMLHeadingElement>(null);
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (focusTick > 0) detailTitle.current?.focus();
  }, [focusTick]);
  const pending = (data ?? []).filter((a) => !done.includes(a.id));
  const current = pending.find((a) => a.id === selected) ?? pending[0] ?? null;

  return (
    <>
      <LoadState loading={loading} error={error} onRetry={reload} />
      {data ? (
        <div className="inbox-grid">
          <section className="inbox-list" aria-labelledby="act-pend">
            <h2 id="act-pend" className="sg-t-m">
              Por revisar · {pending.length}
            </h2>
            {pending.length === 0 ? (
              <EmptyState role="status" level={3} icon={<ClipboardList size={24} />} title="Nada por revisar">
                Las entidades no tienen actividades esperando.
              </EmptyState>
            ) : (
              <ul className="queue-list">
                {pending.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      className={`qrow${current?.id === a.id ? ' qrow--on' : ''}`}
                      aria-pressed={current?.id === a.id}
                      onClick={() => {
                        setSelected(a.id);
                        setFocusTick((n) => n + 1);
                      }}
                    >
                      <span className="qrow__body">
                        <span className="qrow__top">
                          <b>{a.titulo}</b>
                        </span>
                        <span className="sg-t-xs sg-muted">
                          {a.autor.nombre} · {SKILL_LABEL[a.habilidad]} · {a.duracionMin} min
                        </span>
                        {a.autor.id === me ? (
                          <span className="chip-wrap">
                            <Badge tone="lock">Tuya</Badge>
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {current ? (
            <ReviewDetail
              key={current.id}
              a={current}
              mine={current.autor.id === me}
              titleRef={detailTitle}
              onDone={(a) => {
                setDone((xs) => [...xs, a.id]);
                setToast(a.estado === 'aprobada' ? 'Actividad aprobada. La entidad ya la ve.' : 'Rechazada. La entidad ve el motivo.');
                window.setTimeout(() => setToast(null), 6000);
              }}
            />
          ) : null}
        </div>
      ) : null}
      <Toast open={toast !== null}>
        <span>{toast}</span>
      </Toast>
    </>
  );
}

function ReviewDetail({
  a,
  mine,
  titleRef,
  onDone,
}: {
  a: Activity;
  mine: boolean;
  titleRef: RefObject<HTMLHeadingElement | null>;
  onDone: (a: Activity) => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [motivoError, setMotivoError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const motivoRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (rejecting) motivoRef.current?.focus();
  }, [rejecting]);

  const decide = async (decision: 'aprueba' | 'rechaza') => {
    if (decision === 'rechaza' && !motivo.trim()) {
      setMotivoError('El motivo es obligatorio.');
      motivoRef.current?.focus();
      return;
    }
    if (!api.reviewActivity) return;
    setBusy(true);
    setErr(null);
    try {
      const { actividad } = await api.reviewActivity(a.id, decision === 'aprueba' ? { decision } : { decision, motivo: motivo.trim() });
      onDone(actividad);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="review-detail" aria-labelledby="act-titulo">
      <Card className="stack-card">
        <div className="detail-head">
          <div className="grow">
            <h2 id="act-titulo" className="sg-t-m" ref={titleRef} tabIndex={-1}>
              {a.titulo}
            </h2>
            <span className="sg-t-s sg-muted">Propone {a.autor.nombre}</span>
          </div>
          <span className="chip-wrap">
            {a.propuestaIa ? <AiBadge /> : null}
            <Badge tone="now">{SKILL_LABEL[a.habilidad]}</Badge>
          </span>
        </div>
        <dl className="facts-inline">
          <div>
            <dt>Duración</dt>
            <dd>{a.duracionMin} min</dd>
          </div>
          <div>
            <dt>Fecha</dt>
            <dd>{dateText(a.fecha)}</dd>
          </div>
          <div>
            <dt>Lugar</dt>
            <dd>{a.lugar ?? '—'}</dd>
          </div>
        </dl>
        <dl className="case-facts">
          <div>
            <dt>Objetivo</dt>
            <dd>{a.objetivo}</dd>
          </div>
          <div>
            <dt>Pasos</dt>
            <dd>
              <ol className="activity-steps">
                {a.pasos.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ol>
            </dd>
          </div>
          {a.materiales.length > 0 ? (
            <div>
              <dt>Materiales</dt>
              <dd>{a.materiales.join(' · ')}</dd>
            </div>
          ) : null}
          <div>
            <dt>Cómo se mide</dt>
            <dd>{a.comoSeMide}</dd>
          </div>
        </dl>
      </Card>
      <Card className="stack-card">
        {mine ? (
          <p className="sg-t-s" role="note">
            La propusiste tú: la revisa otra persona.
          </p>
        ) : rejecting ? (
          <div className="answer-box">
            <TextArea
              ref={motivoRef}
              label="Motivo del rechazo"
              hint="La entidad lo ve para corregir."
              value={motivo}
              maxLength={500}
              error={motivoError ?? undefined}
              onChange={(e) => {
                setMotivo(e.target.value);
                setMotivoError(null);
              }}
            />
            <div className="action-row">
              <Button onClick={() => void decide('rechaza')} disabled={busy}>
                {busy ? 'Enviando…' : 'Rechazar con motivo'}
              </Button>
              <Button variant="secondary" onClick={() => setRejecting(false)} disabled={busy}>
                Cancelar
              </Button>
            </div>
          </div>
        ) : (
          <div className="action-row">
            <Button variant="ok" onClick={() => void decide('aprueba')} disabled={busy}>
              {busy ? 'Aprobando…' : 'Aprobar'}
            </Button>
            <Button variant="secondary" onClick={() => setRejecting(true)} disabled={busy}>
              Rechazar
            </Button>
          </div>
        )}
        {err ? (
          <p className="sg-t-s notice" role="alert">
            {err}
          </p>
        ) : null}
      </Card>
    </section>
  );
}
