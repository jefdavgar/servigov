import { useState } from 'react';
import { Link } from 'react-router';
import { Award, Check, Flame, Sparkles, Star, X } from 'lucide-react';
import {
  SKILL_LABEL,
  SKILL_LEVEL_LABEL,
  type Badge as Insignia,
  type MyProgressResponse,
  type Repaso,
  type RepasoAnswerResponse,
  type SkillProgress,
} from '@servigov/contracts';
import { Badge, Card, Chip, ProgressBar, cx } from '@servigov/ui';
import { api } from '../api';
import { fechaCorta } from '../lib/fecha';
import { iniciarSesion } from '../lib/sesion';
import { isMissingEndpoint, errorText } from '../lib/useLoad';
import { CalificaSesion } from './CalificaSesion';

/*
 * Piezas del programa «Cuidadores de la Confianza» en la ruta y el avance: chips de nivel, XP y
 * racha; repaso de hoy; habilidad con su dominio; insignia. XP, racha y niveles miden práctica:
 * nunca son la nota (la nota es la que valida la mentora).
 */

/** Progreso del programa; si el endpoint no existe la pantalla sigue sin estas piezas. */
export async function cargarProgreso(): Promise<MyProgressResponse | null> {
  if (!api.myProgress) return null;
  try {
    return await api.myProgress();
  } catch (e) {
    if (isMissingEndpoint(e)) return null;
    throw e;
  }
}

export const nivelTexto = (n: number) => SKILL_LEVEL_LABEL[(Math.min(3, Math.max(1, n)) as 1 | 2 | 3)];

/** Chips de nivel general, XP y racha (una línea, sin frases). */
export function ProgresoChips({ p, className }: { p: MyProgressResponse; className?: string }) {
  const dias = p.racha.dias;
  return (
    <ul className={cx('prog-chips', className)} aria-label="Tu progreso">
      <li>
        <Chip icon={<Star size={16} />} className="prog-chip prog-chip--nivel">
          <span>Nivel {p.nivelGeneral.nivel}</span>
        </Chip>
      </li>
      <li>
        <Chip icon={<Sparkles size={16} />} className="prog-chip prog-chip--xp">
          <span className="sg-num">{p.xp} XP</span>
        </Chip>
      </li>
      <li>
        <Chip icon={<Flame size={16} />} className={cx('prog-chip prog-chip--racha', p.racha.hoyHecho && 'prog-chip--hoy')}>
          <span className="sg-num">
            {dias} {dias === 1 ? 'día' : 'días'}
          </span>
          <span className="sg-sr-only"> de racha{p.racha.hoyHecho ? ', hoy ya practicaste' : ', hoy te falta un paso'}</span>
        </Chip>
      </li>
    </ul>
  );
}

/** Barra hacia el siguiente nivel general. */
export function NivelBarra({ p }: { p: MyProgressResponse }) {
  const { xpNivel, xpSiguiente, nivel } = p.nivelGeneral;
  if (xpSiguiente === null) return <p className="sg-t-s sg-muted">Nivel máximo</p>;
  const pct = Math.round((100 * (p.xp - xpNivel)) / Math.max(1, xpSiguiente - xpNivel));
  return (
    <div className="stack-tight">
      <ProgressBar value={pct} label={`Hacia el nivel ${nivel + 1}`} hideLabel />
      <span className="sg-t-s sg-muted sg-num">
        {xpSiguiente - p.xp} XP para el nivel {nivel + 1}
      </span>
    </div>
  );
}

/** Tarjeta de racha (columna derecha de la ruta en computador). */
export function RachaCard({ p }: { p: MyProgressResponse }) {
  return (
    <Card tone="warn" className="racha-card">
      <Flame size={36} aria-hidden="true" className="racha-card__ico" />
      <div className="stack-tight">
        <b className="sg-num">Racha de {p.racha.dias} {p.racha.dias === 1 ? 'día' : 'días'}</b>
        <span className="sg-t-s">{p.racha.hoyHecho ? 'Hoy ya sumaste' : 'Hoy te falta un paso'}</span>
        <span className="sg-t-s sg-muted">Lunes a sábado · mejor: {p.racha.mejor}</span>
      </div>
    </Card>
  );
}

/** Insignia «Cuidador de la Confianza»: solo existe con el certificado validado por una persona. */
export function InsigniaCard({ insignia, compact = false }: { insignia: Insignia; compact?: boolean }) {
  return (
    <Card tone={insignia.vigente ? 'win' : 'default'} className={cx('badge-card', compact && 'badge-card--compact')}>
      <span className="badge-card__medal" aria-hidden="true">
        <Award size={compact ? 26 : 34} />
      </span>
      <div className="stack-tight">
        <b>{insignia.nombre}</b>
        <span className="sg-t-s">{insignia.vigente ? `Vigente hasta ${fechaCorta(insignia.venceEn)}` : `Venció el ${fechaCorta(insignia.venceEn)}`}</span>
        {compact ? null : (
          <Link to="/app/certificado" className="link-strong">
            Ver certificado
          </Link>
        )}
      </div>
    </Card>
  );
}

