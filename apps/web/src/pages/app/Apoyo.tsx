import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Droplets, Eye, HandHeart, LifeBuoy, MessageSquareWarning, Phone, ShieldAlert, Wind, X } from 'lucide-react';
import type { ApoyoContentResponse, ApoyoUsoRequest, RegulationExerciseId } from '@servigov/contracts';
import { Button, buttonClass, Chip, Dots, cx } from '@servigov/ui';
import { api } from '../../api';
import { useDocTitle } from '../../components/PageHeader';
import { apoyoGuardado, guardarApoyo } from '../../lib/apoyoContenido';
import { useImmersive } from '../../lib/useImmersive';

/*
 * Apoyo en vivo en el puesto: «Tengo un ciudadano exaltado». Primero un ejercicio de ≤ 90 s
 * para la persona que atiende, luego pasos para desescalar con frases de ejemplo y cuándo
 * pedir ayuda; al final «¿Te sirvió?». Contenido estático (copia empaquetada + la última de la
 * API en localStorage): abre al instante y sin red. Solo se mide el uso, nunca qué pasó.
 */

type Paso = 'elige' | 'ejercicio' | 'pasos' | 'ayuda' | 'cierre' | 'fin';

const ICONO: Record<RegulationExerciseId, ReactNode> = {
  respiracion: <Wind size={26} />,
  anclaje: <Eye size={26} />,
  agua_fria: <Droplets size={26} />,
};

const PENDIENTES = 'sg.apoyo.uso';
/** Sin red el uso se guarda y sale la próxima vez que se abre el apoyo. */
function enviarUso(body: ApoyoUsoRequest) {
  if (!api.apoyoUso) return;
  api.apoyoUso(body).catch(() => {
    try {
      const prev = JSON.parse(localStorage.getItem(PENDIENTES) ?? '[]') as ApoyoUsoRequest[];
      localStorage.setItem(PENDIENTES, JSON.stringify([...prev, body].slice(-20)));
    } catch {
      /* modo privado */
    }
  });
}
function reenviarUsos() {
  try {
    const prev = JSON.parse(localStorage.getItem(PENDIENTES) ?? '[]') as ApoyoUsoRequest[];
    if (!prev.length || !api.apoyoUso) return;
    localStorage.removeItem(PENDIENTES);
    for (const b of prev) enviarUso(b);
  } catch {
    /* nada que reenviar */
  }
}

export const prefiereSinMovimiento = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/** Contenido al instante (guardado o empaquetado) y refresco silencioso desde la API. */
function useApoyoContenido(): ApoyoContentResponse {
  const [c, setC] = useState(apoyoGuardado);
  useEffect(() => {
    let alive = true;
    api.apoyoContent?.().then(
      (nuevo) => {
        guardarApoyo(nuevo);
        if (alive) setC(nuevo);
      },
      () => {
        /* sin red: sigue la copia */
      },
    );
    return () => {
      alive = false;
    };
  }, []);
  return c;
}

/** Botón «Tengo un ciudadano exaltado»: en la barra superior (computador) o fijo abajo (teléfono). */
export function ApoyoBoton({ variante }: { variante: 'barra' | 'fijo' }) {
  const { pathname } = useLocation();
  if (pathname === '/app/apoyo') return null;
  return (
    <Link to="/app/apoyo" state={{ desde: pathname }} className={cx('apoyo-btn', `apoyo-btn--${variante}`)}>
      <LifeBuoy size={22} aria-hidden="true" />
      <span>
        <span className="sg-sr-only">Tengo un </span>
        <span className="apoyo-btn__txt">ciudadano exaltado</span>
      </span>
    </Link>
  );
}

