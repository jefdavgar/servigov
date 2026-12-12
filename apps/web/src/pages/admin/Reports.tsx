import { useEffect, useRef, useState, type RefObject } from 'react';
import { useNavigate } from 'react-router';
import { AlertTriangle, Inbox, Sparkles } from 'lucide-react';
import { SKILL_LABEL, type Report, type ReportCategory, type ReportState } from '@servigov/contracts';
import { Badge, Button, Card, EmptyState, Segmented, TextArea, Toast } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { CHANNEL_LABEL } from '../../lib/format';
import { errorText, useLoad } from '../../lib/useLoad';

/*
 * Bandeja «me pasó esto» (contenido y equipo del programa). Los de riesgo van primero. La IA
 * solo sugiere categoría, habilidad y si sirve como caso; la persona responde, descarta o lo
 * convierte en un caso en borrador (que abre en Lecciones y casos para revisarlo y aprobarlo).
 */

const CATEGORY_LABEL: Record<ReportCategory, string> = {
  fuera_de_protocolo: 'Fuera de protocolo',
  ciudadano_agresivo: 'Ciudadano agresivo',
  tramite_confuso: 'Trámite confuso',
  falla_de_sistema: 'Falla de sistema',
  accesibilidad: 'Accesibilidad',
  otro: 'Otro',
};
const STATE_LABEL: Record<ReportState, string> = {
  nuevo: 'Nuevo',
  en_revision: 'En revisión',
  convertido_en_caso: 'En caso',
  respondido: 'Respondido',
  descartado: 'Descartado',
};
const STATE_TONE = { nuevo: 'now', en_revision: 'ask', convertido_en_caso: 'ai', respondido: 'ok', descartado: 'lock' } as const;

type Filter = 'abiertos' | 'atendidos' | 'todos';
const isOpen = (r: Report) => r.estado === 'nuevo' || r.estado === 'en_revision';
const risky = (r: Report) => Boolean(r.sugerenciaIa?.riesgo);
/** Riesgo primero; luego lo más reciente. */
const byPriority = (a: Report, b: Report) => Number(risky(b)) - Number(risky(a)) || Date.parse(b.creadoEn) - Date.parse(a.creadoEn);

const when = (iso: string) => {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 60) return `hace ${Math.max(1, min)} min`;
  if (min < 24 * 60) return `hace ${Math.round(min / 60)} h`;
  const d = Math.round(min / (24 * 60));
  return d === 1 ? 'ayer' : `hace ${d} días`;
};

async function loadReports(): Promise<Report[]> {
  if (!api.contentReports) throw new Error('Bandeja no disponible');
  return (await api.contentReports()).reportes;
}