/** Encabezado de una habilidad: nivel y barra de dominio del nivel. */
export function HabilidadHead({ s, id }: { s: SkillProgress; id?: string }) {
  return (
    <div className="skill-head">
      <div className="skill-head__row">
        <h2 id={id} className="sg-t-m skill-head__title">
          {SKILL_LABEL[s.habilidad]}
        </h2>
        <Badge tone={s.completa ? 'ok' : 'now'}>{s.completa ? 'Completa' : nivelTexto(s.nivel)}</Badge>
      </div>
      <ProgressBar value={s.dominio} label={`Dominio de ${SKILL_LABEL[s.habilidad]}, nivel ${nivelTexto(s.nivel)}`} hideLabel tone={s.completa ? 'ok' : 'blue'} />
      <span className="sg-t-s sg-muted sg-num">
        {s.dominio} % · {s.unidadesLogradas} de {s.unidadesNivel}
      </span>
    </div>
  );
}

/** «Repaso de hoy»: preguntas de un toque; al terminar, aciertos, XP y racha. */
export function RepasoHoy({ repaso, onHecho }: { repaso: Repaso; onHecho: (r: RepasoAnswerResponse) => void }) {
  const [respuestas, setRespuestas] = useState<Array<{ preguntaId: string; opcion: number }>>([]);
  const [res, setRes] = useState<RepasoAnswerResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = repaso.preguntas.length;
  const i = respuestas.length;
  const q = repaso.preguntas[Math.min(i, total - 1)]!;

  const enviar = async (todas: typeof respuestas) => {
    if (!api.answerRepaso) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.answerRepaso(repaso.id, { respuestas: todas });
      setRes(r);
      onHecho(r);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const elegir = (opcion: number) => {
    if (busy || res) return;
    if (i === 0) iniciarSesion('repaso', repaso.id);
    const todas = [...respuestas, { preguntaId: q.id, opcion }];
    setRespuestas(todas);
    if (todas.length === total) void enviar(todas);
  };

  return (
    <section className="repaso" aria-label={`Repaso de hoy: ${repaso.titulo}`}>
      <div className="repaso__head">
        <p className="sg-eyebrow">Repaso de hoy · {repaso.duracionMin} min</p>
        <span className="sg-t-s sg-muted sg-num">{res ? `${res.aciertos} de ${res.total}` : `${Math.min(i + 1, total)} de ${total}`}</span>
      </div>
      <h2 id={`repaso-${repaso.id}`} className="sg-t-m repaso__title">
        {repaso.titulo}
      </h2>
      {res ? (
        <>
          <ul className="repaso__result">
            {repaso.preguntas.map((p) => {
              const mia = respuestas.find((r) => r.preguntaId === p.id)?.opcion;
              const ok = res.correctas.find((c) => c.preguntaId === p.id)?.opcion;
              const bien = mia === ok;
              return (
                <li key={p.id} className={bien ? 'is-ok' : 'is-no'}>
                  {bien ? <Check size={18} aria-label="Bien" /> : <X size={18} aria-label="Para repasar" />}
                  <span>{ok !== undefined ? p.opciones[ok] : p.enunciado}</span>
                </li>
              );
            })}
          </ul>
          <div className="chip-wrap" role="status">
            <Chip icon={<Sparkles size={16} />}>+{res.xpGanada} XP</Chip>
            <Chip icon={<Flame size={16} />}>
              {res.racha.dias} {res.racha.dias === 1 ? 'día' : 'días'}
            </Chip>
          </div>
          <CalificaSesion tipo="repaso" />
        </>
      ) : (
        <>
          <p className="repaso__q" aria-live="polite">
            {q.enunciado}
          </p>
          <div className="repaso__opts" role="group" aria-label="Opciones">
            {q.opciones.map((o, k) => (
              <button key={`${q.id}-${k}`} type="button" className="opt" onClick={() => elegir(k)} disabled={busy}>
                {o}
              </button>
            ))}
          </div>
          {busy ? (
            <p className="sg-t-s sg-muted" role="status">
              Revisando…
            </p>
          ) : null}
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

/** Aplica el resultado del repaso al progreso que ya está en pantalla. */
/** La tarjeta del repaso sigue en pantalla con su resultado hasta recargar. */
export const conRepaso = (p: MyProgressResponse, r: RepasoAnswerResponse): MyProgressResponse => ({
  ...p,
  xp: p.xp + r.xpGanada,
  racha: r.racha,
});
