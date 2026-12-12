import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { BellRing, ChevronLeft, Clock, Flag } from 'lucide-react';
import { SofiaAvatar, Badge, Button, Card, Dots, Segmented, Switch } from '@servigov/ui';
import { useDocTitle } from '../../components/PageHeader';
import { api } from '../../api';

type Time = 'manana' | 'mediodia' | 'tarde';
const TIMES: Array<{ value: Time; label: string }> = [
  { value: 'manana', label: 'Mañana' },
  { value: 'mediodia', label: 'Mediodía' },
  { value: 'tarde', label: 'Tarde' },
];

/** Preferencias de la bienvenida: sin endpoint todavía, se guardan en este navegador. */
const PREFS_KEY = 'sg.preferencias';

/**
 * M06 · Bienvenida con Sofía (3 pasos). Al terminar iría al diagnóstico (M07, paso 7);
 * mientras tanto lleva a la ruta.
 */
export function WelcomePage() {
  useDocTitle('Bienvenida con Sofía');
  const [i, setI] = useState(0);
  const [time, setTime] = useState<Time>('manana');
  const [notif, setNotif] = useState(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  const navigate = useNavigate();

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.focus();
  }, [i]);

  const finish = async () => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ horario: time, recordatorios: notif }));
    } catch {
      /* sin almacenamiento: no pasa nada */
    }
    // Si la ruta tiene diagnóstico, sigue el M07; si no (o falla), directo a la ruta.
    const conDiagnostico = await api.myRoute().then((r) => r.ruta.diagnosticoActivo, () => false);
    navigate(conDiagnostico ? '/bienvenida/diagnostico' : '/app');
  };

  return (
    <div className="welcome">
      <div className="welcome__top">
        {i > 0 ? (
          <button type="button" className="sg-iconbtn sg-iconbtn--plain" aria-label="Atrás" onClick={() => setI(i - 1)}>
            <ChevronLeft size={24} aria-hidden="true" />
          </button>
        ) : (
          <span className="auth-top__spacer" />
        )}
        <Link to="/app" className="link-muted">
          Saltar
        </Link>
      </div>
      <main id="contenido" className="welcome__body">
        {i === 0 ? (
          <section className="welcome__slide" aria-labelledby="w-title">
            <span className="welcome__sofia">
              <SofiaAvatar size={186} />
              <Badge tone="ai" className="welcome__badge">
                Tutora con IA
              </Badge>
            </span>
            <h1 id="w-title" ref={heading} tabIndex={-1} className="sg-t-l">
              Hola, soy Sofía
            </h1>
            <p className="sg-muted">
              Soy una tutora con inteligencia artificial. Te acompaño con clases cortas y prácticas con ciudadanos simulados. Mi voz
              también es generada con IA.
            </p>
          </section>
        ) : null}
        {i === 1 ? (
          <section className="welcome__slide" aria-labelledby="w-title">
            <span className="tile-icon tile-icon--t tile-icon--xl" aria-hidden="true">
              <Clock size={40} />
            </span>
            <h1 id="w-title" ref={heading} tabIndex={-1} className="sg-t-l">
              ¿Cuándo practicas?
            </h1>
            <p className="sg-muted">Una clase de 5 minutos al día mantiene tu racha. Te escribo a la hora que elijas.</p>
            <Segmented label="¿Cuándo practicas?" variant="chips" options={TIMES} value={time} onChange={setTime} />
          </section>
        ) : null}
        {i === 2 ? (
          <section className="welcome__slide" aria-labelledby="w-title">
            <span className="tile-icon tile-icon--g tile-icon--xl" aria-hidden="true">
              <Flag size={40} />
            </span>
            <h1 id="w-title" ref={heading} tabIndex={-1} className="sg-t-l">
              Tu primera meta
            </h1>
            <p className="sg-muted">Termina la unidad de Escucha activa y gana tu primer certificado para la hoja de vida.</p>
            <Card className="row-card welcome__notif">
              <span className="tile-icon tile-icon--t" aria-hidden="true">
                <BellRing size={22} />
              </span>
              <div className="grow">
                <b>Recordatorios</b>
                <p className="sg-t-s sg-muted">Un mensaje de Sofía al día</p>
              </div>
              <Switch label="Recordatorios" checked={notif} onChange={setNotif} />
            </Card>
            <p className="sg-t-s sg-muted">También puedes agregar Servigov a tu pantalla de inicio desde el menú del navegador.</p>
          </section>
        ) : null}
      </main>
      <div className="welcome__foot">
        <Dots count={3} index={i} />
        {i < 2 ? (
          <Button block onClick={() => setI(i + 1)}>
            Siguiente
          </Button>
        ) : (
          <Button variant="ok" block onClick={() => void finish()}>
            Seguir
          </Button>
        )}
      </div>
    </div>
  );
}
