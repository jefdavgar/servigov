import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { WorkEmail } from '@servigov/contracts';
import { Button, buttonClass, TextField } from '@servigov/ui';
import { api } from '../../api';
import { AuthFrame } from '../../components/AuthFrame';
import { useDocTitle } from '../../components/PageHeader';
import { errorText } from '../../lib/useLoad';
import { useSession } from '../../session';

/** M02 / D01 paso 1 · Entrar con el correo, sin contraseña. */
export function LoginPage() {
  useDocTitle('Entrar con tu correo');
  const { pendingEmail, setPendingEmail } = useSession();
  const [email, setEmail] = useState(pendingEmail ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const navigate = useNavigate();
  const ok = WorkEmail.safeParse(email.trim()).success;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await api.authCode({ email: email.trim() });
      setPendingEmail(email.trim());
      navigate('/entrar/codigo');
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <AuthFrame taglineIsTitle mobileHero desktopHint>
      <form className="auth-form" onSubmit={submit} noValidate>
        <div className="auth-form__head">
          <h2 className="sg-t-l">Entra a Servigov</h2>
          <p className="sg-muted">Usa el correo de tu entidad. Te enviamos un código; no necesitas contraseña.</p>
        </div>
        <TextField
          label="Correo de tu entidad"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="nombre@entidad.gov.co"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          hint={`${ok ? 'Te enviaremos un código de 6 dígitos.' : 'Usa el correo de tu entidad.'} Sin contraseñas.`}
          error={error}
        />
        <Button type="submit" block disabled={!ok || busy}>
          {busy ? 'Enviando…' : 'Recibir mi código'}
        </Button>
        <div className="auth-or" aria-hidden="true">
          <span />o<span />
        </div>
        <div className="auth-links">
          <Link to="/activar" className={buttonClass({ variant: 'secondary', block: true })}>
            Tengo una invitación
          </Link>
          <Link to="/recuperar" className="link-strong">
            ¿No puedes entrar?
          </Link>
        </div>
      </form>
    </AuthFrame>
  );
}
