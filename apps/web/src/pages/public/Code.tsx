import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { MailCheck } from 'lucide-react';
import type { User } from '@servigov/contracts';
import { Button, CodeInput } from '@servigov/ui';
import { api } from '../../api';
import { activatePending } from '../../lib/activation';
import { AuthFrame } from '../../components/AuthFrame';
import { useDocTitle } from '../../components/PageHeader';
import { errorText } from '../../lib/useLoad';
import { useSession } from '../../session';

const RESEND_SECONDS = 45;

/** A dónde va cada persona al entrar. */
/** La bienvenida con Sofía (M06) es para servidores; mentoras y líderes van directo a su panel. */
export const homeFor = (u: User, primeraVez: boolean) =>
  u.rol === 'servidor' ? (primeraVez ? '/bienvenida' : '/app') : u.rol === 'mentora' ? '/admin/revision' : '/admin/servidores';

/** M04 / D01 paso 2 · Código de 6 dígitos. */
export function CodePage() {
  useDocTitle('Código de 6 dígitos');
  const session = useSession();
  const { signIn, setPendingEmail } = session;
  // Se fija al abrir: al entrar, la sesión borra el correo pendiente y no debe volver a /entrar.
  const [pendingEmail] = useState(session.pendingEmail);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(RESEND_SECONDS);
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    if (left <= 0) return;
    const t = window.setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [left]);

  if (!pendingEmail) return <Navigate to="/entrar" replace />;

  const verify = async (value: string) => {
    if (value.length !== 6 || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const res = await api.authVerify({ email: pendingEmail, codigo: value });
      const activated = await activatePending();
      signIn(activated ?? res.usuario);
      navigate(homeFor(res.usuario, res.primeraVez), { replace: true });
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void verify(code);
  };

  const resend = async () => {
    try {
      await api.authCode({ email: pendingEmail });
      setLeft(RESEND_SECONDS);
      setCode('');
      setError(undefined);
      setNotice('Te enviamos un código nuevo.');
    } catch (err) {
      setError(errorText(err));
    }
  };

  const missing = 6 - code.length;
  const mm = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;

  return (
    <AuthFrame top={{ back: '/entrar', label: 'Paso 2 de 2' }} desktopHint>
      <form className="auth-form" onSubmit={submit} noValidate>
        <button type="button" className="link-back auth-desk-only" onClick={() => { setPendingEmail(null); navigate('/entrar'); }}>
          Cambiar correo
        </button>
        <span className="tile-icon tile-icon--t tile-icon--lg" aria-hidden="true">
          <MailCheck size={30} />
        </span>
        <h1 className="sg-t-l">Revisa tu correo</h1>
        <p className="sg-muted">
          Te enviamos un código de 6 dígitos a <b className="text-strong">{pendingEmail}</b>. Vence en 10 minutos.
        </p>
        <CodeInput label="Escribe el código aquí" value={code} onChange={setCode} onComplete={(v) => void verify(v)} error={error} autoFocus />
        <p className="status-line" aria-live="polite">
          {notice || (missing === 0 ? 'Código completo' : `Faltan ${missing} dígitos`)}
        </p>
        <Button type="submit" block disabled={code.length !== 6 || busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </Button>
        <p className="sg-t-s sg-muted auth-center">
          ¿No llegó?{' '}
          {left > 0 ? (
            <>
              Reenviar en <b className="sg-num">{mm}</b>
            </>
          ) : (
            <button type="button" className="link-strong link-btn" onClick={() => void resend()}>
              Reenviar código
            </button>
          )}{' '}
          · Revisa la carpeta de correo no deseado.
        </p>
        <p className="sg-t-s auth-center">
          <Link to="/recuperar" className="link-strong">
            ¿No puedes entrar?
          </Link>
        </p>
      </form>
    </AuthFrame>
  );
}
