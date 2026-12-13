import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { cx } from '@servigov/ui';

/*
 * Cara ilustrada del personaje de la llamada (SVG plano, sin imágenes ni red). El aspecto sale
 * del nombre (siempre el mismo para el mismo nombre); el estado mueve la boca, el aro o los ojos.
 * Los personajes son gente común: la etiqueta NO dice IA (solo la evaluación se marca como IA).
 */

export type EstadoAvatar = 'reposo' | 'hablando' | 'escuchando' | 'pensando';
export type Peinado = 'corto' | 'lado' | 'rapado' | 'calvo' | 'largo' | 'melena' | 'rizado' | 'recogido';

export interface AspectoAvatar {
  piel: string;
  sombra: string;
  pelo: string;
  peinado: Peinado;
  camisa: string;
  mayor: boolean;
  gafas: boolean;
  bigote: boolean;
  auriculares: boolean;
}

const PIELES: readonly [string, string][] = [
  ['#F2CBA8', '#DDAE88'],
  ['#E3B08A', '#C9946F'],
  ['#C98E6B', '#AE7553'],
  ['#AD7550', '#93603F'],
  ['#8C5B3C', '#744A30'],
  ['#6E4530', '#5A3826'],
];
const PELOS = ['#1E1611', '#33221A', '#4E3322', '#6E4428', '#2B2320'];
const CANAS = ['#BDB7AD', '#D6D1C8', '#A39D93'];
const CAMISAS = ['#225495', '#366FBA', '#17633A', '#5A513C', '#AC0926', '#C77F00', '#65449A'];
const PEINADOS_ELLA: readonly Peinado[] = ['largo', 'melena', 'rizado', 'recogido'];
const PEINADOS_EL: readonly Peinado[] = ['corto', 'lado', 'rapado'];