export function ApoyoPage() {
  useImmersive();
  useDocTitle('Ciudadano exaltado');
  const c = useApoyoContenido();
  const navigate = useNavigate();
  const { state } = useLocation() as { state: { desde?: string } | null };
  const volver = state?.desde && state.desde !== '/app/apoyo' ? state.desde : '/app';
  const [paso, setPaso] = useState<Paso>('elige');
  const [ejercicio, setEjercicio] = useState<RegulationExerciseId | null>(null);
  const [tarjeta, setTarjeta] = useState(0);
  const enviado = useRef(false);
  const titulo = useRef<HTMLHeadingElement>(null);

  useEffect(reenviarUsos, []);
  // Cada paso nuevo lleva el foco a su título (lector de pantalla y teclado).
  useEffect(() => {
    titulo.current?.focus();
  }, [paso, tarjeta]);

  const registrar = (completado: boolean, ayudo: number | null) => {
    if (enviado.current) return;
    enviado.current = true;
    enviarUso({ ejercicio, completado, ayudo });
  };
  const salir = () => {
    if (paso !== 'fin') registrar(false, null);
    void navigate(volver);
  };

  const ej = c.ejercicios.find((e) => e.id === ejercicio);
  const total = c.desescalar.length;
  const t = c.desescalar[Math.min(tarjeta, total - 1)]!;

  let cuerpo: ReactNode;
  if (paso === 'elige') {
    cuerpo = (
      <>
        <h1 ref={titulo} tabIndex={-1} className="apoyo__h">
          Primero tú
        </h1>
        <p className="apoyo__lead">Elige uno. Menos de 90 segundos.</p>
        <ul className="apoyo-opts">
          {c.ejercicios.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                className="apoyo-opt"
                onClick={() => {
                  setEjercicio(e.id);
                  setPaso('ejercicio');
                }}
              >
                <span className="apoyo-opt__k" aria-hidden="true">
                  {ICONO[e.id]}
                </span>
                <b>{e.titulo}</b>
                <span className="sg-t-s sg-muted sg-num">{Math.min(90, e.duracionSeg)} s</span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="link-btn apoyo__skip" onClick={() => setPaso('pasos')}>
          Saltar al paso a paso
        </button>
      </>
    );
  } else if (paso === 'ejercicio' && ej) {
    cuerpo = (
      <Ejercicio
        key={ej.id}
        ej={ej}
        titulo={titulo}
        onFin={() => setPaso('pasos')}
      />
    );
  } else if (paso === 'pasos') {
    cuerpo = (
      <>
        <p className="sg-eyebrow sg-num">
          Paso {tarjeta + 1} de {total}
        </p>
        <article className="apoyo-card" aria-labelledby="apoyo-card-h">
          <h1 id="apoyo-card-h" ref={titulo} tabIndex={-1} className="apoyo__h">
            {t.titulo}
          </h1>
          <p className="apoyo-card__txt">{t.texto}</p>
          {t.frases.length ? (
            <ul className="apoyo-frases" aria-label="Frases de ejemplo">
              {t.frases.map((f) => (
                <li key={f} className="apoyo-frase">
                  «{f}»
                </li>
              ))}
            </ul>
          ) : null}
        </article>
        <Dots count={total} index={tarjeta} />
        <div className="apoyo-actions">
          <Button block onClick={() => (tarjeta + 1 < total ? setTarjeta(tarjeta + 1) : setPaso('cierre'))}>
            {tarjeta + 1 < total ? 'Siguiente' : 'Ya pasó'}
          </Button>
          <Button variant="secondary" block className="apoyo-help" onClick={() => setPaso('ayuda')}>
            <ShieldAlert size={20} aria-hidden="true" /> Pedir ayuda
          </Button>
        </div>
      </>
    );
  } else if (paso === 'ayuda') {
    cuerpo = (
      <>
        <h1 ref={titulo} tabIndex={-1} className="apoyo__h">
          Pide ayuda
        </h1>
        <p className="apoyo__lead">No estás solo.</p>
        <ul className="apoyo-ayuda">
          {c.pedirAyuda.map((a) => (
            <li key={a}>
              <Phone size={20} aria-hidden="true" />
              <span>{a}</span>
            </li>
          ))}
        </ul>
        <div className="apoyo-actions">
          <Button block onClick={() => setPaso('cierre')}>
            Ya pasó
          </Button>
          <Button variant="secondary" block onClick={() => setPaso('pasos')}>
            Volver a los pasos
          </Button>
        </div>
      </>
    );
  } else if (paso === 'cierre') {
    cuerpo = (
      <>
        <h1 ref={titulo} tabIndex={-1} className="apoyo__h">
          ¿Te sirvió?
        </h1>
        <div className="apoyo-sirvio" role="group" aria-label="¿Te sirvió?">
          {(
            [
              [1, 'No'],
              [2, 'Algo'],
              [3, 'Sí'],
            ] as const
          ).map(([n, label]) => (
            <Chip
              key={n}
              onClick={() => {
                registrar(true, n);
                setPaso('fin');
              }}
            >
              {label}
            </Chip>
          ))}
        </div>
        <button
          type="button"
          className="link-btn apoyo__skip"
          onClick={() => {
            registrar(true, null);
            setPaso('fin');
          }}
        >
          Prefiero no responder
        </button>
      </>
    );
  } else {
    cuerpo = (
      <>
        <span className="apoyo-fin__ico" aria-hidden="true">
          <HandHeart size={40} />
        </span>
        <h1 ref={titulo} tabIndex={-1} className="apoyo__h">
          Lo hiciste bien
        </h1>
        <p className="apoyo__lead">Tómate un minuto antes del siguiente turno.</p>
        <div className="apoyo-actions">
          <Link to={volver} className={buttonClass({ block: true })}>
            Volver
          </Link>
          <Link to="/app/reportar" state={{ desdeApoyo: true }} className={buttonClass({ variant: 'secondary', block: true })}>
            <MessageSquareWarning size={20} aria-hidden="true" /> Me pasó esto
          </Link>
        </div>
      </>
    );
  }

  return (
    <div className="apoyo imm-page">
      <div className="apoyo__top">
        <span className="sg-eyebrow apoyo__eyebrow">
          <LifeBuoy size={16} aria-hidden="true" /> Apoyo en vivo
        </span>
        <button type="button" className="sg-iconbtn sg-iconbtn--plain apoyo__close" aria-label="Salir del apoyo" onClick={salir}>
          <X size={22} aria-hidden="true" />
        </button>
      </div>
      <section className="apoyo__body" aria-live="off">
        {cuerpo}
      </section>
      <footer className="apoyo__aviso">
        <p className="sg-t-s">{c.aviso}</p>
      </footer>
    </div>
  );
}

// ---------- ejercicios ----------
type Ej = ApoyoContentResponse['ejercicios'][number];

/** Segundos que quedan (corre solo mientras `on`). */
function useCuenta(seg: number, on = true) {
  const [quedan, setQuedan] = useState(seg);
  useEffect(() => {
    if (!on || quedan <= 0) return;
    const t = setTimeout(() => setQuedan((q) => q - 1), 1000);
    return () => clearTimeout(t);
  }, [quedan, on]);
  return quedan;
}

function Ejercicio({ ej, titulo, onFin }: { ej: Ej; titulo: React.RefObject<HTMLHeadingElement | null>; onFin: () => void }) {
  const dur = Math.min(90, ej.duracionSeg);
  const quedan = useCuenta(dur);
  const listo = quedan <= 0;
  return (
    <>
      <div className="apoyo-ej__head">
        <h1 ref={titulo} tabIndex={-1} className="apoyo__h">
          {ej.titulo}
        </h1>
        <span className="apoyo-ej__time sg-num" aria-label={`Quedan ${quedan} segundos`}>
          {Math.floor(quedan / 60)}:{String(quedan % 60).padStart(2, '0')}
        </span>
      </div>
      {ej.id === 'respiracion' ? <Respiracion transcurrido={dur - quedan} listo={listo} /> : null}
      {ej.id === 'anclaje' ? <Anclaje pasos={ej.pasos} /> : null}
      {ej.id === 'agua_fria' ? <AguaFria pasos={ej.pasos} pct={(100 * (dur - quedan)) / dur} /> : null}
      <div className="apoyo-actions">
        {listo ? (
          <Button block onClick={onFin}>
            Seguir
          </Button>
        ) : (
          <Button variant="secondary" block onClick={onFin}>
            Saltar
          </Button>
        )}
      </div>
    </>
  );
}

/** Ciclo de 10 s: 4 inhalar, 6 soltar (exhalar más largo calma). */
function Respiracion({ transcurrido, listo }: { transcurrido: number; listo: boolean }) {
  const quieto = prefiereSinMovimiento();
  const t = transcurrido % 10;
  const inhala = t < 4;
  const cuenta = inhala ? 4 - t : 10 - t;
  const fase = listo ? 'Listo' : inhala ? 'Inhala' : 'Suelta';
  return (
    <div className="breath">
      <div className={cx('breath__circle', !listo && !quieto && (inhala ? 'breath__circle--in' : 'breath__circle--out'), quieto && 'breath__circle--still')} aria-hidden="true">
        <span className="breath__count sg-num">{listo ? '✓' : cuenta}</span>
      </div>
      <p className="breath__phase" aria-live="polite">
        {fase}
      </p>
    </div>
  );
}

function Anclaje({ pasos }: { pasos: string[] }) {
  const [i, setI] = useState(0);
  const n = pasos.length;
  const hecho = i >= n;
  return (
    <div className="anchor">
      <span className="anchor__num sg-num" aria-hidden="true">
        {hecho ? '✓' : n - i}
      </span>
      <p className="anchor__txt" aria-live="polite">
        {hecho ? 'Bien. Respira una vez más.' : pasos[i]}
      </p>
      <Dots count={n} index={Math.min(i, n - 1)} />
      {hecho ? null : (
        <Button variant="secondary" onClick={() => setI(i + 1)}>
          Listo
        </Button>
      )}
    </div>
  );
}

function AguaFria({ pasos, pct }: { pasos: string[]; pct: number }) {
  const r = 52;
  const len = 2 * Math.PI * r;
  return (
    <div className="cold">
      <div className="cold__dial" aria-hidden="true">
        <svg width="132" height="132" viewBox="0 0 132 132">
          <circle cx="66" cy="66" r={r} fill="none" stroke="var(--t100)" strokeWidth="10" />
          <circle
            cx="66"
            cy="66"
            r={r}
            fill="none"
            stroke="var(--t600)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={len}
            strokeDashoffset={len * (1 - pct / 100)}
            transform="rotate(-90 66 66)"
          />
        </svg>
        <Droplets size={36} className="cold__ico" />
      </div>
      <ul className="chip-wrap cold__steps">
        {pasos.map((p) => (
          <li key={p}>
            <Chip>{p}</Chip>
          </li>
        ))}
      </ul>
    </div>
  );
}
