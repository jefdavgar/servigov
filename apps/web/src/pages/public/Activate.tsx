import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ChevronLeft, MailOpen } from 'lucide-react';
import { WorkEmail, type Channel } from '@servigov/contracts';
import { Brand, Button, buttonClass, Card, Checkbox, Segmented, TextField } from '@servigov/ui';
import { api } from '../../api';
import { savePendingActivation } from '../../lib/activation';
import { useDocTitle } from '../../components/PageHeader';
import { CHANNEL_LABEL } from '../../lib/format';
import { errorText } from '../../lib/useLoad';
import { useSession } from '../../session';

const CHANNELS = (Object.keys(CHANNEL_LABEL) as Channel[]).map((value) => ({ value, label: CHANNEL_LABEL[value] }));

/**
 * M03 / D02 · Activar invitación. El enlace del correo trae `?email=` y `?entidad=`.
 * No hay endpoint para guardar nombre, canal y autorización (ver qa/cambios.md):
 * hoy solo se pide el código al correo.
 */
export function ActivatePage() {
  useDocTitle('Activar invitación');
  const [params] = useSearchParams();
  const invited = params.get('email') ?? '';
  const entity = params.get('entidad') ?? 'Tu entidad';
  const [email, setEmail] = useState(invited);
  const [name, setName] = useState('');
  const [channel, setChannel] = useState<Channel>('presencial');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const { setPendingEmail } = useSession();
  const navigate = useNavigate();

  const emailOk = WorkEmail.safeParse(email.trim()).success;
  const ready = emailOk && name.trim().length > 2 && consent;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await api.authCode({ email: email.trim() });
      // Se activa con la sesión, apenas valide el código (POST /me/activar).
      savePendingActivation({ nombre: name.trim(), canal: channel, autorizaDatos: true });
      setPendingEmail(email.trim());
      navigate('/entrar/codigo');
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <div className="activate">
      <a className="sg-skip" href="#contenido">
        Saltar al contenido
      </a>
      <span className="glow glow--teal" aria-hidden="true" />
      <span className="glow glow--blue" aria-hidden="true" />
      <div className="activate__card">
        <aside className="activate__aside">
          <Link to="/" className="home-brand home-brand--light" aria-label="Servigov, inicio">
            <Brand />
          </Link>
          <p className="activate__invite">{entity} te invitó a Servigov</p>
          <ol className="activate__steps">
            <li aria-current="step">
              <span className="activate__n">1</span>Tus datos
            </li>
            <li>
              <span className="activate__n">2</span>Código de tu correo
            </li>
            <li>
              <span className="activate__n">3</span>Conoce a Sofía
            </li>
          </ol>
          <p className="sg-t-s activate__note">Sofía es una tutora con IA. Tus resultados individuales solo los ves tú y tu líder.</p>
        </aside>
        <main id="contenido" className="activate__form" tabIndex={-1}>
          <div className="auth-top auth-mobile-only">
            <Link to="/entrar" className="sg-iconbtn sg-iconbtn--plain" aria-label="Volver">
              <ChevronLeft size={24} aria-hidden="true" />
            </Link>
            <span className="sg-t-s sg-muted">Activar cuenta</span>
            <span className="auth-top__spacer" />
          </div>
          <h1 className="sg-t-l activate__title">Activa tu cuenta</h1>
          <Card tone="sea" className="row-card auth-mobile-only">
            <span className="tile-icon tile-icon--t" aria-hidden="true">
              <MailOpen size={22} />
            </span>
            <div>
              <b>{entity} te invitó</b>
              <p className="sg-t-s sg-muted">Tu líder te dio acceso a Servigov. Completa tus datos.</p>
            </div>
          </Card>
          <form className="activate__fields" onSubmit={submit} noValidate>
            <div className="activate__grid">
              <TextField
                label="Correo"
                type="email"
                value={email}
                readOnly={Boolean(invited)}
                className={invited ? 'field-readonly' : undefined}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nombre@entidad.gov.co"
                autoComplete="email"
                error={error}
              />
              <TextField
                label="¿Cómo quieres que te llamemos?"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Tu nombre"
                autoComplete="given-name"
              />
              <TextField label="Entidad" value={entity} readOnly className="field-readonly auth-desk-only" />
            </div>
            <div className="sg-field">
              <span className="sg-field__label" aria-hidden="true">
                ¿Por dónde atiendes a la ciudadanía?
              </span>
              <Segmented label="¿Por dónde atiendes a la ciudadanía?" variant="chips" options={CHANNELS} value={channel} onChange={setChannel} />
            </div>
            <p className="sg-t-s sg-muted">Con esto Sofía elige casos parecidos a los que vives en tu puesto.</p>
            <Checkbox
              label="Autorizo el tratamiento de mis datos para fines de formación. Mis resultados individuales solo los ve mi líder y yo."
              checked={consent}
              onChange={setConsent}
            />
            <div className="activate__actions">
              <Button type="submit" disabled={!ready || busy}>
                {busy ? 'Enviando…' : 'Continuar'}
              </Button>
              <Link to="/entrar" className={buttonClass({ variant: 'secondary' })}>
                Ya tengo cuenta
              </Link>
            </div>
          </form>
        </main>
      </div>
    </div>
  );
}