/** FNV-1a de 32 bits: el mismo nombre da siempre el mismo número. */
export function hashNombre(s: string) {
  let h = 0x811c9dc5;
  for (const ch of s.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Aspecto fijo para un nombre. `edad` (si el caso la trae) decide las canas; si no, el nombre. */
export function aspectoAvatar(semilla: string, rol: 'ciudadano' | 'ciudadana' = 'ciudadana', edad?: number): AspectoAvatar {
  const h = hashNombre(semilla);
  const bits = (desde: number, n: number) => (h >>> desde) % n;
  const mayor = edad !== undefined ? edad >= 55 : bits(20, 4) === 0;
  const [piel, sombra] = PIELES[bits(0, PIELES.length)]!;
  const pelo = mayor ? CANAS[bits(4, CANAS.length)]! : PELOS[bits(4, PELOS.length)]!;
  const lista = rol === 'ciudadano' ? PEINADOS_EL : PEINADOS_ELLA;
  // A los señores mayores a veces les queda poco pelo arriba.
  const peinado = rol === 'ciudadano' && mayor && bits(14, 2) === 0 ? 'calvo' : lista[bits(8, lista.length)]!;
  return {
    piel,
    sombra,
    pelo,
    peinado,
    camisa: CAMISAS[bits(11, CAMISAS.length)]!,
    mayor,
    gafas: mayor ? bits(17, 2) === 0 : bits(17, 6) === 0,
    bigote: rol === 'ciudadano' && bits(24, 4) === 0,
    auriculares: false,
  };
}

/** Sofía, la tutora: siempre igual, con su diadema de voz. */
export const ASPECTO_SOFIA: AspectoAvatar = {
  piel: '#C98E6B',
  sombra: '#AE7553',
  pelo: '#2B2320',
  peinado: 'melena',
  camisa: '#225495',
  mayor: false,
  gafas: false,
  bigote: false,
  auriculares: true,
};

/** Edad si el texto del caso la dice («Rosa Amaya, 58 años»). */
export const edadDelCaso = (texto: string | undefined) => {
  const m = /(\d{2,3})\s*años/i.exec(texto ?? '');
  return m ? Number(m[1]) : undefined;
};

const reducido = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function PeloAtras({ a }: { a: AspectoAvatar }) {
  const f = { fill: a.pelo };
  switch (a.peinado) {
    case 'largo':
      return <path {...f} d="M36 58C36 36 46 28 60 28s24 8 24 30l2 34c-8 4-16 2-20-2H54c-4 4-12 6-20 2z" />;
    case 'melena':
      return <path {...f} d="M37 60C36 38 46 29 60 29s24 9 23 31l1 16c-6 3-12 2-14-2H50c-2 4-8 5-14 2z" />;
    case 'rizado':
      return (
        <g {...f}>
          {[
            [42, 44, 10],
            [52, 34, 11],
            [66, 33, 11],
            [78, 43, 10],
            [36, 57, 9],
            [84, 57, 9],
            [37, 71, 8],
            [83, 71, 8],
          ].map(([cx, cy, r]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />
          ))}
        </g>
      );
    case 'recogido':
      return <circle {...f} cx="60" cy="25" r="9" />;
    default:
      return null;
  }
}

function PeloFrente({ a }: { a: AspectoAvatar }) {
  const f = { fill: a.pelo };
  switch (a.peinado) {
    case 'corto':
      return <path {...f} d="M40 56C40 38 50 31 60 31s20 7 20 25c-3-9-8-14-14-15-8 4-17 6-26 15z" />;
    case 'lado':
      return <path {...f} d="M40 56C39 39 49 31 61 31c11 0 20 8 19 24-2-9-6-14-10-15-8 0-18 3-26 6-2 3-3 6-4 10z" />;
    case 'rapado':
      return <path {...f} d="M41 50c1-12 9-17 19-17s18 5 19 17c-7-7-31-7-38 0z" />;
    case 'calvo':
      return (
        <g {...f}>
          <path d="M40 61c-1-8 1-13 4-15l1 13z" />
          <path d="M80 61c1-8-1-13-4-15l-1 13z" />
        </g>
      );
    case 'rizado':
      return (
        <g {...f}>
          <circle cx="48" cy="38" r="7" />
          <circle cx="60" cy="34" r="8" />
          <circle cx="72" cy="38" r="7" />
        </g>
      );
    default:
      // largo, melena y recogido: flequillo de lado.
      return <path {...f} d="M40 55c1-16 10-23 20-23s19 6 20 22c-6-7-13-12-20-13-6 4-13 8-20 14z" />;
  }
}

/**
 * Cara del personaje. `estado` la anima: `hablando` mueve la boca (con la amplitud real del
 * audio si `nivelVoz` la da; si no, un movimiento suave), `escuchando` hace latir el aro con
 * `nivel` (0 a 1, el micrófono), `pensando` mira arriba con tres puntos; en reposo parpadea.
 * Con «reducir movimiento» la cara queda quieta.
 */
export function AvatarPersonaje({
  nombre,
  etiqueta,
  rol = 'ciudadana',
  edad,
  semilla,
  aspecto,
  estado = 'reposo',
  nivel = 0,
  nivelVoz,
  size,
  className,
}: {
  nombre: string;
  /** Texto para el lector; por defecto «{nombre}, personaje de práctica». */
  etiqueta?: string;
  rol?: 'ciudadano' | 'ciudadana';
  edad?: number;
  /** Lo que decide el aspecto (por defecto, el nombre). */
  semilla?: string;
  /** Aspecto fijo (Sofía). */
  aspecto?: AspectoAvatar;
  estado?: EstadoAvatar;
  nivel?: number;
  /** Amplitud de lo que suena ahora (0 a ~0,5) o `null` si no se puede medir. */
  nivelVoz?: () => number | null;
  size?: number;
  className?: string;
}) {
  const a = aspecto ?? aspectoAvatar(semilla ?? nombre, rol, edad);
  const raiz = useRef<HTMLSpanElement>(null);
  // Parpadeo desfasado por personaje (no todos a la vez).
  const desfase = `${-(hashNombre(semilla ?? nombre) % 4000) / 1000}s`;

  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    if (estado !== 'hablando') {
      el.style.setProperty('--boca', '0');
      return;
    }
    if (reducido() || typeof requestAnimationFrame !== 'function') {
      el.style.setProperty('--boca', '0.5');
      return;
    }
    let id = 0;
    let actual = 0;
    let meta = 0;
    let cambio = 0;
    const paso = (t: number) => {
      const real = nivelVoz?.() ?? null;
      if (real !== null) meta = real < 0.015 ? 0 : Math.min(1, Math.sqrt(real) * 1.6);
      else if (t >= cambio) {
        // Sin medidor: abre y cierra a ritmo de sílabas, con alguna pausa.
        meta = Math.random() < 0.18 ? 0.05 : 0.3 + Math.random() * 0.7;
        cambio = t + 80 + Math.random() * 90;
      }
      actual += (meta - actual) * 0.35;
      el.style.setProperty('--boca', actual.toFixed(3));
      id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => {
      cancelAnimationFrame(id);
      el.style.setProperty('--boca', '0');
    };
  }, [estado, nivelVoz]);

  const style = {
    '--nivel': String(estado === 'escuchando' ? Math.max(0, Math.min(1, nivel)) : 0),
    '--desfase': desfase,
    ...(size ? { '--size': `${size}px` } : {}),
  } as CSSProperties;

  const ojos: ReactNode = (
    <g className="avp__mirada">
      <g className="avp__ojos">
        <ellipse cx="52" cy="56" rx="2.3" ry="2.7" />
        <ellipse cx="68" cy="56" rx="2.3" ry="2.7" />
      </g>
    </g>
  );

  return (
    <span
      ref={raiz}
      role="img"
      aria-label={etiqueta ?? `${nombre}, personaje de práctica`}
      className={cx('avp', className)}
      data-estado={estado}
      data-peinado={a.peinado}
      data-aspecto={`${a.piel}|${a.pelo}|${a.peinado}|${a.camisa}|${a.mayor ? 'mayor' : 'joven'}|${a.gafas ? 'gafas' : ''}|${a.bigote ? 'bigote' : ''}`}
      style={style}
    >
      <span className="avp__aro" aria-hidden="true" />
      <svg className="avp__svg" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
        <defs>
          <clipPath id={`avp-c-${hashNombre(semilla ?? nombre)}`}>
            <circle cx="60" cy="60" r="60" />
          </clipPath>
        </defs>
        <g clipPath={`url(#avp-c-${hashNombre(semilla ?? nombre)})`}>
          <circle className="avp__fondo" cx="60" cy="60" r="60" />
          <PeloAtras a={a} />
          <path fill={a.camisa} d="M18 124c3-24 20-36 42-36s39 12 42 36z" />
          <path className="avp__cuello-v" d="M52 89l8 9 8-9z" />
          <rect fill={a.sombra} x="53" y="70" width="14" height="19" rx="4" />
          <circle fill={a.piel} cx="41" cy="58" r="4" />
          <circle fill={a.piel} cx="79" cy="58" r="4" />
          <ellipse fill={a.piel} cx="60" cy="56" rx="19" ry="22" />
          <PeloFrente a={a} />
          <g className="avp__cejas" stroke={a.mayor ? '#8E846D' : a.pelo}>
            <path d="M48 50.5c2.2-1.4 5-1.5 7-.4" />
            <path d="M65 50.1c2-1.1 4.8-1 7 .4" />
          </g>
          {ojos}
          <circle className="avp__mejilla" cx="47" cy="64" r="3.2" />
          <circle className="avp__mejilla" cx="73" cy="64" r="3.2" />
          <path stroke={a.sombra} className="avp__nariz" d="M60 57v6.5c0 1-1 1.6-2.4 1.6" />
          {a.bigote ? <path fill={a.pelo} d="M52 68.2c3-2.6 5.6-2.8 8-1.4 2.4-1.4 5-1.2 8 1.4-3.2.6-5.6.2-8-.6-2.4.8-4.8 1.2-8 .6z" /> : null}
          <path className="avp__sonrisa" d="M54 69.5c3.5 3 8.5 3 12 0" />
          <ellipse className="avp__boca" cx="60" cy="70.5" rx="5" ry="4.2" />
          {a.gafas ? (
            <g className="avp__gafas">
              <circle cx="52" cy="56" r="5.6" />
              <circle cx="68" cy="56" r="5.6" />
              <path d="M57.6 56h4.8M46.4 55.2l-5-1.2M73.6 55.2l5-1.2" />
            </g>
          ) : null}
          {a.auriculares ? (
            <g className="avp__diadema">
              <path d="M38 55a22 22 0 0 1 44 0" />
              <rect x="34" y="51" width="7" height="12" rx="3.5" />
              <path d="M38 62c2 8 8 11 15 11" />
              <circle cx="54" cy="73" r="2.6" />
            </g>
          ) : null}
        </g>
      </svg>
      <span className="avp__piensa" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </span>
  );
}
