import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { MailWarning, RefreshCw, UserCog } from 'lucide-react';
import { WorkEmail } from '@servigov/contracts';
import { Avatar, Button, buttonClass, Card, TextField } from '@servigov/ui';
import { api } from '../../api';
import { AuthFrame } from '../../components/AuthFrame';
import { useDocTitle } from '../../components/PageHeader';
import { errorText } from '../../lib/useLoad';
import { useSession } from '../../session';

const OPTIONS = [
  { title: 'El código no llega', detail: 'Te enviamos uno nuevo', done: 'Te enviamos un código nuevo a tu correo.', icon: <MailWarning size={22} /> },
  { title: 'Mi invitación venció', detail: 'Le pedimos a tu líder que la reenvíe', done: 'Le pedimos a tu líder que te reenvíe la invitación.', icon: <RefreshCw size={22} /> },
  { title: 'Cambié de entidad o de correo', detail: 'Tu mesa de ayuda actualiza tu acceso', done: 'La mesa de ayuda de tu entidad recibió tu caso.', icon: <UserCog size={22} /> },
] as const;

/** M05 · ¿No puedes entrar? Solo «El código no llega» tiene servicio (reenvía el código). */
export function RecoverPage() {
  useDocTitle('¿No puedes entrar?');
  const { pendingEmail, setPendingEmail } = useSession();
  const [opt, setOpt] = useState(0);
  const [email, setEmail] = useState(pendingEmail ?? '');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const name = useId();
  const emailOk = WorkEmail.safeParse(email.trim()).success;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!emailOk || busy) {
      setError('Escribe el correo de tu entidad.');
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      if (opt === 0) {
        await api.authCode({ email: email.trim() });
        setPendingEmail(email.trim());
      }
      setSent(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame top={{ back: '/entrar', label: 'Ayuda para entrar' }}>
      <div className="auth-form">
        <h1 className="sg-t-l">¿No puedes entrar?</h1>
        <p className="sg-muted">Elige lo que te pasa y lo resolvemos.</p>
        {sent ? (
          <Card tone="win" className="recover-done" role="status">
            <b>Listo</b>
            <p className="sg-muted">{OPTIONS[opt]!.done}</p>
            <Link to={opt === 0 ? '/entrar/codigo' : '/entrar'} className={buttonClass({ variant: 'secondary', size: 'sm' })}>
              {opt === 0 ? 'Escribir el código' : 'Volver a entrar'}
            </Link>
          </Card>
        ) : (
          <form className="auth-form" onSubmit={submit} noValidate>
            <fieldset className="radio-cards">
              <legend className="sg-sr-only">¿Qué te pasa?</legend>
              {OPTIONS.map((o, i) => (
                <label key={o.title} className="radio-card">
                  <input type="radio" name={name} checked={opt === i} onChange={() => setOpt(i)} className="radio-card__input" />
                  <span className="tile-icon tile-icon--t" aria-hidden="true">
                    {o.icon}
                  </span>
                  <span className="radio-card__text">
                    <b>{o.title}</b>
                    <span className="sg-t-s sg-muted">{o.detail}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <TextField
              label="Correo de tu entidad"
              type="email"
              autoComplete="email"
              placeholder="nombre@entidad.gov.co"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={error}
            />
            <Button type="submit" block disabled={busy}>
              {busy ? 'Enviando…' : 'Enviar'}
            </Button>
          </form>
        )}
        <Card tone="ai" className="row-card">
          <Avatar name="Sofía" ai size={36} decorative />
          <p className="sg-t-s">Tu progreso queda guardado. Cuando vuelvas, sigues donde ibas.</p>
        </Card>
      </div>
    </AuthFrame>
  );
}
