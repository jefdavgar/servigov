import { useState } from 'react';
import { CalendarCheck, Check } from 'lucide-react';
import { rangoFranja, SESIONES_REQUERIDAS, type EntidadSesionesResponse, type ServidorSesiones } from '@servigov/contracts';
import { Badge, Card, Chip, EmptyState, ProgressBar, Segmented, SelectField } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { PageHeader } from '../../components/PageHeader';
import { diaCorto } from '../../lib/agenda';
import { useLoad } from '../../lib/useLoad';
import { useSession } from '../../session';

/*
 * Sesiones de la entidad: quién agendó qué y cuándo (por día o por servidor), cuántos tienen
 * sus 3 sesiones y quién no ha agendado. El enlace solo ve su entidad; el admin ve todas y filtra.
 */

type Vista = 'dia' | 'servidor';

export function SessionsPage() {
  const { user } = useSession();
  const admin = user?.rol === 'admin';
  const [entityId, setEntityId] = useState('');
  const [vista, setVista] = useState<Vista>('servidor');
  const [soloFaltan, setSoloFaltan] = useState(false);
  const { data, error, loading, reload } = useLoad(async () => {
    if (!api.entitySessions) throw new Error('Sesiones no disponibles');
    return api.entitySessions(entityId ? { entityId } : undefined);
  }, [entityId]);

  return (
    <div className="ses-admin">
      <PageHeader
        title={admin ? 'Sesiones por entidad' : 'Sesiones de mi entidad'}
        actions={
          <Segmented
            label="Vista"
            options={[
              { value: 'servidor', label: 'Por servidor' },
              { value: 'dia', label: 'Por día' },
            ]}
            value={vista}
            onChange={setVista}
          />
        }
      />
      <LoadState loading={loading && !data} error={error} onRetry={reload} />
      {data ? (
        <>
          {admin && data.entidades.length > 1 ? (
            <SelectField
              label="Entidad"
              value={entityId}
              onChange={(e) => setEntityId(e.target.value)}
              options={[{ value: '', label: 'Todas' }, ...data.entidades.map((x) => ({ value: x.id, label: x.nombre }))]}
            />
          ) : null}
          <Resumen r={data.resumen} />
          {vista === 'servidor' ? (
            <PorServidor data={data} mostrarEntidad={admin && !entityId} soloFaltan={soloFaltan} setSoloFaltan={setSoloFaltan} />
          ) : (
            <PorDia data={data} mostrarEntidad={admin && !entityId} />
          )}
        </>
      ) : null}
    </div>
  );
}

function Resumen({ r }: { r: EntidadSesionesResponse['resumen'] }) {
  return (
    <div className="kpis ses-kpis">
      <Card className="kpi">
        <p className="sg-t-s sg-muted">Completas (3 de 3)</p>
        <b className="kpi__n kpi__n--t sg-num">
          {r.completos}
          <span className="ses-kpi__of"> de {r.servidores}</span>
        </b>
      </Card>
      <Card className="kpi">
        <p className="sg-t-s sg-muted">En curso</p>
        <b className="kpi__n sg-num">{r.enCurso}</b>
      </Card>
      <Card className="kpi">
        <p className="sg-t-s sg-muted">Sin agendar</p>
        <b className={`kpi__n sg-num${r.sinAgendar > 0 ? ' kpi__n--a' : ''}`}>{r.sinAgendar}</b>
      </Card>
      <Card className="kpi">
        <p className="sg-t-s sg-muted">Sesiones agendadas</p>
        <b className="kpi__n sg-num">{r.sesiones}</b>
      </Card>
    </div>
  );
}

function PorServidor({ data, mostrarEntidad, soloFaltan, setSoloFaltan }: { data: EntidadSesionesResponse; mostrarEntidad: boolean; soloFaltan: boolean; setSoloFaltan: (v: boolean) => void }) {
  const lista = data.servidores.filter((s) => !soloFaltan || s.sesiones.length < SESIONES_REQUERIDAS);
  return (
    <Card as="section" className="ses-card" aria-label="Servidores">
      <div className="ses-card__bar">
        <Chip selected={soloFaltan} onClick={() => setSoloFaltan(!soloFaltan)} icon={soloFaltan ? <Check size={16} /> : undefined}>
          Solo a quienes les falta
        </Chip>
      </div>
      {lista.length === 0 ? (
        <EmptyState icon={<CalendarCheck size={24} />} title={data.servidores.length === 0 ? 'Sin servidores' : 'Todos completaron'} />
      ) : (
        <ul className="ses-people">
          {lista.map((s) => (
            <Persona key={s.id} s={s} entidad={mostrarEntidad} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function Persona({ s, entidad }: { s: ServidorSesiones; entidad: boolean }) {
  const n = s.sesiones.length;
  return (
    <li className="ses-person">
      <div className="ses-person__head">
        <span className="ses-person__name">
          <b>{s.nombre}</b>
          {entidad ? <span className="sg-t-xs sg-muted">{s.entidad}</span> : null}
        </span>
        {n === 0 ? <Badge tone="ask">Sin agendar</Badge> : n >= SESIONES_REQUERIDAS ? <Badge tone="ok">3 de 3</Badge> : <Badge tone="now">{n} de 3</Badge>}
      </div>
      <ProgressBar value={(n / SESIONES_REQUERIDAS) * 100} label={`${s.nombre}: ${n} de ${SESIONES_REQUERIDAS} sesiones`} hideLabel />
      {n > 0 ? (
        <ul className="chip-wrap ses-person__dates" aria-label="Sesiones">
          {s.sesiones.map((x) => (
            <li key={x.numero}>
              <Chip>
                {x.numero} · {diaCorto(x.fecha)} · {rangoFranja(x.hora)}
              </Chip>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function PorDia({ data, mostrarEntidad }: { data: EntidadSesionesResponse; mostrarEntidad: boolean }) {
  if (data.dias.length === 0) {
    return (
      <Card as="section" className="ses-card" aria-label="Días">
        <EmptyState icon={<CalendarCheck size={24} />} title="Nadie ha agendado" />
      </Card>
    );
  }
  return (
    <div className="ses-days-list">
      {data.dias.map((d) => (
        <Card as="section" key={d.fecha} className="ses-card" aria-label={diaCorto(d.fecha)}>
          <h2 className="sg-t-m ses-dayhead">
            {diaCorto(d.fecha)}
            <Badge tone="lock">{d.sesiones.length}</Badge>
          </h2>
          <ul className="ses-people">
            {d.sesiones.map((x) => (
              <li key={`${x.servidor.id}-${x.numero}`} className="ses-line">
                <span className="ses-line__time sg-num">{rangoFranja(x.hora)}</span>
                <span className="ses-line__who">
                  <b>{x.servidor.nombre}</b>
                  {mostrarEntidad ? <span className="sg-t-xs sg-muted"> · {x.servidor.entidad}</span> : null}
                </span>
                <Badge tone="now">Sesión {x.numero}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
