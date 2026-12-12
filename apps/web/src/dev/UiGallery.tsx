import { useState } from 'react';
import {
  AiTag,
  Avatar,
  Badge,
  Bubble,
  Button,
  Card,
  Chip,
  CodeInput,
  DesktopShell,
  MobileShell,
  ProgressBar,
  SofiaAvatar,
  TextField,
  tokens,
  type NavItem,
} from '@servigov/ui';

/** Galería de componentes (solo desarrollo): /_ui */
const DEMO_NAV: NavItem[] = [
  { href: '#ruta', label: 'Mi ruta', active: true },
  { href: '#practicar', label: 'Practicar' },
  { href: '#certificado', label: 'Certificado' },
  { href: '#avance', label: 'Mi avance' },
];

const SWATCHES = Object.entries(tokens).filter(([, v]) => v.startsWith('#'));

export default function UiGallery() {
  const [code, setCode] = useState('');
  const [chip, setChip] = useState('voz');

  return (
    <main id="contenido" className="gallery">
      <header className="gallery__head">
        <p className="sg-eyebrow">Solo desarrollo · DS-Tokens y DS-Componentes</p>
        <h1 className="sg-t-xl">Componentes de Servigov</h1>
      </header>

      <section aria-labelledby="g-color">
        <h2 id="g-color" className="sg-t-m">Color</h2>
        <div className="gallery__swatches">
          {SWATCHES.map(([name, value]) => (
            <div key={name} className="gallery__swatch" style={{ background: value }}>
              <span>
                {name} {value}
              </span>
            </div>
          ))}
        </div>
        <div className="gallery__row">
          {['hero', 'cta', 'ok', 'tutor', 'progress', 'sea'].map((g) => (
            <div key={g} className="gallery__grad" style={{ background: `var(--${g})` }}>
              <span>--{g}</span>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="g-tipo">
        <h2 id="g-tipo" className="sg-t-m">Tipografía</h2>
        <p className="sg-t-xl">Aprende fácil</p>
        <p className="sg-t-l">Atiende mejor</p>
        <p className="sg-t-m">Clase en vivo con Sofía</p>
        <p>Inter 15 · texto de lectura, siempre en lenguaje claro.</p>
        <p className="sg-t-xs sg-muted">Inter 11 · etiquetas</p>
      </section>

      <section aria-labelledby="g-btn">
        <h2 id="g-btn" className="sg-t-m">Botones</h2>
        <div className="gallery__row">
          <Button>Entrar a la clase</Button>
          <Button variant="ok">Reclamar certificado</Button>
          <Button variant="secondary">Prefiero escribir</Button>
          <Button size="sm">Pequeño 44 px</Button>
          <Button disabled>Deshabilitado</Button>
        </div>
        <Card tone="hero" className="gallery__row">
          <Button variant="ghost">Ghost sobre degradado</Button>
        </Card>
      </section>

      <section aria-labelledby="g-estados">
        <h2 id="g-estados" className="sg-t-m">Estados, chips e IA</h2>
        <div className="gallery__row">
          <Badge tone="ok">Logrado</Badge>
          <Badge tone="now">Ahora</Badge>
          <Badge tone="ask">Pendiente</Badge>
          <Badge tone="ai">Tutora con IA</Badge>
          <Badge tone="lock">Bloqueado</Badge>
          <AiTag />
        </div>
        <div className="gallery__row">
          {['voz', 'chat'].map((c) => (
            <Chip key={c} selected={chip === c} onClick={() => setChip(c)}>
              {c === 'voz' ? 'Por voz' : 'Por chat'}
            </Chip>
          ))}
          <Chip>Escucha activa</Chip>
        </div>
        <div className="gallery__row">
          <Avatar name="Andrea Rincón" />
          <SofiaAvatar size={56} />
          <Avatar name="Don Julio" ai />
        </div>
      </section>

      <section aria-labelledby="g-tarjetas">
        <h2 id="g-tarjetas" className="sg-t-m">Tarjetas y progreso</h2>
        <div className="gallery__grid">
          <Card tone="hero" as="article">
            <h3 className="sg-t-m">Hola, Andrea</h3>
            <p>Hoy: nombrar la emoción</p>
          </Card>
          <Card as="article">
            <ProgressBar value={62} label="Avance de la ruta" />
          </Card>
          <Card tone="ai" as="article">
            <ProgressBar value={40} label="Clase con Sofía" tone="blue" />
          </Card>
          <Card tone="win">Logrado</Card>
          <Card tone="warn">Te pide atención</Card>
          <Card tone="sea">Superficie suave</Card>
        </div>
      </section>

      <section aria-labelledby="g-form">
        <h2 id="g-form" className="sg-t-m">Formularios</h2>
        <div className="gallery__grid">
          <TextField label="Correo de trabajo" type="email" placeholder="nombre@entidad.gov.co" hint="Te enviamos un código." />
          <TextField label="Nombre" defaultValue="" error="Escribe tu nombre" />
          <CodeInput value={code} onChange={setCode} />
        </div>
      </section>

      <section aria-labelledby="g-chat">
        <h2 id="g-chat" className="sg-t-m">Conversación</h2>
        <div className="gallery__chat">
          <Bubble from="ai" author="Doña Rosa · ciudadana simulada" meta="0:12">
            ¿Y me lo pueden dar hoy?
          </Bubble>
          <Bubble from="own" meta="0:20">
            Déjeme confirmar antes de prometerle una hora.
          </Bubble>
          <Bubble from="ai" author="Sofía" meta="0:31">
            Bien: no prometiste algo que no sabes.
          </Bubble>
        </div>
      </section>

      <section aria-labelledby="g-shell">
        <h2 id="g-shell" className="sg-t-m">Shells (en la app se eligen solo por ancho)</h2>
        <div className="gallery__shells">
          <div className="gallery__frame gallery__frame--phone">
            <MobileShell nav={DEMO_NAV} navLabel="Demo teléfono" top={<strong>MobileShell</strong>}>
              <p>Barra inferior ≤ 767 px.</p>
            </MobileShell>
          </div>
          <div className="gallery__frame gallery__frame--desk">
            <DesktopShell nav={DEMO_NAV} navLabel="Demo computador" top={<strong>DesktopShell</strong>}>
              <p>Barra lateral ≥ 768 px.</p>
            </DesktopShell>
          </div>
        </div>
      </section>
    </main>
  );
}