export function ReportsPage() {
  const { data, error, loading, reload } = useLoad(loadReports, []);
  const [changed, setChanged] = useState<Report[]>([]);
  const [filter, setFilter] = useState<Filter>('abiertos');
  const [selected, setSelected] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const detailTitle = useRef<HTMLHeadingElement>(null);
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (focusTick > 0) detailTitle.current?.focus();
  }, [focusTick]);

  const all = (data ?? []).map((r) => changed.find((c) => c.id === r.id) ?? r).sort(byPriority);
  const abiertos = all.filter(isOpen);
  const shown = all.filter((r) => filter === 'todos' || (filter === 'abiertos' ? isOpen(r) : !isOpen(r)));
  const current = shown.find((r) => r.id === selected) ?? shown[0] ?? null;
  const filters = [
    { value: 'abiertos' as const, label: `Por atender · ${abiertos.length}` },
    { value: 'atendidos' as const, label: `Atendidos · ${all.length - abiertos.length}` },
    { value: 'todos' as const, label: 'Todos' },
  ];

  const pick = (id: string) => {
    setSelected(id);
    setFocusTick((n) => n + 1);
  };
  const onChanged = (r: Report, message: string) => {
    setChanged((xs) => [r, ...xs.filter((x) => x.id !== r.id)]);
    setToast(message);
    window.setTimeout(() => setToast(null), 6000);
  };

  return (
    <div className="reports-page">
      <PageHeader title="Reportes «me pasó esto»" subtitle="Lo que viven los servidores en la ventanilla. Primero los de riesgo." />
      <LoadState loading={loading} error={error} onRetry={reload} />
      {data ? (
        <div className="inbox-grid">
          <section className="inbox-list" aria-labelledby="rep-lista">
            <h2 id="rep-lista" className="sg-sr-only">
              Reportes
            </h2>
            <Segmented label="Filtrar reportes" variant="chips" options={filters} value={filter} onChange={setFilter} />
            {shown.length === 0 ? (
              <EmptyState role="status" level={3} icon={<Inbox size={24} />} title={filter === 'abiertos' ? 'Todo atendido' : 'Sin reportes'}>
                {filter === 'abiertos' ? 'No hay reportes por atender.' : 'Aún no hay reportes aquí.'}
              </EmptyState>
            ) : (
              <ul className="queue-list">
                {shown.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      className={`qrow${current?.id === r.id ? ' qrow--on' : ''}${risky(r) && isOpen(r) ? ' qrow--risk' : ''}`}
                      aria-pressed={current?.id === r.id}
                      onClick={() => pick(r.id)}
                    >
                      <span className="qrow__body">
                        <span className="qrow__top">
                          <b>{r.sugerenciaIa ? CATEGORY_LABEL[r.sugerenciaIa.categoria] : 'Sin clasificar'}</b>
                          <span className="sg-t-xs sg-muted">{when(r.creadoEn)}</span>
                        </span>
                        <span className="sg-t-s sg-muted qrow__text">{r.texto}</span>
                        <span className="chip-wrap">
                          {risky(r) ? (
                            <Badge tone="ask" className="risk-badge">
                              Riesgo
                            </Badge>
                          ) : null}
                          <Badge tone={STATE_TONE[r.estado]}>{STATE_LABEL[r.estado]}</Badge>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {current ? <ReportDetail key={current.id} r={current} titleRef={detailTitle} onChanged={onChanged} /> : null}
        </div>
      ) : null}
      <Toast open={toast !== null}>
        <span>{toast}</span>
      </Toast>
    </div>
  );
}

function ReportDetail({
  r,
  titleRef,
  onChanged,
}: {
  r: Report;
  titleRef: RefObject<HTMLHeadingElement | null>;
  onChanged: (r: Report, message: string) => void;
}) {
  const navigate = useNavigate();
  const [answering, setAnswering] = useState(false);
  const [respuesta, setRespuesta] = useState('');
  const [answerError, setAnswerError] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | 'responder' | 'descartar' | 'caso'>(null);
  const [err, setErr] = useState<string | null>(null);
  const answerRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (answering) answerRef.current?.focus();
  }, [answering]);
  const s = r.sugerenciaIa;
  const open = isOpen(r);

  const run = async (kind: 'responder' | 'descartar' | 'caso') => {
    setErr(null);
    if (kind === 'responder' && !respuesta.trim()) {
      setAnswerError('Escribe la respuesta.');
      answerRef.current?.focus();
      return;
    }
    setBusy(kind);
    try {
      if (kind === 'caso') {
        if (!api.reportToCase) return;
        const { caso } = await api.reportToCase(r.id);
        navigate(`/admin/casos?caso=${encodeURIComponent(caso.caso.id)}`);
        return;
      }
      if (!api.updateReport) return;
      const { reporte } = await api.updateReport(
        r.id,
        kind === 'responder' ? { estado: 'respondido', respuesta: respuesta.trim() } : { estado: 'descartado' },
      );
      setAnswering(false);
      onChanged(reporte, kind === 'responder' ? 'Respuesta enviada.' : 'Reporte descartado.');
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="review-detail" aria-labelledby="rep-titulo">
      <Card className="stack-card">
        <div className="detail-head">
          <div className="grow">
            <h2 id="rep-titulo" className="sg-t-m" ref={titleRef} tabIndex={-1}>
              {s ? CATEGORY_LABEL[s.categoria] : 'Reporte'}
            </h2>
            <span className="sg-t-s sg-muted">{when(r.creadoEn)}</span>
          </div>
          <span className="chip-wrap">
            {s?.riesgo ? (
              <Badge tone="ask" className="risk-badge">
                Riesgo
              </Badge>
            ) : null}
            <Badge tone={STATE_TONE[r.estado]}>{STATE_LABEL[r.estado]}</Badge>
          </span>
        </div>
        {s?.riesgo && open ? (
          <p className="notice row-center" role="note">
            <AlertTriangle size={18} aria-hidden="true" /> Atiéndelo hoy y avisa a la coordinación del punto.
          </p>
        ) : null}
        <blockquote className="report-text">{r.texto}</blockquote>
        <dl className="facts-inline">
          <div>
            <dt>Autor</dt>
            <dd>{r.autor ? r.autor.nombre : 'Anónimo'}</dd>
          </div>
          <div>
            <dt>Canal</dt>
            <dd>{r.canal ? CHANNEL_LABEL[r.canal] : '—'}</dd>
          </div>
        </dl>
      </Card>

      {s ? (
        <Card tone="ai" as="section" className="ai-card" aria-labelledby="rep-ia">
          <h3 id="rep-ia" className="ai-card__head sg-t-s">
            <Sparkles size={18} aria-hidden="true" /> Sugerencia de IA
          </h3>
          <ul className="chip-wrap ai-chips" aria-label="Sugerencia de IA">
            <li>
              <Badge tone="ai">{CATEGORY_LABEL[s.categoria]}</Badge>
            </li>
            <li>
              <Badge tone="ai">{SKILL_LABEL[s.habilidad]}</Badge>
            </li>
            <li>
              <Badge tone="ai">{s.posibleCaso ? 'Sirve como caso' : 'No es caso'}</Badge>
            </li>
            {s.riesgo ? (
              <li>
                <Badge tone="ask" className="risk-badge">
                  Riesgo
                </Badge>
              </li>
            ) : null}
          </ul>
          <p className="sg-t-s">{s.resumen}</p>
          <span className="sg-t-xs sg-muted">Tú decides.</span>
        </Card>
      ) : null}

      <Card className="stack-card">
        {r.respuesta ? (
          <div className="stack-tight">
            <b className="sg-t-s">Respuesta{r.atendidoPor ? ` de ${r.atendidoPor.nombre}` : ''}</b>
            <p className="sg-t-s">{r.respuesta}</p>
          </div>
        ) : null}
        {!open && !r.respuesta ? (
          <p className="sg-t-s sg-muted">
            {STATE_LABEL[r.estado]}
            {r.atendidoPor ? ` por ${r.atendidoPor.nombre}` : ''}.
          </p>
        ) : null}
        {open && answering ? (
          <div className="answer-box">
            <TextArea
              ref={answerRef}
              label="Respuesta"
              hint="Le llega a quien reportó."
              value={respuesta}
              maxLength={1000}
              error={answerError ?? undefined}
              onChange={(e) => {
                setRespuesta(e.target.value);
                setAnswerError(null);
              }}
            />
            <div className="action-row">
              <Button onClick={() => void run('responder')} disabled={busy !== null}>
                {busy === 'responder' ? 'Enviando…' : 'Enviar respuesta'}
              </Button>
              <Button variant="secondary" onClick={() => setAnswering(false)} disabled={busy !== null}>
                Cancelar
              </Button>
            </div>
          </div>
        ) : null}
        {open && !answering ? (
          <div className="action-row">
            <Button onClick={() => setAnswering(true)} disabled={busy !== null}>
              Responder
            </Button>
            <Button variant="secondary" onClick={() => void run('caso')} disabled={busy !== null}>
              {busy === 'caso' ? 'Creando caso…' : 'Convertir en caso'}
            </Button>
            <Button variant="secondary" onClick={() => void run('descartar')} disabled={busy !== null}>
              {busy === 'descartar' ? 'Descartando…' : 'Descartar'}
            </Button>
          </div>
        ) : null}
        {open && !answering ? <span className="sg-t-xs sg-muted">El caso nace en borrador: lo aprueba contenido.</span> : null}
        {err ? (
          <p className="sg-t-s notice" role="alert">
            {err}
          </p>
        ) : null}
      </Card>
    </section>
  );
}
