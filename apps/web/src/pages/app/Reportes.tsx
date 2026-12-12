import { useState } from 'react';
import { Link } from 'react-router';
import { Inbox, Mic, MicOff, ShieldCheck, Square } from 'lucide-react';
import type { Channel, PuntoAtencion, Report, ReportState } from '@servigov/contracts';
import { Badge, Button, buttonClass, Card, EmptyState, Segmented, SelectField, Switch, TextArea, type BadgeTone } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { CHANNEL_LABEL } from '../../lib/format';
import { fechaCorta } from '../../lib/fecha';
import { errorText, isMissingEndpoint, useLoad } from '../../lib/useLoad';
import { useSession } from '../../session';
import { usePulsarParaHablar, type VozMotivo } from '../../voz';

/*
 * «Me pasó esto»: reporte corto de una situación fuera de protocolo (texto o voz). Los datos
 * del ciudadano se tapan antes de guardarlo y, por defecto, sin el nombre de quien reporta.
 * Llega al equipo de contenido, que responde, lo cierra o lo convierte en caso de práctica.
 */

const MIN = 10;
const CANALES: Channel[] = ['presencial', 'telefonico', 'virtual'];
/** Lo que «dice» la voz simulada al dictar (con el cliente simulado). */
const GUION = ['Un señor llegó gritando porque le negaron el turno; no había protocolo para eso y me tocó llamar al coordinador.'];

export const ESTADO_REPORTE: Record<ReportState, { label: string; tone: BadgeTone }> = {
  nuevo: { label: 'Recibido', tone: 'now' },
  en_revision: { label: 'En revisión', tone: 'ask' },
  convertido_en_caso: { label: 'Ahora es un caso', tone: 'ai' },
  respondido: { label: 'Respondido', tone: 'ok' },
  descartado: { label: 'Cerrado', tone: 'lock' },
};

async function cargarPuntos(): Promise<PuntoAtencion[]> {
  if (!api.puntos) return [];
  try {
    return (await api.puntos()).puntos;
  } catch {
    return [];
  }
}

/** `/app/reportar`. */
export function ReportarPage() {
  const { user } = useSession();
  const puntos = useLoad(cargarPuntos, []);
  const [texto, setTexto] = useState('');
  const [modo, setModo] = useState<'chat' | 'voz'>('chat');
  const [canal, setCanal] = useState<Channel>(user?.canal ?? 'presencial');
  const [puntoId, setPuntoId] = useState('');
  const [mostrarNombre, setMostrarNombre] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vozError, setVozError] = useState<VozMotivo | null>(null);
  const [hecho, setHecho] = useState<Report | null>(null);

  const ptt = usePulsarParaHablar(
    { proposito: 'clase', guion: GUION },
    {
      onTexto: (t) => {
        setModo('voz');
        setTexto((prev) => (prev.trim() ? `${prev.trim()} ${t}` : t));
      },
      onFallo: setVozError,
    },
  );

  const corto = texto.trim().length < MIN;
  const enviar = async () => {
    if (!api.createReport || corto) return;
    setEnviando(true);
    setError(null);
    try {
      const { reporte } = await api.createReport({ texto: texto.trim(), modo, canal, ...(puntoId ? { puntoId } : {}), mostrarNombre });
      setHecho(reporte);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setEnviando(false);
    }
  };

  if (hecho) {
    return (
      <div className="report-page">
        <PageHeader title="Reporte enviado" docTitle="Me pasó esto" />
        <Card className="stack-card">
          <Badge tone="now">Recibido</Badge>
          <p className="report-text">{hecho.texto}</p>
          <p className="sg-t-s sg-muted row-center">
            <ShieldCheck size={16} aria-hidden="true" /> Así lo verá el equipo de contenido{hecho.autor ? '' : ', sin tu nombre'}.
          </p>
        </Card>
        <div className="actions-stack">
          <Link to="/app/reportes" className={buttonClass({ block: true })}>
            Ver mis reportes
          </Link>
          <Link to="/app" className={buttonClass({ variant: 'secondary', block: true })}>
            Volver a mi ruta
          </Link>
        </div>
      </div>
    );
  }

  const escuchando = ptt.estado === 'escuchando';
  return (
    <div className="report-page">
      <PageHeader title="Me pasó esto" subtitle="Algo fuera de protocolo. Corto." actions={<Link to="/app/reportes" className="link-strong">Mis reportes</Link>} />
      <form
        className="report-form"
        onSubmit={(e) => {
          e.preventDefault();
          void enviar();
        }}
      >
        <TextArea
          label="¿Qué pasó?"
          hint={`Mínimo ${MIN} caracteres.`}
          value={escuchando && ptt.parcial ? `${texto} ${ptt.parcial}`.trim() : texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={2000}
          rows={5}
          readOnly={escuchando}
        />
        <div className="report-voice">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setVozError(null);
              void ptt.alternar();
            }}
            disabled={ptt.estado === 'procesando'}
            aria-pressed={escuchando}
          >
            {escuchando ? <Square size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
            {escuchando ? 'Listo' : ptt.estado === 'procesando' ? 'Escribiendo…' : 'Dictar'}
          </Button>
          <span className="sg-t-s sg-muted" role="status">
            {escuchando ? 'Te escucho…' : ''}
          </span>
        </div>
        {vozError ? (
          <p className="sg-t-s report-voice__err row-center" role="alert">
            <MicOff size={16} aria-hidden="true" /> {vozError === 'permiso_negado' ? 'No diste permiso al micrófono.' : 'La voz no está disponible.'} Escríbelo.
          </p>
        ) : null}

        <Segmented
          label="Canal"
          variant="chips"
          options={CANALES.map((c) => ({ value: c, label: CHANNEL_LABEL[c] }))}
          value={canal}
          onChange={setCanal}
        />
        <SelectField
          label="Punto"
          value={puntoId}
          onChange={(e) => setPuntoId(e.target.value)}
          options={[{ value: '', label: puntos.loading ? 'Cargando…' : 'Sin punto' }, ...(puntos.data ?? []).map((p) => ({ value: p.id, label: p.nombre }))]}
        />
        <div className="report-name">
          <span className="report-name__label" aria-hidden="true">
            Mostrar mi nombre
          </span>
          <Switch label="Mostrar mi nombre" checked={mostrarNombre} onChange={setMostrarNombre} />
        </div>
        <p className="report-privacy sg-t-s row-center">
          <ShieldCheck size={18} aria-hidden="true" /> Tapamos cédulas, teléfonos, correos y nombres del ciudadano.
        </p>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" block disabled={corto || enviando || escuchando || !api.createReport}>
          {enviando ? 'Enviando…' : 'Enviar'}
        </Button>
      </form>
    </div>
  );
}

