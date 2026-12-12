import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { FlaskConical, X } from 'lucide-react';
import { Button } from '@servigov/ui';
import { DEMO_ATTEMPTS, DEMO_CERT_CODE, DEMO_LOGINS, MOCK_LOGIN_CODE } from '../api/mock';
import { GESTION_LOGINS } from '../api/mock/programa-gestion';

/**
 * Barra de desarrollo (solo con el cliente simulado): datos de entrada de la demo,
 * atajos y «Reiniciar datos de prueba» (también Alt+Shift+R).
 */
export function DevBar({ onReset }: { onReset: () => void }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        onReset();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onReset]);

  return (
    <aside className="devbar" aria-label="Herramientas de demo">
      {open ? (
        <div className="devbar__panel">
          <div className="devbar__head">
            <b>Demo · datos ficticios</b>
            <button type="button" className="sg-iconbtn sg-iconbtn--plain" aria-label="Cerrar herramientas de demo" onClick={() => setOpen(false)}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <ul className="sg-t-s devbar__logins">
            {[...DEMO_LOGINS, ...GESTION_LOGINS].map((l) => (
              <li key={l.email}>
                {l.rol}: <code>{l.email}</code>
              </li>
            ))}
          </ul>
          <p className="sg-t-s">
            Código: <code>{MOCK_LOGIN_CODE}</code> (sirve para cualquier correo sembrado)
          </p>
          <nav className="devbar__links" aria-label="Atajos de demo">
            <Link to="/entrar">Entrar</Link>
            <Link to="/app">Mi ruta</Link>
            <Link to={`/app/devolucion/${DEMO_ATTEMPTS.validado}`}>Devolución validada</Link>
            <Link to="/bienvenida/diagnostico">Diagnóstico</Link>
            <Link to={`/verificar/${DEMO_CERT_CODE}`}>Verificar certificado</Link>
            <Link to="/admin/revision">Bandeja de la mentora</Link>
            <Link to="/admin/servidores">Servidores</Link>
            <Link to="/admin">Tablero del programa</Link>
            <Link to="/admin/reportes">Reportes</Link>
            <Link to="/admin/actividades">Actividades</Link>
          </nav>
          <Button variant="secondary" size="sm" onClick={onReset}>
            Reiniciar datos de prueba
          </Button>
          <p className="sg-t-s sg-muted">Atajo: Alt + Shift + R</p>
        </div>
      ) : (
        <button type="button" className="devbar__toggle" onClick={() => setOpen(true)} aria-label="Herramientas de demo">
          <FlaskConical size={18} aria-hidden="true" />
        </button>
      )}
    </aside>
  );
}
