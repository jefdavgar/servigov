import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { BadgeCheck, SearchX } from 'lucide-react';
import { ApiError } from '@servigov/contracts';
import { Button, TextField } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { useDocTitle } from '../../components/PageHeader';
import { useLoad } from '../../lib/useLoad';

const longDate = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });

/** `/verificar/:codigo`: página pública para que un tercero compruebe un certificado. */
export function VerifyPage() {
  useDocTitle('Verificar un certificado');
  const { codigo = '' } = useParams();
  const navigate = useNavigate();
  const [other, setOther] = useState('');
  const { data: res, error, loading, reload } = useLoad(async () => {
    if (!api.verifyCertificate) throw new Error('La verificación no está disponible');
    try {
      return { v: await api.verifyCertificate(codigo) };
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return { v: null };
      throw e;
    }
  }, [codigo]);
  const data = res ? res.v : undefined;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const c = other.trim().toUpperCase();
    if (c) navigate(`/verificar/${encodeURIComponent(c)}`);
  };

  return (
    <div className="verify">
      <header className="verify__top">
        <Link to="/" className="home-brand" aria-label="Servigov, inicio">
          Servigov
        </Link>
      </header>
      <main id="contenido" className="verify__body">
        {data === undefined ? (
          <LoadState loading={loading} error={error} onRetry={reload} />
        ) : data ? (
          <section className="verify__card" aria-labelledby="verify-title">
            <span className="verify__ok" aria-hidden="true">
              <BadgeCheck size={36} />
            </span>
            <h1 id="verify-title" className="sg-t-l">
              Certificado válido
            </h1>
            <dl className="verify__facts">
              <div>
                <dt>Otorgado a</dt>
                <dd>{data.nombre}</dd>
              </div>
              <div>
                <dt>Ruta</dt>
                <dd>{data.ruta}</dd>
              </div>
              <div>
                <dt>Emite</dt>
                <dd>{data.entidad}</dd>
              </div>
              <div>
                <dt>Fecha</dt>
                <dd>{longDate(data.emitidoEn)}</dd>
              </div>
              <div>
                <dt>Código</dt>
                <dd className="sg-num">{data.codigo}</dd>
              </div>
            </dl>
            <p className="sg-t-s sg-muted">Cada práctica de este certificado la validó una persona. La IA propone, no certifica.</p>
          </section>
        ) : (
          <section className="verify__card" aria-labelledby="verify-title">
            <span className="verify__no" aria-hidden="true">
              <SearchX size={36} />
            </span>
            <h1 id="verify-title" className="sg-t-l">
              No encontramos ese certificado
            </h1>
            <p className="sg-muted">
              Revisa el código <b className="sg-num">{codigo}</b>. Lo encuentras en el certificado, debajo de la fecha.
            </p>
          </section>
        )}
        <form className="verify__form" onSubmit={submit}>
          <TextField label="Verificar otro código" value={other} onChange={(e) => setOther(e.target.value)} placeholder="SG-XXXX-XXXX" autoComplete="off" />
          <Button type="submit" variant="secondary" disabled={!other.trim()}>
            Verificar
          </Button>
        </form>
      </main>
    </div>
  );
}
