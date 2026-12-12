import { useMemo, useState } from 'react';
import { CalendarCheck, CalendarDays, Check, ChevronLeft, ChevronRight, Pencil, X } from 'lucide-react';
import {
  agendaRegla,
  inicioSesion,
  rangoFranja,
  SESIONES_REQUERIDAS,
  siguienteNumero,
  sumarDiasFecha,
  lunesDe,
  type AgendaSemanaResponse,
  type DiaAgenda,
  type FranjaDia,
  type SesionAgenda,
} from '@servigov/contracts';
import { Badge, Button, Card, Chip, IconButton, ProgressBar, Toast } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { diaCorto, diaNumero, diaSemanaCorto, fechaFranja, rangoSemana } from '../../lib/agenda';
import { errorText, useLoad } from '../../lib/useLoad';

/*
 * Mis sesiones: el servidor agenda sus 3 sesiones de 1,5 h (7:00 a 16:30, lunes a viernes).
 * Semana visible con flechas, un día a la vez y franjas grandes. Las reglas son las de
 * `@servigov/contracts` (también las aplica la API): lo que no se puede elegir sale apagado.
 */

/** Hasta cuántas semanas adelante se puede mirar. */
const SEMANAS_MAX = 12;

export function SesionesPage() {
  const [desde, setDesde] = useState<string | undefined>(undefined);
  const semana = useLoad(async () => {
    if (!api.agendaSemana) throw new Error('Sin agenda');
    return api.agendaSemana(desde ? { desde } : undefined);
  }, [desde]);
  const mias = useLoad(async () => (api.mySessions ? api.mySessions() : { sesiones: [] as SesionAgenda[], requeridas: SESIONES_REQUERIDAS }), []);

  const [dia, setDia] = useState<string | null>(null);
  const [hora, setHora] = useState<string | null>(null);
  const [moviendo, setMoviendo] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const sesiones = mias.data?.sesiones ?? [];
  const w: AgendaSemanaResponse | null = semana.data;
  const enMovimiento = sesiones.find((s) => s.id === moviendo) ?? null;
  const numero = enMovimiento?.numero ?? siguienteNumero(sesiones);
  const otras = useMemo(() => sesiones.filter((s) => s.id !== moviendo), [sesiones, moviendo]);
  const festivos = useMemo(() => new Set((w?.dias ?? []).filter((d) => !d.habil).map((d) => d.fecha)), [w]);

  /** Motivo por el que una franja no se puede elegir (null = se puede). */
  const motivo = (fecha: string, f: FranjaDia): string | null => {
    if (numero === null) return 'Completo';
    if (f.estado === 'pasada') return 'Pasó';
    if (f.estado === 'llena') return 'Llena';
    const miFranja = enMovimiento && enMovimiento.fecha === fecha && enMovimiento.hora === f.hora ? 1 : 0;
    const r = agendaRegla({ fecha, hora: f.hora, numero, propias: otras, festivos, ahora: new Date(0), ocupados: f.capacidad - f.libres - miFranja, capacidad: f.capacidad });
    // `ahora` en 0: el pasado ya lo dijo el servidor (`estado`). Aquí solo día, orden y cupo.
    if (r === 'mismo_dia') return 'Otra sesión ese día';
    if (r === 'fuera_de_orden') return 'Fuera de orden';
    return r ? 'No disponible' : null;
  };

  // Día mostrado: el que tocó; si no, el primero con alguna franja elegible.
  const diaActivo: DiaAgenda | null = useMemo(() => {
    if (!w) return null;
    const tocado = dia ? w.dias.find((d) => d.fecha === dia) : null;
    if (tocado) return tocado;
    return w.dias.find((d) => d.habil && d.franjas.some((f) => motivo(d.fecha, f) === null)) ?? w.dias.find((d) => d.habil) ?? w.dias[0] ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, dia, sesiones, moviendo]);

  const hoyLunes = w ? lunesDe(w.hoy) : null;
  const lunes = w?.lunes ?? null;
  const antes = !!lunes && !!hoyLunes && lunes <= hoyLunes;
  const despues = !!lunes && !!hoyLunes && lunes >= sumarDiasFecha(hoyLunes, 7 * SEMANAS_MAX);

  const irA = (nuevo: string) => {
    setDesde(nuevo);
    setDia(null);
    setHora(null);
  };
  const recargar = () => {
    mias.reload();
    semana.reload();
  };
  const limpiar = () => {
    setHora(null);
    setMoviendo(null);
    setCancelando(null);
    setError(null);
  };

  const confirmar = async () => {
    if (!diaActivo || !hora || numero === null) return;
    setBusy(true);
    setError(null);
    try {
      if (enMovimiento) {
        if (!api.rescheduleSession) throw new Error('Sin agenda');
        await api.rescheduleSession(enMovimiento.id, { fecha: diaActivo.fecha, hora: hora as FranjaDia['hora'] });
        setAviso(`Sesión ${numero} movida`);
      } else {
        if (!api.bookSession) throw new Error('Sin agenda');
        await api.bookSession({ fecha: diaActivo.fecha, hora: hora as FranjaDia['hora'] });
        setAviso(`Sesión ${numero} agendada`);
      }
      limpiar();
      recargar();
      setTimeout(() => setAviso(null), 4000);
    } catch (e) {
      setError(errorText(e));
      recargar(); // otro pudo llevarse el último cupo
    } finally {
      setBusy(false);
    }
  };

  const cancelar = async (s: SesionAgenda) => {
    if (!api.cancelSession) return;
    setBusy(true);
    setError(null);
    try {
      await api.cancelSession(s.id);
      setAviso(`Sesión ${s.numero} cancelada`);
      limpiar();
      recargar();
      setTimeout(() => setAviso(null), 4000);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const total = mias.data?.requeridas ?? SESIONES_REQUERIDAS;
  const cuantas = sesiones.length;

  return (
    <div className="ses-page">
      <PageHeader title="Mis sesiones" subtitle="3 de 1,5 horas · 7:00 a 16:30" />
      <LoadState loading={semana.loading && !w} error={semana.error ?? mias.error} onRetry={recargar} />
      {w ? (
        <div className="ses-grid">
          <Card as="section" className="ses-mine" aria-labelledby="ses-mias">
            <div className="ses-mine__head">
              <h2 id="ses-mias" className="sg-t-m">
                <span className="sg-num">{cuantas}</span> de {total} agendadas
              </h2>
              {cuantas >= total ? <Badge tone="ok">Completo</Badge> : null}
            </div>
            <ProgressBar value={(cuantas / total) * 100} label="Sesiones agendadas" hideLabel tone="ok" />
            <ol className="ses-list">
              {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
                const s = sesiones.find((x) => x.numero === n);
                const pasada = s ? inicioSesion(s.fecha, s.hora).getTime() <= Date.now() : false;
                return (
                  <li key={n} className={`ses-row${s ? ' ses-row--on' : ''}${moviendo === s?.id ? ' ses-row--moving' : ''}`}>
                    <span className="ses-row__n" aria-hidden="true">
                      {s ? <Check size={18} /> : n}
                    </span>
                    <span className="ses-row__txt">
                      <span className="ses-row__title">Sesión {n}</span>
                      <span className="sg-t-s sg-muted">{s ? fechaFranja(s.fecha, s.hora) : n === numero && !moviendo ? 'Elige día y hora' : 'Pendiente'}</span>
                    </span>
                    {s && !pasada ? (
                      cancelando === s.id ? (
                        <span className="ses-row__acts">
                          <Button variant="secondary" size="sm" onClick={() => void cancelar(s)} disabled={busy}>
                            Sí, cancelar
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => setCancelando(null)}>
                            No
                          </Button>
                        </span>
                      ) : (
                        <span className="ses-row__acts">
                          <IconButton
                            label={`Cambiar la sesión ${n}`}
                            icon={<Pencil size={20} />}
                            variant="soft"
                            onClick={() => {
                              setMoviendo(moviendo === s.id ? null : s.id);
                              setHora(null);
                              setError(null);
                              setDia(s.fecha >= w.lunes && s.fecha <= sumarDiasFecha(w.lunes, 4) ? s.fecha : null);
                            }}
                          />
                          <IconButton label={`Cancelar la sesión ${n}`} icon={<X size={20} />} variant="soft" onClick={() => setCancelando(s.id)} />
                        </span>
                      )
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </Card>

          <Card as="section" className="ses-cal" aria-labelledby="ses-cal-t">
            <div className="ses-cal__head">
              <h2 id="ses-cal-t" className="sg-t-m row-center">
                <CalendarDays size={22} aria-hidden="true" />
                {enMovimiento ? `Cambiar la sesión ${enMovimiento.numero}` : numero === null ? 'Ya agendaste las 3' : `Sesión ${numero}`}
              </h2>
              {enMovimiento ? (
                <Button variant="secondary" size="sm" onClick={limpiar}>
                  Dejarla como estaba
                </Button>
              ) : null}
            </div>

            <div className="ses-week">
              <IconButton label="Semana anterior" icon={<ChevronLeft size={22} />} variant="soft" disabled={antes} onClick={() => irA(sumarDiasFecha(w.lunes, -7))} />
              <span className="ses-week__label sg-num" aria-live="polite">
                {rangoSemana(w.lunes, sumarDiasFecha(w.lunes, 4))}
              </span>
              <IconButton label="Semana siguiente" icon={<ChevronRight size={22} />} variant="soft" disabled={despues} onClick={() => irA(sumarDiasFecha(w.lunes, 7))} />
            </div>

            <div className="ses-days" role="group" aria-label="Día">
              {w.dias.map((d) => {
                const hay = sesiones.find((s) => s.fecha === d.fecha);
                const sinFranjas = !d.habil || d.franjas.every((f) => f.estado === 'pasada');
                const activo = diaActivo?.fecha === d.fecha;
                return (
                  <button
                    key={d.fecha}
                    type="button"
                    className={`ses-day${activo ? ' ses-day--on' : ''}${hay ? ' ses-day--has' : ''}`}
                    aria-pressed={activo}
                    aria-label={`${diaCorto(d.fecha)}${!d.habil ? ', festivo' : hay ? `, sesión ${hay.numero}` : ''}`}
                    disabled={sinFranjas}
                    onClick={() => {
                      setDia(d.fecha);
                      setHora(null);
                    }}
                  >
                    <span className="ses-day__w">{diaSemanaCorto(d.fecha)}</span>
                    <span className="ses-day__n sg-num">{diaNumero(d.fecha)}</span>
                    <span className="ses-day__m" aria-hidden="true">
                      {!d.habil ? 'Festivo' : hay ? `Sesión ${hay.numero}` : ''}
                    </span>
                  </button>
                );
              })}
            </div>

            {diaActivo && diaActivo.habil ? (
              <div className="ses-slots" role="group" aria-label={`Franjas del ${diaCorto(diaActivo.fecha)}`}>
                {diaActivo.franjas.map((f) => {
                  const no = motivo(diaActivo.fecha, f);
                  const esMia = enMovimiento?.fecha === diaActivo.fecha && enMovimiento.hora === f.hora;
                  const on = hora === f.hora;
                  return (
                    <button
                      key={f.hora}
                      type="button"
                      className={`ses-slot${on ? ' ses-slot--on' : ''}${esMia ? ' ses-slot--mine' : ''}`}
                      aria-pressed={on}
                      aria-label={`${rangoFranja(f.hora)}, ${no ?? `${f.libres} cupos`}`}
                      disabled={no !== null}
                      onClick={() => {
                        setHora(f.hora);
                        setError(null);
                      }}
                    >
                      <span className="ses-slot__h sg-num">{rangoFranja(f.hora).split(' a ')[0]}</span>
                      <span className="ses-slot__r">a {rangoFranja(f.hora).split(' a ')[1]}</span>
                      <span className="ses-slot__c">{no ?? (esMia ? 'Tu sesión' : `${f.libres} cupos`)}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="sg-muted ses-empty">Sin sesiones este día</p>
            )}

            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}

            <div className="ses-confirm">
              {diaActivo && hora ? (
                <Chip icon={<CalendarCheck size={16} />} selected>
                  {fechaFranja(diaActivo.fecha, hora)}
                </Chip>
              ) : (
                <span className="sg-muted sg-t-s">{numero === null ? 'Para cambiar una, toca el lápiz' : 'Toca una franja'}</span>
              )}
              <Button onClick={() => void confirmar()} disabled={busy || !hora || numero === null}>
                {busy ? 'Guardando…' : enMovimiento ? 'Mover aquí' : 'Agendar'}
              </Button>
            </div>
          </Card>
        </div>
      ) : null}
      <Toast open={aviso !== null}>{aviso}</Toast>
    </div>
  );
}
