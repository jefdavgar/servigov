import { useCallback, useState } from 'react';
import { Outlet, useNavigate } from 'react-router';
import { OfflineBanner, Toast } from '@servigov/ui';
import { apiMode } from './api';
import { resetMockData } from './api/mock';
import { DevBar } from './dev/DevBar';
import { SessionProvider, useSession } from './session';

const showDevBar = apiMode === 'mock' && import.meta.env.DEV && import.meta.env.MODE !== 'test';

function RootInner() {
  const [resetKey, setResetKey] = useState(0);
  const [toast, setToast] = useState(false);
  const { signOut, setPendingEmail } = useSession();
  const navigate = useNavigate();

  const reset = useCallback(() => {
    resetMockData();
    signOut();
    setPendingEmail(null);
    setResetKey((k) => k + 1);
    setToast(true);
    window.setTimeout(() => setToast(false), 2500);
    navigate('/');
  }, [navigate, setPendingEmail, signOut]);

  return (
    <>
      {/* M24: banda «Sin conexión» con navigator.onLine; no promete envío automático (no hay cola). */}
      <OfflineBanner />
      <Outlet key={resetKey} />
      {showDevBar ? (
        <>
          <DevBar onReset={reset} />
          <Toast open={toast}>Datos de prueba reiniciados.</Toast>
        </>
      ) : null}
    </>
  );
}

/** Raíz de todas las rutas: sesión y, con el cliente simulado, la barra de demo. */
export function Root() {
  return (
    <SessionProvider>
      <RootInner />
    </SessionProvider>
  );
}
