import { useState } from 'react';
import { CalendarDays, CheckCircle2, Clock, MapPin, Users } from 'lucide-react';
import { SKILL_LABEL, type Activity } from '@servigov/contracts';
import { Badge, Button, Card, Chip, EmptyState } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { fechaHora } from '../../lib/fecha';
import { errorText, isMissingEndpoint, useLoad } from '../../lib/useLoad';
import { useSession } from '../../session';

/*
 * Actividades propias de la entidad (aprobadas por una persona distinta a quien las propuso):
 * el servidor las ve y marca «Asistí» (`attendActivity`, suma XP una sola vez).
 */

/** Actividades a las que la persona ya marcó asistencia (por persona, en este navegador). */
const KEY = (userId: string) => `sg.asisti.${userId}`;
const leerAsistidas = (userId: string): string[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY(userId)) ?? '[]') as string[];
  } catch {
    return [];
  }
};
const guardarAsistida = (userId: string, id: string) => {
  try {
    localStorage.setItem(KEY(userId), JSON.stringify([...new Set([...leerAsistidas(userId), id])]));
  } catch {
    /* modo privado */
  }
};

export function ActividadesPage() {
  const { data, error, loading, reload } = useLoad(async () => {
    if (!api.myActivities) return [] as Activity[];
    try {
      return (await api.myActivities()).actividades;
    } catch (e) {
      if (isMissingEndpoint(e)) return [] as Activity[];
      throw e;
    }
  }, []);

  return (
    <div className="acts-page">
      <PageHeader title="Actividades de mi entidad" subtitle="Cortas, en tu punto." />
      <LoadState loading={loading} error={error} onRetry={reload} />
      {data && data.length === 0 ? (
        <EmptyState icon={<CalendarDays size={24} />} title="Sin actividades por ahora">
          Tu entidad las publica aquí.
        </EmptyState>
      ) : null}
      {data && data.length > 0 ? (
        <ul className="acts-list">
          {data.map((a) => (
            <li key={a.id}>
              <Actividad a={a} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Actividad({ a: initial }: { a: Activity }) {
  const userId = useSession().user?.id ?? 'demo';
  const [a, setA] = useState(initial);
  const [asisti, setAsisti] = useState(() => leerAsistidas(userId).includes(initial.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = `act-${a.id}`;

  const marcar = async () => {
    if (!api.attendActivity) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.attendActivity(a.id);
      setA(r.actividad);
      setAsisti(true);
      guardarAsistida(userId, a.id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card as="article" className="act" aria-labelledby={titleId}>
      <div className="act__head">
        <Badge tone="now">{SKILL_LABEL[a.habilidad]}</Badge>
        <span className="sg-t-s sg-muted row-center">
          <Users size={16} aria-hidden="true" /> <span className="sg-num">{a.asistentes}</span>
          <span className="sg-sr-only">asistentes</span>
        </span>
      </div>
      <h2 id={titleId} className="sg-t-m act__title">
        {a.titulo}
      </h2>
      <p className="act__goal">{a.objetivo}</p>
      <ul className="chip-wrap act__meta" aria-label="Cuándo y dónde">
        {a.fecha ? (
          <li>
            <Chip icon={<CalendarDays size={16} />}>{fechaHora(a.fecha)}</Chip>
          </li>
        ) : null}
        <li>
          <Chip icon={<Clock size={16} />}>{a.duracionMin} min</Chip>
        </li>
        {a.lugar ? (
          <li>
            <Chip icon={<MapPin size={16} />} className="act__place">
              {a.lugar}
            </Chip>
          </li>
        ) : null}
      </ul>
      <details className="act__more">
        <summary>Pasos y materiales</summary>
        <ol className="plain-list">
          {a.pasos.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ol>
        {a.materiales.length ? <p className="sg-t-s sg-muted">Materiales: {a.materiales.join(', ')}.</p> : null}
        <p className="sg-t-s sg-muted">Cómo se mide: {a.comoSeMide}</p>
      </details>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {asisti ? (
        <p className="act__done row-center" role="status">
          <CheckCircle2 size={20} aria-hidden="true" /> Asististe
        </p>
      ) : (
        <Button variant="secondary" onClick={() => void marcar()} disabled={busy || !api.attendActivity}>
          {busy ? 'Marcando…' : 'Asistí'}
        </Button>
      )}
    </Card>
  );
}
