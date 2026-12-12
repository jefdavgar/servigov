import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { BadgeCheck, SearchX } from 'lucide-react';
import { ApiError } from '@servigov/contracts';
import { Button, TextField } from '@servigov/ui';
import { api } from '../../api';
import { LoadState } from '../../components/LoadState';
import { useDocTitle } from '../../components/PageHeader';
import { useLoad } from '../../lib/useLoad';
import { vigencia } from '../../lib/vigencia';

const longDate = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * `/verificar/:codigo`: página pública para que un tercero compruebe un certificado.
 * `/verificar` sin código muestra solo el formulario para escribirlo.
 */
export function VerifyPage() {
  useDocTitle('Verificar un certificado');
  const { codigo = '' } = useParams();
  const navigate = useNavigate();
  const [other, setOther] = useState('');
  const { data: res, error, loading, reload } = useLoad(async () => {
    if (!codigo) return { v: undefined };
    if (!api.verifyCertificate) throw new Error('La verificación no está disponible');
    try {
      return { v: await api.verifyCertificate(codigo) };
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return { v: null };
      throw e;
    }
  }, [codigo]);
  const data = res ? res.v : undefined;
  const empty = !codigo;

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
        {empty ? (
          <section className="verify__card" aria-labelledby="verify-title">
            <span className="verify__ok" aria-hidden="true">
              <BadgeCheck size={36} />
            </span>
            <h1 id="verify-title" className="sg-t-l">
              Verificar un certificado
            </h1>
            <p className="sg-muted">Escribe el código que aparece en el certificado, debajo de la fecha.</p>
          </section>
        ) : data === undefined ? (
          <LoadState loading={loading} error={error} onRetry={reload} level={1} />
        ) : data ? (
          <section className="verify__card" aria-labelledby="verify-title">
            <span className="verify__ok" aria-hidden="true">
              <BadgeCheck size={36} />
            </span>
            <h1 id="verify-title" className="sg-t-l">
              {vigencia(data).vigente ? 'Certificado válido' : 'Certificado vencido'}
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
                <dt>Vigencia</dt>
                <dd>{vigencia(data).texto}</dd>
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
          <TextField
            label={empty ? 'Código del certificado' : 'Verificar otro código'}
            value={other}
            onChange={(e) => setOther(e.target.value)}
            placeholder="SG-XXXX-XXXX"
            autoComplete="off"
            autoFocus={empty}
          />
          <Button type="submit" variant={empty ? 'primary' : 'secondary'} disabled={!other.trim()}>
            Verificar
          </Button>
        </form>
      </main>
    </div>
  );
}
