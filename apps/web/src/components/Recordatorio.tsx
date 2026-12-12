import { useId, useState } from 'react';
import { Bell } from 'lucide-react';
import { HORARIO_FIN, HORARIO_INICIO, WorkTime, type ReminderPrefs } from '@servigov/contracts';
import { Button, Card, Chip, Segmented, Switch } from '@servigov/ui';
import { api } from '../api';
import { errorText } from '../lib/useLoad';

const DIAS = [
  { n: 1, corto: 'L', largo: 'lunes' },
  { n: 2, corto: 'M', largo: 'martes' },
  { n: 3, corto: 'M', largo: 'miércoles' },
  { n: 4, corto: 'J', largo: 'jueves' },
  { n: 5, corto: 'V', largo: 'viernes' },
  { n: 6, corto: 'S', largo: 'sábado' },
];

/** Recordatorio de práctica: hora en el horario de atención (7:00–16:30), app o correo, lunes a sábado. */
export function Recordatorio({ prefs, onGuardado }: { prefs: ReminderPrefs; onGuardado: (p: ReminderPrefs) => void }) {
  const [p, setP] = useState(prefs);
  const [estado, setEstado] = useState<'listo' | 'guardando' | 'guardado'>('listo');
  const [error, setError] = useState<string | null>(null);
  const horaId = useId();
  const horaOk = WorkTime.safeParse(p.hora).success;
  const cambiar = (patch: Partial<ReminderPrefs>) => {
    setP((x) => ({ ...x, ...patch }));
    setEstado('listo');
    setError(null);
  };
  const guardar = async () => {
    if (!api.updateReminder) return;
    if (!horaOk) {
      setError(`Elige una hora entre ${HORARIO_INICIO} y ${HORARIO_FIN}.`);
      return;
    }
    if (p.dias.length === 0) {
      setError('Elige al menos un día.');
      return;
    }
    setEstado('guardando');
    try {
      const r = await api.updateReminder(p);
      setP(r);
      onGuardado(r);
      setEstado('guardado');
    } catch (e) {
      setError(errorText(e));
      setEstado('listo');
    }
  };

  return (
    <Card className="stack-card reminder">
      <div className="reminder__head">
        <h2 className="sg-t-m row-center">
          <Bell size={20} aria-hidden="true" /> Recordatorio
        </h2>
        <Switch label="Recordatorio activo" checked={p.activo} onChange={(activo) => cambiar({ activo })} />
      </div>
      {p.activo ? (
        <>
          <div className="reminder__row">
            <label htmlFor={horaId} className="sg-t-s reminder__label">
              Hora
            </label>
            <input
              id={horaId}
              type="time"
              className="sg-field__input reminder__time"
              min={HORARIO_INICIO}
              max={HORARIO_FIN}
              step={900}
              value={p.hora}
              aria-invalid={!horaOk || undefined}
              aria-describedby={`${horaId}-h`}
              onChange={(e) => cambiar({ hora: e.target.value })}
            />
            <span id={`${horaId}-h`} className="sg-t-s sg-muted">
              {HORARIO_INICIO}–{HORARIO_FIN}
            </span>
          </div>
          <Segmented
            label="Canal del recordatorio"
            variant="chips"
            options={[
              { value: 'app', label: 'App' },
              { value: 'correo', label: 'Correo' },
            ]}
            value={p.canal}
            onChange={(canal) => cambiar({ canal })}
          />
          <div className="reminder__days" role="group" aria-label="Días del recordatorio">
            {DIAS.map((d) => {
              const on = p.dias.includes(d.n);
              return (
                <Chip
                  key={d.n}
                  selected={on}
                  className="reminder__day"
                  onClick={() => cambiar({ dias: on ? p.dias.filter((x) => x !== d.n) : [...p.dias, d.n].sort() })}
                >
                  <span aria-hidden="true">{d.corto}</span>
                  <span className="sg-sr-only">{d.largo}</span>
                </Chip>
              );
            })}
          </div>
        </>
      ) : (
        <p className="sg-t-s sg-muted">Apagado.</p>
      )}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="reminder__foot">
        <Button variant="secondary" size="sm" onClick={() => void guardar()} disabled={estado === 'guardando'}>
          {estado === 'guardando' ? 'Guardando…' : 'Guardar'}
        </Button>
        <span className="sg-t-s sg-muted" role="status">
          {estado === 'guardado' ? 'Guardado' : ''}
        </span>
      </div>
    </Card>
  );
}
