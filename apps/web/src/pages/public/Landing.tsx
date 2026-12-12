import { Link } from 'react-router';
import { Award, ChevronRight, GraduationCap, Link2, MessageSquareText, MessagesSquare, Mic, Plus, Route as RouteIcon } from 'lucide-react';
import { AiTag, SofiaAvatar, Brand, buttonClass, Card, Chip } from '@servigov/ui';
import { useDocTitle } from '../../components/PageHeader';

const FEATURES = [
  { icon: <RouteIcon size={26} />, tone: 'b', title: 'Ruta paso a paso', text: 'Unidades por competencia de Cuidadores de la Confianza. Un paso al día, con racha.' },
  { icon: <Mic size={26} />, tone: 'v', title: 'Clase en vivo', text: '3 minutos, uno a uno, con Sofía. Hablas o escribes y ella responde con voz.' },
  { icon: <MessagesSquare size={26} />, tone: 'b', title: 'Práctica real', text: 'Un caso con una ciudadana simulada y devolución por competencia.' },
  { icon: <Award size={26} />, tone: 'g', title: 'Certificados', text: 'Se ganan con hitos y se llevan a la hoja de vida con un clic.' },
] as const;

const TOUR = [
  { n: '2.1', label: 'Mi ruta', to: '/app' },
  { n: '2.2', label: 'Clase en vivo con Sofía', to: '/app/clase?modo=voz' },
  { n: '2.3', label: 'Practicar', to: '/app/practicar' },
  { n: '2.4', label: 'Práctica con ciudadana simulada', to: '/app/practica/l-8' },
  { n: '2.5', label: 'Devolución', to: '/app/devolucion/a-101' },
  { n: '2.6', label: 'Certificado', to: '/app/certificado' },
  { n: '2.7', label: 'Mi avance', to: '/app/avance' },
  { n: '3.1', label: 'Revisión humana', to: '/admin/revision' },
  { n: '3.2', label: 'Servidores y accesos', to: '/admin/servidores' },
  { n: '3.3', label: 'Tablero para entidades', to: '/admin' },
] as const;

const STACK = ['Claude API (tutora y ciudadana)', 'ElevenLabs (voz)', 'Croma · SUIT (trámites)', 'ClickHouse (tablero)', 'Google Cloud', 'Composio (conectores)'];

