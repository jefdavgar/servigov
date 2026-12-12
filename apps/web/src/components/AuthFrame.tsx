import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Award, ChevronLeft, Flame, MessagesSquare } from 'lucide-react';
import { SofiaAvatar, Brand, Card, Chip, cx } from '@servigov/ui';

export interface AuthFrameProps {
  /** Barra superior en teléfono (M03-M05): volver y nombre del paso. */
  top?: { back: string; label: string };
  /** El lema es el h1 de la pantalla (M02 / D01 paso 1). Si no, es un párrafo. */
  taglineIsTitle?: boolean;
  /** En teléfono se ve el encabezado con Sofía (solo M02). */
  mobileHero?: boolean;
  /** Tarjeta de Sofía al pie del formulario en computador (D01). */
  desktopHint?: boolean;
  children: ReactNode;
}

const Tagline = ({ as: Tag }: { as: 'h1' | 'p' }) => (
  <Tag className="auth-hero__title">
    Aprende fácil,
    <br />
    atiende mejor.
  </Tag>
);

/**
 * Marco de entrada: M02-M05 en teléfono y D01 en computador (lema con Sofía a la izquierda,
 * formulario a la derecha).
 */
export function AuthFrame({ top, taglineIsTitle = false, mobileHero = false, desktopHint = false, children }: AuthFrameProps) {
  return (
    <div className={cx('auth', mobileHero && 'auth--mobile-hero')}>
      <a className="sg-skip" href="#contenido">
        Saltar al contenido
      </a>
      <section className="auth-hero" aria-label="Servigov">
        <span className="glow glow--lime" aria-hidden="true" />
        <span className="glow glow--blue" aria-hidden="true" />
        <Link to="/" className="auth-hero__brand home-brand" aria-label="Servigov, inicio">
          <Brand />
        </Link>
        <div className="auth-hero__middle">
          <span className="auth-hero__sofia">
            <SofiaAvatar size={156} />
          </span>
          <Tagline as={taglineIsTitle ? 'h1' : 'p'} />
          <p className="auth-hero__lead auth-hero__lead--mobile">5 minutos al día con Sofía, tu tutora con IA, desde el celular.</p>
          <p className="auth-hero__lead auth-hero__lead--desk">
            Clases de 5 minutos con Sofía, tu tutora con IA, prácticas con ciudadanos simulados y certificados para tu hoja de vida.
          </p>
          <div className="auth-hero__chips">
            <Chip className="chip-glass" icon={<Flame size={16} />}>
              Racha diaria
            </Chip>
            <Chip className="chip-glass" icon={<MessagesSquare size={16} />}>
              Práctica tipo chat
            </Chip>
            <Chip className="chip-glass" icon={<Award size={16} />}>
              Certificados
            </Chip>
          </div>
        </div>
        <p className="auth-hero__foot sg-t-s">Para servidoras y servidores públicos del Distrito.</p>
      </section>
      <main id="contenido" className="auth-panel" tabIndex={-1}>
        <div className="auth-panel__inner">
          {top ? (
            <div className="auth-top">
              <Link to={top.back} className="sg-iconbtn sg-iconbtn--plain" aria-label="Volver">
                <ChevronLeft size={24} aria-hidden="true" />
              </Link>
              <span className="sg-t-s sg-muted">{top.label}</span>
              <span className="auth-top__spacer" />
            </div>
          ) : null}
          {children}
          {desktopHint ? (
            <Card tone="ai" className="auth-hint">
              <SofiaAvatar size={36} decorative />
              <p className="sg-t-s">¿Estás en el celular? Servigov funciona igual en el navegador del teléfono.</p>
            </Card>
          ) : null}
        </div>
        <p className="auth-panel__foot sg-t-s sg-muted">Para servidoras y servidores públicos del Distrito.</p>
      </main>
    </div>
  );
}
