import { useSearchParams, Link } from 'react-router';
import { ArrowRight, BadgeCheck, Bot, Clock, GraduationCap, ShieldCheck, UserCheck } from 'lucide-react';
import { buttonClass } from '@servigov/ui';
import { useDocTitle } from '../../components/PageHeader';
import { HomeBrand } from '../../layouts/ZoneLayout';
import { RECORRIDOS, ROLES_ACADEMIA, type PasoAcademia, type RolAcademia } from './academia-data';

const REGLAS = [
  { icon: <Bot size={22} />, txt: 'La IA propone' },
  { icon: <UserCheck size={22} />, txt: 'Una persona valida' },
  { icon: <ShieldCheck size={22} />, txt: 'Datos del ciudadano protegidos' },
] as const;

/** Academia: guía visual por rol, con capturas reales del producto (M-academia). */
export function AcademiaPage() {
  useDocTitle('Academia · cómo usar Servigov');
  const [params, setParams] = useSearchParams();
  const pedido = params.get('rol') as RolAcademia | null;
  const rol: RolAcademia = pedido && ROLES_ACADEMIA.includes(pedido) ? pedido : 'servidor';
  const recorrido = RECORRIDOS.find((r) => r.rol === rol)!;

  return (
    <div className="aca">
      <header className="aca__top">
        <HomeBrand />
        <Link to="/entrar" className={buttonClass({ size: 'sm' })}>
          Entrar
        </Link>
      </header>
      <main id="contenido" className="aca__body">
        <section className="aca-hero" aria-labelledby="aca-title">
          <span className="aca-hero__ico" aria-hidden="true">
            <GraduationCap size={30} />
          </span>
          <h1 id="aca-title" className="aca-hero__t">
            Academia Servigov
          </h1>
          <p className="aca-hero__s">Cómo usarlo, paso a paso.</p>
          <ul className="aca-reglas" aria-label="Reglas de oro">
            {REGLAS.map((r) => (
              <li key={r.txt}>
                <span aria-hidden="true">{r.icon}</span>
                {r.txt}
              </li>
            ))}
          </ul>
        </section>

        <div className="aca-roles" role="tablist" aria-label="Elige tu rol">
          {RECORRIDOS.map((r) => (
            <button
              key={r.rol}
              type="button"
              role="tab"
              id={`aca-tab-${r.rol}`}
              aria-controls="aca-panel"
              aria-selected={r.rol === rol}
              className={`aca-rol${r.rol === rol ? ' is-on' : ''}`}
              onClick={() => setParams({ rol: r.rol }, { replace: true })}
            >
              <b>{r.nombre}</b>
              <span>{r.quien}</span>
            </button>
          ))}
        </div>

        <section id="aca-panel" role="tabpanel" aria-labelledby={`aca-tab-${rol}`} className="aca-panel">
          <p className="aca-panel__meta">
            <Clock size={16} aria-hidden="true" /> {recorrido.minutos} min · {recorrido.pasos.length} {recorrido.pasos.length === 1 ? 'paso' : 'pasos'}
          </p>
          <ol className="aca-pasos">
            {recorrido.pasos.map((p, i) => (
              <Paso key={p.id} paso={p} n={i + 1} />
            ))}
          </ol>
          <div className="aca-fin">
            <BadgeCheck size={28} aria-hidden="true" />
            <b>¡Listo! Ya sabes moverte.</b>
            <Link to="/entrar" className={buttonClass({})}>
              Abrir Servigov <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}

function Paso({ paso, n }: { paso: PasoAcademia; n: number }) {
  return (
    <li className={`aca-paso aca-paso--${paso.formato}`}>
      <figure className={`aca-marco aca-marco--${paso.formato}`}>
        <img src={`/academia/${paso.img}.webp`} alt={`Pantalla «${paso.titulo}» de Servigov`} loading={n > 2 ? 'lazy' : 'eager'} />
      </figure>
      <div className="aca-paso__txt">
        <span className="aca-paso__n sg-num" aria-hidden="true">
          {n}
        </span>
        <h2 className="aca-paso__t">{paso.titulo}</h2>
        <p className="aca-paso__d">{paso.texto}</p>
        <ul className="aca-fichas">
          {paso.fichas.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        {paso.ir ? (
          <Link to={paso.ir} className="link-strong aca-paso__ir">
            Ir a esta pantalla <ArrowRight size={16} aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </li>
  );
}