/** `/app/reportes`: estado y respuesta de cada reporte. */
export function MisReportesPage() {
  const { data, error, loading, reload } = useLoad(async () => {
    if (!api.myReports) return [] as Report[];
    try {
      return (await api.myReports()).reportes;
    } catch (e) {
      if (isMissingEndpoint(e)) return [] as Report[];
      throw e;
    }
  }, []);
  const puntos = useLoad(cargarPuntos, []);
  const punto = (id: string | null) => puntos.data?.find((p) => p.id === id)?.nombre;

  return (
    <div className="report-page">
      <PageHeader
        title="Mis reportes"
        actions={
          <Link to="/app/reportar" className={buttonClass({ size: 'sm' })}>
            Me pasó esto
          </Link>
        }
      />
      <LoadState loading={loading} error={error} onRetry={reload} />
      {data && data.length === 0 ? (
        <EmptyState icon={<Inbox size={24} />} title="Sin reportes">
          Cuando algo se salga del protocolo, cuéntalo aquí.
        </EmptyState>
      ) : null}
      {data && data.length > 0 ? (
        <ul className="report-list">
          {data.map((r) => (
            <li key={r.id}>
              <Card as="article" className="report-item" aria-labelledby={`rep-${r.id}`}>
                <div className="report-item__head">
                  <Badge tone={ESTADO_REPORTE[r.estado].tone}>{ESTADO_REPORTE[r.estado].label}</Badge>
                  <span id={`rep-${r.id}`} className="sg-t-s sg-muted">
                    {fechaCorta(r.creadoEn)}
                    {r.canal ? ` · ${CHANNEL_LABEL[r.canal]}` : ''}
                    {punto(r.puntoId) ? ` · ${punto(r.puntoId)}` : ''}
                  </span>
                </div>
                <p className="report-text">{r.texto}</p>
                {r.respuesta ? (
                  <div className="report-reply">
                    <b className="sg-t-s">{r.atendidoPor ? r.atendidoPor.nombre : 'Equipo de contenido'}</b>
                    <p>{r.respuesta}</p>
                  </div>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
