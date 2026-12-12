import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ClipboardList } from 'lucide-react';
import type { CriterionId, PlanItem, ReviewQueueItem, ReviewSubmitRequest } from '@servigov/contracts';
import { AiTag, Avatar, Badge, Bubble, Button, buttonClass, Card, Checkbox, Moment, Segmented, TextArea, Chip } from '@servigov/ui';
import { api, apiMode } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { CRITERION_LABEL, dayAndTime, FLAG_LABEL, MODE_LABEL, PRIORITY_LABEL, shortName } from '../../lib/format';
import { errorText, useLoad } from '../../lib/useLoad';

const CRITERIA: CriterionId[] = ['empatia', 'claridad', 'informacion_correcta', 'cierre'];
type Decision = ReviewSubmitRequest['decision'];

/** Acompañamiento del tablero D15. La unidad solo se enlaza en el mock (no hay endpoint de unidades para la mentora). */
const PLAN_OPTIONS: PlanItem[] = [
  { texto: 'Asignar la unidad Responder sin inventar', ...(apiMode === 'mock' ? { unitId: 'un-3' } : {}) },
  { texto: 'Agendar una sesión 1 a 1 de 20 minutos' },
  { texto: 'Repetir un caso parecido la próxima semana' },
];

/** Razones de Jev (códigos estables de la API) en palabras de la mentora. */
const JEV_REASON: Record<string, string> = {
  baja_confianza: 'la IA tiene poca confianza',
  intento_manipulacion: 'posible intento de dictar la nota',
  info_no_coincide: 'lo dicho no coincide con la ficha',
  sin_propuesta: 'no hay propuesta de la IA',
};

/** Por qué está en la bandeja: primera razón de prioridad o la primera bandera. */
const reasonOf = (item: ReviewQueueItem) =>
  !item.propuesta ? FLAG_LABEL.evaluacion_invalida : item.prioridad[0] ? PRIORITY_LABEL[item.prioridad[0]] : item.banderas[0] ? FLAG_LABEL[item.banderas[0]] : 'Revisión de rutina';

