import { randomInt } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  endpoints,
  type Certificate,
  type CertificateNotReady,
  type CertificateResponse,
  type CertificateStatusResponse,
  type CertificateVerifyResponse,
  type User,
} from '@servigov/contracts';
import type { CertificateRow } from '@servigov/db';
import type { StoredEvent } from '../domain/analytics';
import { nextState } from '../domain/attempt';
import { certificateCode, certificateEligibility, certifiedUnits, lastValidator, normalizeCode, notReadyReason } from '../domain/certificate';
import type { AppDeps } from '../deps';
import type { Env } from '../env';
import { HttpError } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { copyToAnalytics, emitEvent, recordEvent } from '../services/eventos';
import { certificateMail } from '../services/mailer';
import { venceDesde, vigencia } from './programa';

/**
 * Certificado (specs §3 regla 5): solo con TODAS las obligatorias validadas por una persona.
 * Lleva un código verificable y quién validó cada unidad. La verificación es pública y solo
 * muestra nombre, ruta y entidad.
 */
export async function certificateRoutes(app: FastifyInstance, deps: AppDeps, env: Env) {
  const { repos } = deps;

  async function toContract(c: CertificateRow, titles: Map<string, string>): Promise<Certificate> {
    const people = new Map<string, string>();
    for (const id of new Set(c.unidades.map((u) => u.mentorId))) people.set(id, (await repos.getUser(id))?.nombre ?? 'Mentora');
    return {
      id: c.id,
      userId: c.userId,
      routeId: c.routeId,
      emitidoEn: c.emitidoEn.toISOString(),
      pdfUrl: c.pdfUrl,
      validadoPor: c.validadoPor,
      ...(c.codigo ? { codigo: c.codigo } : {}),
      ...vigencia(c, deps.now()),
      unidades: c.unidades.map((u) => ({
        unitId: u.unitId,
        titulo: titles.get(u.unitId) ?? u.unitId,
        attemptId: u.attemptId,
        validadoPor: { id: u.mentorId, nombre: people.get(u.mentorId)! },
        validadoEn: u.validadoEn,
      })),
    };
  }

  /** Ruta activa de la persona (404 si `routeId` no es la suya) y lo que hace falta para decidir. */
  async function routeState(user: User, routeId: string) {
    const active = await repos.activeEnrollment(user.id);
    if (!active || active.route.id !== routeId) throw new HttpError(404, 'ruta_no_encontrada', 'Esa ruta no es la tuya');
    const content = await repos.routeContent(routeId);
    // Títulos del catálogo: una unidad que salió de la ruta conserva su nombre en el certificado.
    const titles = new Map((await repos.listUnits()).map((u) => [u.id, u.titulo]));
    const summaries = (await repos.attemptSummaries([user.id])).get(user.id) ?? [];
    const practices = summaries.filter((s) => s.unitId !== null).map((s) => ({ unitId: s.unitId!, attempt: s.attempt, revision: s.revision }));
    const units = content.map((u) => ({ unitId: u.unidad.id, obligatoria: u.obligatoria }));
    return { route: active.route, titles, practices, units };
  }

  // Solo consulta: abrir la pantalla no emite el certificado ni registra `certificado_solicitado`.
  app.get(endpoints.certificateStatus.path, { preHandler: requireRole('servidor') }, async (req): Promise<CertificateStatusResponse> => {
    const user = currentUser(req);
    const { routeId } = req.params as { routeId: string };
    const { route, titles, practices, units } = await routeState(user, routeId);
    const existing = await repos.findCertificate(user.id, routeId);
    if (existing) return { certificado: await toContract(existing, titles), puedeSolicitar: false, unidadesPendientes: [], razon: null };
    const elig = certificateEligibility({ units, umbral: route.umbral, practices });
    return { certificado: null, puedeSolicitar: elig.ok, unidadesPendientes: elig.unidadesPendientes, razon: elig.ok ? null : notReadyReason(elig) };
  });

  app.post(endpoints.issueCertificate.path, { preHandler: requireRole('servidor') }, async (req, reply): Promise<CertificateResponse> => {
    const user = currentUser(req);
    const { routeId } = req.params as { routeId: string };
    const { route, titles, practices, units } = await routeState(user, routeId);

    const existing = await repos.findCertificate(user.id, routeId);
    if (existing) return { certificado: await toContract(existing, titles) };

    // La solicitud queda registrada: sube en la bandeja de la mentora (specs §3 regla 3).
    await emitEvent(deps, req.log, { userId: user.id, entityId: user.entityId, tipo: 'certificado_solicitado', payload: { routeId } });

    const elig = certificateEligibility({ units, umbral: route.umbral, practices });
    if (!elig.ok) {
      const razon = notReadyReason(elig);
      const body: CertificateNotReady = {
        error: {
          code: 'certificado_no_disponible',
          message:
            razon === 'faltan_unidades_validadas'
              ? `Faltan unidades obligatorias validadas por una persona: ${elig.unidadesPendientes.map((id) => titles.get(id) ?? id).join(', ')}`
              : 'Aún no tienes unidades validadas por una persona',
          details: { unidadesPendientes: elig.unidadesPendientes, razon },
        },
      };
      return reply.code(409).send(body);
    }

    const logradas = certifiedUnits({ units, umbral: route.umbral, practices });
    const validadoPor = lastValidator(logradas)!;
    const events: StoredEvent[] = [];
    const row = await repos.transaction(async (tx) => {
      const c = await repos.createCertificate(tx, {
        userId: user.id,
        routeId,
        validadoPor,
        codigo: certificateCode(randomInt),
        unidades: logradas,
        emitidoEn: deps.now(),
        venceEn: venceDesde(deps.now()),
      });
      // Los intentos que sustentan el certificado pasan a «certificado emitido».
      for (const u of logradas) await repos.setAttemptState(tx, u.attemptId, 'validado', nextState('validado', 'certificado_emitido'));
      events.push(
        await recordEvent(deps, tx, { userId: user.id, entityId: user.entityId, tipo: 'certificado_emitido', payload: { certificateId: c.id, routeId, validadoPor } }),
      );
      return c;
    });
    await copyToAnalytics(deps, req.log, events);
    try {
      await deps.mailer.send(certificateMail(user.email, user.nombre, route.nombre, row.codigo!, env.APP_URL));
    } catch (err) {
      req.log.warn({ err }, 'No salió el aviso de certificado');
    }
    reply.code(201);
    return { certificado: await toContract(row, titles) };
  });

  // Público: sin sesión y sin datos personales salvo nombre y ruta.
  app.get(endpoints.verifyCertificate.path, async (req): Promise<CertificateVerifyResponse> => {
    const { code } = req.params as { code: string };
    const r = await repos.certificateByCode(normalizeCode(code));
    if (!r) throw new HttpError(404, 'certificado_no_encontrado', 'No existe un certificado con ese código');
    return { valido: true, codigo: r.c.codigo!, nombre: r.nombre, ruta: r.ruta, entidad: r.entidad, emitidoEn: r.c.emitidoEn.toISOString(), ...vigencia(r.c, deps.now()) };
  });
}
