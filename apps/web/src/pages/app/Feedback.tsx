import { Link, useParams } from 'react-router';
import { ChevronLeft, ChevronRight, ClipboardCheck } from 'lucide-react';
import { isHumanValidated, type AiEvaluation, type FeedbackResponse, type HumanReview } from '@servigov/contracts';
import { AiTag, Badge, Bubble, buttonClass, Card, Gauge, Moment, ProgressBar, Stepper } from '@servigov/ui';
import { api } from '../../api';
import { CalificaSesion } from '../../components/CalificaSesion';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { CRITERION_LABEL, firstName } from '../../lib/format';
import { useImmersive } from '../../lib/useImmersive';
import { useLoad } from '../../lib/useLoad';
import { useSession } from '../../session';

const STEPS = ['Clase', 'Contexto', 'Conversación', 'Devolución'] as const;

/**
 * Devolución de una práctica. Sin validación humana muestra M19 (propuesta de la IA,
 * en revisión); con validación muestra M20/D07 (nota validada por la mentora).
 */
export function FeedbackPage() {
  const { attemptId = '' } = useParams();
  const { data, error, loading, reload } = useLoad(() => api.myFeedback(attemptId), [attemptId]);
  if (!data) return <LoadState loading={loading} error={error} onRetry={reload} level={1} />;
  if (data.revision && isHumanValidated(data.attempt.estado)) return <Validated data={data} revision={data.revision} />;
  return <Proposal data={data} />;
}

