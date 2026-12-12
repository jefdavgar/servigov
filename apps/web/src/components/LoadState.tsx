import type { ApiError } from '@servigov/contracts';
import { Button, Card } from '@servigov/ui';

/** Estado de carga o error de una pantalla (M24: sin conexión, vacíos y errores). */
export function LoadState({ loading, error, onRetry }: { loading: boolean; error: ApiError | null; onRetry?: () => void }) {
  if (loading) {
    return (
      <p className="load-state sg-muted" role="status" aria-live="polite">
        Cargando…
      </p>
    );
  }
  if (!error) return null;
  return (
    <Card tone="warn" className="load-state" role="alert">
      <p>{error.message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Intentar de nuevo
        </Button>
      ) : null}
    </Card>
  );
}