/** D15 · Revisión humana de la mentora: confirmar o ajustar por criterio, con motivo obligatorio. */
export function ReviewPage() {
  const { data, error, loading, reload } = useLoad(() => api.listReviews({ status: 'pending' }), []);
  const [items, setItems] = useState<ReviewQueueItem[]>([]);
  const [done, setDone] = useState<Record<string, number>>({});
  const [selId, setSelId] = useState<string | null>(null);
  const detailRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (data) {
      setItems(data.items);
      setSelId((cur) => cur ?? data.items[0]?.attemptId ?? null);
    }
  }, [data]);

  const left = items.filter((i) => done[i.attemptId] === undefined).length;
  const sel = items.find((i) => i.attemptId === selId) ?? null;

  const pick = (id: string) => {
    setSelId(id);
    // En teléfono el detalle queda debajo de la lista: llevamos el foco allí.
    requestAnimationFrame(() => detailRef.current?.focus());
  };

  return (
    <div className="review-page">
      <PageHeader
        title="Revisión humana"
        badge={<Badge tone={left > 0 ? 'ask' : 'ok'}>{left === 1 ? '1 por revisar' : `${left} por revisar`}</Badge>}
        subtitle="La IA propone una calificación. Tú la confirmas o la ajustas y acompañas al servidor."
        actions={
          <a className={buttonClass({ variant: 'secondary', size: 'sm' })} href="#rubrica">
            Revisar la rúbrica
          </a>
        }
      />
      <LoadState loading={loading} error={error} onRetry={reload} />
      {data ? (
        <div className="review-grid">
          <section className="review-queue" aria-labelledby="queue-title">
            <div className="sect-h">
              <h2 id="queue-title" className="sg-t-m">
                Pendientes
              </h2>
              <span className="sg-t-s sg-muted">Primero las que la IA marcó</span>
            </div>
            {items.length === 0 ? (
              <Card className="stack-card" role="status">
                <span className="tile-icon tile-icon--g" aria-hidden="true">
                  <ClipboardList size={22} />
                </span>
                <p>No hay prácticas por revisar. Cuando un servidor termine una, aparece aquí.</p>
              </Card>
            ) : (
              <ul className="queue-list">
                {items.map((q) => {
                  const ok = done[q.attemptId] !== undefined;
                  return (
                    <li key={q.attemptId}>
                      <button
                        type="button"
                        className={`qrow${q.attemptId === selId ? ' qrow--on' : ''}`}
                        aria-current={q.attemptId === selId ? 'true' : undefined}
                        onClick={() => pick(q.attemptId)}
                      >
                        <Avatar name={q.servidor.nombre} size={40} decorative />
                        <span className="qrow__body">
                          <span className="qrow__top">
                            <b>{shortName(q.servidor.nombre)}</b>
                            <Badge tone={ok ? 'ok' : 'ask'}>{ok ? 'Validada' : 'Por revisar'}</Badge>
                          </span>
                          <span className="sg-t-s sg-muted">
                            {MODE_LABEL[q.modo]}
                            {q.caso ? ` · ${q.caso.titulo}` : ''}
                          </span>
                          <span className="sg-t-s qrow__flag">{reasonOf(q)}</span>
                          <span className="sg-t-xs sg-muted sg-num">
                            {q.propuesta ? `IA ${q.propuesta.total}` : 'Sin nota de la IA'} · {dayAndTime(q.creadoEn)}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="sg-t-s sg-muted">Ningún certificado se emite sin la validación de una persona.</p>
          </section>
          {sel ? (
            <ReviewDetail
              key={sel.attemptId}
              item={sel}
              headingRef={detailRef}
              doneTotal={done[sel.attemptId]}
              onDone={(total) => setDone((d) => ({ ...d, [sel.attemptId]: total }))}
            />
          ) : null}
        </div>
      ) : null}
      <Card id="rubrica" className="stack-card rubric-card">
        <b>Rúbrica</b>
        <p className="sg-t-s sg-muted">
          Cuatro criterios de 0 a 100 con el mismo peso: {CRITERIA.map((c) => CRITERION_LABEL[c]).join(', ')}. La IA cita una frase literal de la
          conversación como evidencia de cada puntaje.
        </p>
      </Card>
    </div>
  );
}

function ReviewDetail({
  item,
  headingRef,
  doneTotal,
  onDone,
}: {
  item: ReviewQueueItem;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  doneTotal: number | undefined;
  onDone: (total: number) => void;
}) {
  const p = item.propuesta;
  const iaScore = (c: CriterionId) => p?.criterios.find((x) => x.id === c)?.puntaje ?? null;
  const [decision, setDecision] = useState<Decision>(p ? 'confirma' : 'ajusta');
  const [scores, setScores] = useState<Record<CriterionId, string>>(() =>
    Object.fromEntries(CRITERIA.map((c) => [c, iaScore(c)?.toString() ?? ''])) as Record<CriterionId, string>,
  );
  const [motivo, setMotivo] = useState('');
  const [comentario, setComentario] = useState('');
  const [plan, setPlan] = useState<boolean[]>([true, false, false]);
  const [errors, setErrors] = useState<{ motivo?: string; scores?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const motivoRef = useRef<HTMLTextAreaElement>(null);
  const firstScoreRef = useRef<HTMLInputElement>(null);
  const adjusting = decision === 'ajusta';
  const validated = doneTotal !== undefined;

  const parsed = (c: CriterionId) => {
    const raw = scores[c].trim();
    if (raw === '') return null;
    const n = Number(raw);
    return Number.isInteger(n) && n >= 0 && n <= 100 ? n : NaN;
  };

  /** Igual que la API: total de la IA movido con la diferencia promedio; sin propuesta, el promedio. */
  const finalTotal = useMemo(() => {
    if (!adjusting && p) return p.total;
    const vals = CRITERIA.map((c) => parsed(c));
    if (vals.some((v) => v === null || Number.isNaN(v))) return null;
    const nums = vals as number[];
    if (!p) return Math.round(nums.reduce((s, n) => s + n, 0) / CRITERIA.length);
    const diff = CRITERIA.reduce((s, c, i) => s + nums[i]! - (iaScore(c) ?? 0), 0) / CRITERIA.length;
    return Math.min(100, Math.max(0, Math.round(p.total + diff)));
  }, [adjusting, scores, p]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || validated) return;
    const next: typeof errors = {};
    let body: ReviewSubmitRequest;
    const planItems = PLAN_OPTIONS.filter((_, i) => plan[i]);
    if (adjusting) {
      const invalid = CRITERIA.filter((c) => Number.isNaN(parsed(c)) || (!p && parsed(c) === null));
      const ajustes = CRITERIA.filter((c) => {
        const v = parsed(c);
        return v !== null && !Number.isNaN(v) && (!p || v !== iaScore(c));
      }).map((c) => ({ criterio: c, puntaje: parsed(c)! }));
      if (invalid.length > 0) next.scores = p ? 'Cada puntaje va de 0 a 100.' : 'Sin propuesta de la IA, puntúa los cuatro criterios de 0 a 100.';
      else if (ajustes.length === 0) next.scores = 'Cambia al menos un puntaje o confirma la propuesta de la IA.';
      if (!motivo.trim()) next.motivo = 'Escribe el motivo del ajuste: sin motivo no se puede cambiar la nota de la IA.';
      body = { decision: 'ajusta', ajustes, motivo: motivo.trim(), comentario: comentario.trim() || undefined, plan: planItems };
    } else {
      body = { decision: 'confirma', comentario: comentario.trim() || undefined, plan: planItems };
    }
    setErrors(next);
    if (next.scores) {
      firstScoreRef.current?.focus();
      return;
    }
    if (next.motivo) {
      motivoRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const res = await api.submitReview(item.attemptId, body);
      onDone(res.revision.totalFinal);
    } catch (err) {
      setErrors({ form: errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  const moments = p?.momentos ?? [];
  // Las banderas que ya explican una prioridad no se repiten.
  const reasons = [
    ...new Set([
      ...item.prioridad.map((r) => PRIORITY_LABEL[r]),
      ...item.banderas.filter((f) => !(item.prioridad as string[]).includes(f)).map((f) => FLAG_LABEL[f]),
    ]),
  ];

  return (
    <section className="review-detail" aria-labelledby="detail-title">
      <Card className="stack-card">
        <div className="detail-head">
          <Avatar name={item.servidor.nombre} size={48} decorative />
          <div className="grow">
            <h2 id="detail-title" className="sg-t-m" tabIndex={-1} ref={headingRef}>
              {item.servidor.nombre}
            </h2>
            <p className="sg-t-s sg-muted">
              {MODE_LABEL[item.modo]}
              {item.caso ? ` · ${item.caso.titulo}` : ''} · {dayAndTime(item.creadoEn)}
            </p>
          </div>
          {p ? (
            <Badge tone="ai">Propuesta de la IA: {p.total}</Badge>
          ) : (
            <Badge tone="ask">Sin propuesta de la IA</Badge>
          )}
        </div>
        <div className="why">
          <b className="sg-t-s">Por qué está aquí:</b>
          <ul className="plain-list sg-t-s">
            {reasons.length > 0 ? reasons.map((r) => <li key={r}>{r}.</li>) : <li>Revisión de rutina.</li>}
          </ul>
        </div>
        {item.sugerencia ? (
          <div className="jev" role="note" aria-label="Sugerencia de Jev, no es una decisión">
            <Chip className="jev__chip">Sugerencia de Jev · {item.sugerencia.etiqueta}</Chip>
            {item.sugerencia.razones.length > 0 ? (
              <span className="sg-t-s sg-muted">{item.sugerencia.razones.map((r) => JEV_REASON[r] ?? r.replace(/_/g, ' ')).join(' · ')}</span>
            ) : null}
            <span className="sg-t-xs sg-muted">Solo ordena la bandeja. Decides tú.</span>
          </div>
        ) : null}
      </Card>

      {!p ? (
        <Card tone="warn" className="stack-card" role="note">
          <p className="sg-t-s">La IA no pudo proponer una nota. Puntúa los cuatro criterios desde cero leyendo la conversación.</p>
        </Card>
      ) : null}

      <form className="stack-section" onSubmit={submit} noValidate aria-labelledby="decision-title">
        <Card className="score-table-card">
          <table className="score-table score-table--review">
            <caption className="score-table__cap">Calificación por criterio</caption>
            <thead>
              <tr>
                <th scope="col">Criterio</th>
                <th scope="col">IA</th>
                <th scope="col">Mentora</th>
              </tr>
            </thead>
            <tbody>
              {CRITERIA.map((c, ci) => {
                const ia = iaScore(c);
                const v = parsed(c);
                const changed = adjusting && v !== null && !Number.isNaN(v) && v !== ia;
                return (
                  <tr key={c}>
                    <th scope="row">{CRITERION_LABEL[c]}</th>
                    <td className="sg-num">{ia ?? '—'}</td>
                    <td className="sg-num">
                      {adjusting && !validated ? (
                        <input
                          ref={ci === 0 ? firstScoreRef : undefined}
                          className={`score-input${changed ? ' score-input--diff' : ''}`}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={100}
                          step={1}
                          value={scores[c]}
                          onChange={(e) => setScores((s) => ({ ...s, [c]: e.target.value }))}
                          aria-label={`Puntaje de la mentora en ${CRITERION_LABEL[c]}`}
                          aria-invalid={errors.scores ? true : undefined}
                          aria-describedby={errors.scores ? 'scores-error' : undefined}
                        />
                      ) : (
                        <b className={changed ? 'score-new' : undefined}>{adjusting ? (v ?? '—') : ia}</b>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={2}>
                  Calificación final
                </th>
                <td className="sg-num">
                  <b className="score-final">{validated ? doneTotal : (finalTotal ?? '—')}</b>
                </td>
              </tr>
            </tfoot>
          </table>
          {errors.scores ? (
            <p id="scores-error" className="form-error" role="alert">
              {errors.scores}
            </p>
          ) : null}
        </Card>

        {moments.length > 0 ? (
          <section className="stack-section" aria-labelledby="moments-title">
            <h3 id="moments-title" className="sg-eyebrow">
              Momentos que la IA destacó
            </h3>
            {moments.map((m) => (
              <Moment key={`${m.t}-${m.frase}`} t={m.t} tipo={m.tipo} frase={m.frase} nota={m.nota} />
            ))}
          </section>
        ) : null}

        {item.transcripcion?.length ? (
          <details className="transcript">
            <summary className="transcript__sum">Leer la conversación</summary>
            <div className="transcript__list">
              {item.transcripcion.map((m) =>
                m.role === 'servidor' ? (
                  <Bubble key={m.id} from="own" author={shortName(item.servidor.nombre)} meta={m.t}>
                    {m.texto}
                  </Bubble>
                ) : (
                  <Bubble key={m.id} from="ai" author={m.role === 'sofia' ? 'Sofía' : 'Ciudadano simulado'} meta={m.t}>
                    {m.texto}
                  </Bubble>
                ),
              )}
            </div>
          </details>
        ) : (
          <p className="sg-t-s sg-muted">La conversación completa aún no llega en la bandeja.</p>
        )}

        <Card className="stack-card">
          <h3 id="decision-title" className="sg-t-m">
            Tu decisión
          </h3>
          {p ? (
            <Segmented
              label="Tu decisión"
              variant="choice"
              options={[
                { value: 'confirma', label: 'Confirmar la IA' },
                { value: 'ajusta', label: 'Ajustar' },
              ]}
              value={decision}
              onChange={(d) => {
                setDecision(d);
                setErrors({});
              }}
            />
          ) : null}
          {adjusting ? (
            <TextArea
              ref={motivoRef}
              label="Motivo del ajuste (lo ve el equipo que cuida la rúbrica)"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              error={errors.motivo}
              required
              aria-required="true"
              disabled={validated}
            />
          ) : null}
          <TextArea
            label="Comentario para el servidor"
            placeholder="Muy buen manejo del reclamo. Ojo con los plazos: si no lo sabes, dilo y confirma. Lo vemos juntos el jueves."
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            disabled={validated}
          />
          <fieldset className="plan-set" disabled={validated}>
            <legend className="sg-field__label">Acompañamiento</legend>
            {PLAN_OPTIONS.map((o, i) => (
              <Checkbox key={o.texto} label={o.texto} checked={plan[i]!} onChange={(v) => setPlan((pl) => pl.map((x, k) => (k === i ? v : x)))} />
            ))}
          </fieldset>
          {errors.form ? (
            <p className="form-error" role="alert">
              {errors.form}
            </p>
          ) : null}
          {validated ? (
            <Card tone="win" className="row-card" role="status">
              <p>
                <b>Validada.</b> El servidor ya ve tu comentario y su plan. Nota final: <span className="sg-num">{doneTotal}</span>.
              </p>
            </Card>
          ) : (
            <Button type="submit" variant="ok" block disabled={busy}>
              {busy ? 'Enviando…' : 'Validar y enviar al servidor'}
            </Button>
          )}
          <p className="sg-t-s sg-muted row-center">
            <AiTag /> La IA solo propone. La nota cuenta cuando tú la validas.
          </p>
        </Card>
      </form>
    </section>
  );
}
