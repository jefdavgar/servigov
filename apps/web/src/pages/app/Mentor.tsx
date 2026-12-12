import { Link, useParams } from 'react-router';
import { CalendarCheck, Route as RouteIcon } from 'lucide-react';
import { isHumanValidated } from '@servigov/contracts';
import { Avatar, Badge, buttonClass, Card, ListRow } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { CRITERION_LABEL, dayAndTime } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';

/** M21 · Validación y plan de tu mentora. Solo aquí la nota se muestra como «validada». */
export function MentorPage() {
  const { attemptId = '' } = useParams();
  const { data, error, loading, reload } = useLoad(() => api.myFeedback(attemptId), [attemptId]);

  if (!data) {
    return (
      <div className="mentor-page">
        <PageHeader title="Acompañamiento" />
        <LoadState loading={loading} error={error} onRetry={reload} />
      </div>
    );
  }

  const r = data.revision;
  if (!r || !isHumanValidated(data.attempt.estado)) {
    return (
      <div className="mentor-page">
        <PageHeader title="Acompañamiento" subtitle="La IA propone y una persona valida." />
        <Card tone="sea" className="stack-card" role="status">
          <Badge tone="ask">En revisión</Badge>
          <p>Tu mentora aún no revisa esta práctica. Cuando la valide, aquí verás tu nota, su comentario y tu plan.</p>
          <Link to={`/app/devolucion/${data.attempt.id}`} className={buttonClass({ variant: 'secondary', size: 'sm' })}>
            Ver la propuesta de la IA
          </Link>
        </Card>
      </div>
    );
  }

  const changed = r.puntajesFinales.filter((p) => p.puntajeIa !== null && p.puntajeIa !== p.puntajeMentora).length;
  const mentor = data.validadoPor?.nombre ?? 'Tu mentora';

  return (
    <div className="mentor-page">
      <PageHeader title="Acompañamiento" subtitle="Validación y plan de tu mentora." />
      <div className="mentor-grid">
        <div className="stack-section">
          <section className="sg-card sg-card--hero mentor-hero" aria-labelledby="mentor-score">
            <span className="sg-t-xs mentor-hero__eyebrow">Validado por tu mentora</span>
            <h2 id="mentor-score" className="mentor-hero__title">
              Tu práctica quedó en <span className="sg-num">{r.totalFinal}</span>
            </h2>
            <p className="sg-t-s mentor-hero__lead">
              {data.propuesta ? `La IA propuso ${data.propuesta.total}. ` : 'La IA no pudo proponer una nota. '}
              {!data.propuesta
                ? 'Tu mentora puntuó cada criterio.'
                : changed > 0
                ? `Tu mentora la revisó y ajustó ${changed === 1 ? 'un criterio' : `${changed} criterios`}.`
                : 'Tu mentora la revisó y confirmó la propuesta.'}
            </p>
          </section>

          <Card as="figure" className="stack-card mentor-note">
            <div className="row-center">
              <Avatar name={mentor} size={40} decorative />
              <div className="grow">
                <b>Tu mentora · {mentor}</b>
                <p className="sg-t-s sg-muted">Persona de tu entidad · {dayAndTime(r.revisadoEn)}</p>
              </div>
            </div>
            {r.comentario ? <blockquote className="mentor-note__quote">«{r.comentario}»</blockquote> : null}
            {r.motivo ? (
              <figcaption className="sg-t-s sg-muted">
                <b>Por qué cambió:</b> {r.motivo}
              </figcaption>
            ) : null}
          </Card>

          <Card className="score-table-card">
            <table className="score-table">
              <caption className="sg-sr-only">Puntaje por criterio: propuesta de la IA y nota de tu mentora</caption>
              <thead>
                <tr>
                  <th scope="col">Criterio</th>
                  <th scope="col">IA → Mentora</th>
                </tr>
              </thead>
              <tbody>
                {r.puntajesFinales.map((p) => (
                  <tr key={p.criterio}>
                    <th scope="row">{CRITERION_LABEL[p.criterio]}</th>
                    <td className="sg-num">
                      {p.puntajeIa === null ? (
                        <>
                          <span className="score-old">
                            <span className="sg-sr-only">IA </span>—
                          </span>{' '}
                          <b className="score-new">
                            <span className="sg-sr-only">mentora </span>
                            {p.puntajeMentora}
                          </b>
                        </>
                      ) : p.puntajeIa !== p.puntajeMentora ? (
                        <>
                          <s className="score-old">
                            <span className="sg-sr-only">IA </span>
                            {p.puntajeIa}
                          </s>{' '}
                          <b className="score-new">
                            <span className="sg-sr-only">mentora </span>
                            {p.puntajeMentora}
                          </b>
                        </>
                      ) : (
                        <b>{p.puntajeMentora}</b>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>

        <div className="stack-section">
          <section className="stack-section" aria-labelledby="plan-title">
            <h2 id="plan-title" className="sg-eyebrow">
              Tu plan
            </h2>
            {r.plan.length === 0 ? <p className="sg-t-s sg-muted">Tu mentora no agregó tareas esta vez.</p> : null}
            {r.plan.map((item) => (
              <ListRow
                key={item.texto}
                kind={item.unitId ? 'quiz' : 'voz'}
                icon={item.unitId ? <RouteIcon size={22} /> : <CalendarCheck size={22} />}
                title={item.texto}
                subtitle={item.unitId ? 'Agregada a tu ruta' : 'Acordada con tu mentora'}
                trailing={item.unitId ? <Badge tone="now">Nueva</Badge> : <Badge tone="ok">Agendada</Badge>}
              />
            ))}
          </section>
          <p className="sg-t-s sg-muted mentor-foot">La IA propone y una persona valida. Tu certificado solo se emite con esa validación.</p>
          <div className="actions-stack">
            <Link to="/app" className={buttonClass({ block: true })}>
              Ir a mi ruta
            </Link>
            <Link to="/app/leccion/l-3" className={buttonClass({ variant: 'secondary', block: true })}>
              Preguntarle algo a Sofía
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
