import { Link } from 'react-router';
import { BookOpenCheck, ChevronRight, MessagesSquare, Mic, Video } from 'lucide-react';
import type { MyRouteResponse } from '@servigov/contracts';
import { Badge, Card, Chip } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { CRITERION_LABEL } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';

type Lesson = MyRouteResponse['unidades'][number]['lecciones'][number];

/** Práctica para hoy: la primera sin validar de la unidad abierta (o la última de la ruta). */
export function pickPractice(route: MyRouteResponse): Lesson | undefined {
  const lessons = route.unidades.filter((u) => u.estado !== 'bloqueada').flatMap((u) => u.lecciones);
  return lessons.find((l) => l.tipo === 'practica' && l.estado !== 'hecha') ?? lessons.filter((l) => l.tipo === 'practica').pop();
}

const firstOf = (route: MyRouteResponse, tipo: Lesson['tipo']) =>
  route.unidades.filter((u) => u.estado !== 'bloqueada').flatMap((u) => u.lecciones).find((l) => l.tipo === tipo && l.estado !== 'bloqueada');

/** M15 · Practicar: elige cómo. */
export function PracticePage() {
  const { data, error, loading, reload } = useLoad(() => api.myRoute(), []);
  const practice = data ? pickPractice(data) : undefined;
  // Si la práctica es el siguiente paso, la API ya dice qué caso abrir.
  const caso = data?.siguientePaso?.tipo === 'practica' ? `&caso=${encodeURIComponent(data.siguientePaso.id)}` : '';
  const quiz = data ? firstOf(data, 'quiz') : undefined;
  const video = data ? firstOf(data, 'video') : undefined;

  const modes = [
    {
      to: practice ? `/app/practica/${practice.id}?modo=voz${caso}` : null,
      icon: <Mic size={24} />,
      kind: 'feat',
      title: 'Conversación en vivo',
      badge: 'Nuevo',
      text: 'Un ciudadano simulado te habla y tú le respondes en voz alta. Al final ves tu evaluación.',
    },
    {
      to: practice ? `/app/practica/${practice.id}?modo=chat${caso}` : null,
      icon: <MessagesSquare size={24} />,
      kind: 'clase',
      title: 'Práctica por chat',
      text: 'Responde con texto, a tu ritmo.',
    },
    { to: quiz ? `/app/leccion/${quiz.id}` : null, icon: <BookOpenCheck size={24} />, kind: 'quiz', title: 'Preguntas rápidas', text: '3 preguntas en el chat para repasar.' },
    { to: video ? `/app/leccion/${video.id}` : null, icon: <Video size={24} />, kind: 'video', title: 'Video con pausa', text: 'Un video corto que se detiene para preguntarte.' },
  ];

  return (
    <div className="practice-page">
      <PageHeader title="Practicar" subtitle="Elige cómo quieres practicar hoy. Sofía te evalúa igual en todas." />
      <LoadState loading={loading} error={error} onRetry={reload} />
      {data ? (
        <div className="practice-layout">
          <ul className="modes" aria-label="Formas de practicar">
            {modes.map((m) =>
              m.to ? (
                <li key={m.title}>
                  <Link to={m.to} className={`mode mode--${m.kind}`}>
                    <span className={`mode__k mode__k--${m.kind}`} aria-hidden="true">
                      {m.icon}
                    </span>
                    <span className="mode__text">
                      <span className="mode__title">
                        <b>{m.title}</b>
                        {m.badge ? <span className="mode__badge">{m.badge}</span> : null}
                      </span>
                      <span className="sg-t-s">{m.text}</span>
                    </span>
                    <ChevronRight size={20} aria-hidden="true" />
                  </Link>
                </li>
              ) : null,
            )}
          </ul>
          <Card className="stack-card practice-rubric">
            <span className="sg-eyebrow">Cómo te evaluamos</span>
            <div className="chip-wrap">
              {Object.values(CRITERION_LABEL).map((c) => (
                <Chip key={c}>{c}</Chip>
              ))}
            </div>
            <p className="sg-t-s sg-muted">La misma rúbrica en voz, chat y preguntas, para que tu avance sea comparable.</p>
            <p className="sg-t-s">
              <Badge tone="ai">Propuesta de la IA</Badge> Tu mentora valida cada nota antes de que cuente.
            </p>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