// ---------- M19 · Evaluación propuesta por la IA ----------
function Proposal({ data }: { data: FeedbackResponse }) {
  useImmersive();
  const p = data.propuesta;
  return (
    <div className="feedback-page imm-page">
      <div className="imm-top">
        <Link to="/app" className="sg-iconbtn sg-iconbtn--plain" aria-label="Volver a mi ruta">
          <ChevronLeft size={24} aria-hidden="true" />
        </Link>
        <span className="sg-t-s sg-muted">Tu evaluación</span>
        <span className="imm-top__spacer" aria-hidden="true" />
      </div>
      <PageHeader title="Tu evaluación" srOnlyOnMobile />
      <div className="case-steps">
        <Stepper steps={STEPS} current={3} />
      </div>
      {!p ? (
        <Card tone="warn" className="stack-card" role="status">
          <Badge tone="ask">En revisión</Badge>
          <p>La IA no pudo proponer una nota; tu mentora la revisará.</p>
          <Link to="/app" className={buttonClass({ block: true })}>
            Seguir mi ruta
          </Link>
        </Card>
      ) : (
        <div className="feedback-grid">
          <section className="stack-section" aria-label="Resultado por criterio">
            <div className="prop-head">
              <Gauge value={p.total} label="Propuesta de la IA, en revisión" />
              <div className="stack-tight">
                <div className="chip-wrap">
                  <Badge tone="ask">En revisión</Badge>
                </div>
                <p className="sg-t-s sg-muted">Aún no es tu nota: cuenta cuando tu mentora la valide.</p>
              </div>
            </div>
            <Card className="stack-card">
              <CriteriaBars evaluation={p} />
            </Card>
          </section>
          <section className="stack-section" aria-labelledby="mom-title">
            <h2 id="mom-title" className="sg-eyebrow">
              Momentos clave
            </h2>
            {p.momentos.map((m) => (
              <Moment key={`${m.t}-${m.frase}`} t={m.t} tipo={m.tipo} frase={m.frase} nota={m.nota} />
            ))}
            <Link to={`/app/devolucion/${data.attempt.id}/mentora`} className="sg-card link-card">
              <span className="tile-icon tile-icon--t" aria-hidden="true">
                <ClipboardCheck size={22} />
              </span>
              <span className="sg-t-s grow">
                <b>Propuesta de la IA.</b> Tu mentora la revisa y te deja su comentario.
              </span>
              <ChevronRight size={20} aria-hidden="true" />
            </Link>
            <CalificaSesion tipo="practica" />
            <div className="actions-stack">
              <Link to="/app" className={buttonClass({ block: true })}>
                Seguir mi ruta
              </Link>
              <Link to="/app/practicar" className={buttonClass({ variant: 'secondary', block: true })}>
                Repetir con otro caso
              </Link>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

/** Barras por criterio: la propuesta de la IA o, si hay revisión, la nota de la mentora. */
function CriteriaBars({ evaluation, review }: { evaluation?: AiEvaluation | null; review?: HumanReview }) {
  const rows = review
    ? review.puntajesFinales.map((p) => ({ id: p.criterio, score: p.puntajeMentora }))
    : (evaluation?.criterios ?? []).map((c) => ({ id: c.id, score: c.puntaje }));
  return (
    <div className="criteria">
      {rows.map((r) => (
        <ProgressBar key={r.id} value={r.score} label={CRITERION_LABEL[r.id]} suffix="" tone={r.score >= 70 ? 'ok' : 'blue'} />
      ))}
    </div>
  );
}

// ---------- M20 / D07 · Devolución validada ----------
function Validated({ data, revision }: { data: FeedbackResponse; revision: HumanReview }) {
  const { user } = useSession();
  const p = data.propuesta;
  const name = firstName(user?.nombre ?? 'Laura');
  const mentor = data.validadoPor?.nombre ?? 'tu mentora';
  const score = revision.totalFinal;
  const headline = score >= 85 ? 'Muy buen manejo del caso' : score >= 70 ? 'Buen manejo del caso' : 'Vas en camino';
  const good = p?.momentos.find((m) => m.tipo === 'bien');
  const fix = p?.momentos.find((m) => m.tipo === 'mejorar');
  const lowest = [...revision.puntajesFinales].sort((a, b) => a.puntajeMentora - b.puntajeMentora)[0];
  const tip = p?.criterios.find((c) => c.id === lowest?.criterio)?.sugerencia;

  return (
    <div className="feedback-page">
      <PageHeader title="Tu devolución" subtitle="Sofía resume tu práctica por criterio y tu mentora la validó." />
      <div className="case-steps">
        <Stepper steps={STEPS} current={3} />
        <Badge tone="lock">Ejemplo de interfaz · los casos reales los define el equipo</Badge>
      </div>
      <div className="feedback-intro">
        <Bubble from="ai" author="Sofía">
          ¡Terminaste la práctica, {name}! Esta es tu devolución, ya validada por tu mentora.
        </Bubble>
      </div>
      <div className="feedback-grid">
        <section className="sg-card sg-card--hero hero-ok" aria-labelledby="val-title">
          <span className="glow glow--lime" aria-hidden="true" />
          <span className="sg-t-xs hero-ok__eyebrow">Práctica completada · validada por tu mentora</span>
          <h2 id="val-title" className="sg-t-l">
            {headline}
          </h2>
          <div className="chip-wrap">
            <span className="badge-glass">Nota validada: {score}</span>
            <span className="badge-glass">Validó: {mentor}</span>
          </div>
          <div className="hero-ok__bar">
            <div className="hero-ok__bar-head sg-t-s">
              <span>Nota validada por tu mentora</span>
              <b className="sg-num">{score} de 100</b>
            </div>
            <ProgressBar value={score} label="Nota validada por tu mentora" hideLabel />
          </div>
        </section>
        <Card as="section" className="stack-card" aria-labelledby="crit-title">
          <h2 id="crit-title" className="sg-t-m">
            Por criterio
          </h2>
          <CriteriaBars evaluation={p} review={revision} />
          <p className="sg-t-s sg-muted">Puntajes validados por {mentor}.</p>
        </Card>
      </div>
      <div className="tips-grid">
        <Card tone="win" className="stack-card">
          <b className="tip-title tip-title--ok">Lo hiciste bien</b>
          <p className="sg-t-s">{good?.nota ?? 'Mantuviste la calma y respondiste lo que la persona necesitaba.'}</p>
        </Card>
        <Card tone="warn" className="stack-card">
          <b className="tip-title tip-title--ask">Puedes mejorar</b>
          <p className="sg-t-s">{fix?.nota ?? 'Al cerrar, confirma que quedó claro el siguiente paso.'}</p>
        </Card>
        <Card tone="ai" className="stack-card">
          <b className="tip-title tip-title--ai row-center">
            Prueba esto <AiTag />
          </b>
          <p className="sg-t-s">{tip ?? '«¿Le queda claro qué documentos traer el día de la cita?»'}</p>
        </Card>
      </div>
      <div className="actions-row">
        <Link to="/app" className={buttonClass()}>
          Seguir mi ruta
        </Link>
        <Link to={`/app/devolucion/${data.attempt.id}/mentora`} className={buttonClass({ variant: 'secondary' })}>
          Ver la validación y tu plan
        </Link>
        <Link to="/app/practicar" className="link-strong">
          Repetir el caso
        </Link>
      </div>
    </div>
  );
}