/** Portada (Main) con la sección «Llega al teléfono» (M01). */
export function LandingPage() {
  useDocTitle('Aprende fácil, atiende mejor');
  return (
    <div className="landing">
      <a className="sg-skip" href="#contenido">
        Saltar al contenido
      </a>
      <header className="landing__top">
        <Link to="/" className="home-brand" aria-label="Servigov, inicio">
          <Brand />
        </Link>
        <div className="landing__top-actions">
          <Chip className="landing__chip">Reto de empleabilidad · LatAm GovTech</Chip>
          <Link to="/academia" className="landing-academia">
            <GraduationCap size={18} aria-hidden="true" /> Academia
          </Link>
          <Link to="/entrar" className={buttonClass({ size: 'sm' })}>
            Entrar
          </Link>
        </div>
      </header>

      <main id="contenido" className="landing__main" tabIndex={-1}>
        <section className="sg-card sg-card--hero landing-hero" aria-labelledby="landing-title">
          <span className="glow glow--teal" aria-hidden="true" />
          <span className="glow glow--lime" aria-hidden="true" />
          <div className="landing-hero__text">
            <span className="badge-glass">Para servidores públicos que atienden a la ciudadanía</span>
            <h1 id="landing-title" className="landing-hero__title">
              Aprende fácil,
              <br />
              <span className="landing-hero__accent">atiende mejor.</span>
            </h1>
            <p className="landing-hero__lead">
              Servigov enseña atención a la ciudadanía como se aprende un idioma: una ruta paso a paso, clases en vivo de 3 minutos con
              una tutora de voz, práctica con ciudadanos simulados y certificados que llevas a tu hoja de vida.
            </p>
            <div className="landing-hero__actions">
              <Link to="/app/clase?modo=voz" className={buttonClass({ variant: 'secondary' })}>
                Ver una clase en vivo
              </Link>
              <Link to="/app" className={buttonClass({ variant: 'ghost' })}>
                Recorrer la ruta
              </Link>
            </div>
          </div>
          <figure className="landing-hero__sofia">
            <span className="ring">
              <SofiaAvatar size={176} decorative />
            </span>
            <figcaption className="landing-hero__say">
              <span className="wave" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
                <i />
                <i />
              </span>
              <span>
                <span className="landing-hero__who">
                  Sofía <AiTag />
                </span>
                «Hola, soy Sofía, tu tutora con IA. ¿Empezamos?»
              </span>
            </figcaption>
          </figure>
        </section>

        <section className="landing-features" aria-label="Qué trae Servigov">
          {FEATURES.map((f) => (
            <Card key={f.title} className="landing-feature">
              <span className={`tile-icon tile-icon--${f.tone} tile-icon--lg`} aria-hidden="true">
                {f.icon}
              </span>
              <h2 className={`sg-t-m landing-feature__title landing-feature__title--${f.tone}`}>{f.title}</h2>
              <p className="sg-t-s sg-muted">{f.text}</p>
            </Card>
          ))}
        </section>

        <section className="landing-phone" aria-labelledby="phone-title">
          <div className="landing-phone__intro">
            <p className="sg-eyebrow">En tu celular</p>
            <h2 id="phone-title" className="sg-t-l">
              Llega al teléfono
            </h2>
            <p className="sg-muted">Sofía te escribe una vez al día con tu clase corta. Abres el enlace y sigues donde ibas.</p>
          </div>
          <div className="landing-phone__demo">
            <div className="notif" aria-label="Ejemplo de mensaje de Sofía">
              <span className="notif__logo" aria-hidden="true">
                <MessageSquareText size={20} />
              </span>
              <span className="notif__body">
                <span className="notif__head">
                  <b>servigov · Sofía</b>
                  <span className="sg-t-s sg-muted">ahora</span>
                </span>
                <span>Hola Andrea, tu clase de hoy dura 5 minutos: nombrar la emoción del ciudadano. ¿Arrancamos?</span>
                <span className="notif__ai">
                  <AiTag /> Sofía es una tutora con IA
                </span>
              </span>
            </div>
            <Card className="install">
              <div className="install__row">
                <span className="tile-icon tile-icon--b" aria-hidden="true">
                  <Link2 size={22} />
                </span>
                <div>
                  <b>Se abre en el navegador</b>
                  <p className="sg-t-s sg-muted">Sin descargar ninguna app. Funciona con datos o wifi.</p>
                </div>
              </div>
              <div className="install__row install__row--sep">
                <span className="tile-icon tile-icon--g" aria-hidden="true">
                  <Plus size={22} />
                </span>
                <div>
                  <b>Agregar a la pantalla de inicio</b>
                  <p className="sg-t-s sg-muted">Queda como un ícono más, igual que tus otras apps.</p>
                </div>
              </div>
              <Link to="/entrar" className={buttonClass({ variant: 'secondary', block: true })}>
                Abrir Servigov
              </Link>
            </Card>
          </div>
        </section>

        <section className="landing-tour" aria-labelledby="tour-title">
          <div className="landing-tour__list">
            <h2 id="tour-title" className="sg-t-m">
              Recorre el prototipo
            </h2>
            <ul className="tour-grid">
              {TOUR.map((t) => (
                <li key={t.n}>
                  <Link to={t.to} className="tour-link">
                    <b className="sg-num tour-link__n">{t.n}</b>
                    <span className="tour-link__label">{t.label}</span>
                    <ChevronRight size={18} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="landing-tour__aside">
            <Card className="stack-card">
              <h3 className="sg-t-s">Con qué se construye</h3>
              <div className="chip-wrap">
                {STACK.map((s) => (
                  <Chip key={s}>{s}</Chip>
                ))}
              </div>
            </Card>
            <Card tone="ai" className="row-card">
              <SofiaAvatar size={40} decorative />
              <p className="sg-t-s">
                Sofía es una tutora con IA y lo dice al empezar. Se siente cercana, uno a uno, pero nunca se hace pasar por una persona.
              </p>
            </Card>
            <p className="sg-t-s sg-muted">
              Prototipo web: se usa desde el navegador, sin instalar nada. El contenido y los casos son de ejemplo; los define el equipo.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
