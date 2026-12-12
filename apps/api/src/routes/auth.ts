import type { FastifyInstance } from 'fastify';
import {
  AuthCodeRequest,
  AuthVerifyRequest,
  endpoints,
  type AuthCodeResponse,
  type AuthLogoutResponse,
  type AuthMeResponse,
  type AuthVerifyResponse,
} from '@servigov/contracts';
import {
  canIssueNewCode,
  checkLoginCode,
  CODE_TTL_MS,
  generateLoginCode,
  hashLoginCode,
  MAX_CODE_ATTEMPTS,
  type CodeCheck,
} from '../domain/login-code';
import type { AppDeps } from '../deps';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { emitEvent } from '../services/eventos';
import { loginCodeMail } from '../services/mailer';

const CODE_ERRORS: Record<Exclude<CodeCheck, 'ok'>, [number, string, string]> = {
  incorrecto: [400, 'codigo_incorrecto', 'El código no coincide'],
  vencido: [400, 'codigo_vencido', 'El código venció; pide uno nuevo'],
  usado: [400, 'codigo_usado', 'Ese código ya se usó; pide uno nuevo'],
  bloqueado: [429, 'demasiados_intentos', 'Demasiados intentos; pide un código nuevo'],
};
const codeError = (kind: Exclude<CodeCheck, 'ok'>, details?: unknown) => {
  const [status, code, message] = CODE_ERRORS[kind];
  return new HttpError(status, code, message, details);
};

/** Dominio de las cuentas ficticias del seed: el único al que aplica `DEMO_CODIGO`. */
export const DEMO_DOMINIO = '@tramites.example';

export async function authRoutes(app: FastifyInstance, deps: AppDeps, secret: string, demoCodigo?: string) {
  const { repos } = deps;

  app.post(endpoints.authCode.path, async (req): Promise<AuthCodeResponse> => {
    const { email } = parseInput(AuthCodeRequest, req.body);
    const now = deps.now();
    let venceEn = new Date(now.getTime() + CODE_TTL_MS);
    const user = await repos.findUserByEmail(email);
    if (user) {
      const last = await repos.latestLoginCode(user.id);
      if (canIssueNewCode(last, now)) {
        const code = demoCodigo && user.email.endsWith(DEMO_DOMINIO) ? demoCodigo : generateLoginCode();
        await repos.createLoginCode(user.id, hashLoginCode(code, user.id, secret), venceEn, now);
        // El Mensajero no lanza; si aun así falla, la respuesta no cambia (no revela si el correo existe).
        await deps.mailer.send(loginCodeMail(user.email, user.nombre, code)).catch((err: unknown) => {
          req.log.error({ err }, 'No salió el código de acceso');
          return false;
        });
        await emitEvent(deps, req.log, { userId: user.id, entityId: user.entityId, tipo: 'codigo_pedido' });
      } else if (last) {
        venceEn = last.venceEn;
      }
    }
    // Misma respuesta exista o no el correo.
    return { enviado: true, venceEn: venceEn.toISOString() };
  });

  app.post(endpoints.authVerify.path, async (req, reply): Promise<AuthVerifyResponse> => {
    const { email, codigo } = parseInput(AuthVerifyRequest, req.body);
    const now = deps.now();
    const user = await repos.findUserByEmail(email);
    const record = user ? await repos.latestLoginCode(user.id) : null;
    const result = user ? checkLoginCode({ record, code: codigo, userId: user.id, secret, now }) : 'incorrecto';
    if (result === 'incorrecto' && record && !record.usadoEn) {
      const intentos = await repos.registerFailedCode(record.id);
      if (intentos >= MAX_CODE_ATTEMPTS) throw codeError('bloqueado');
      throw codeError('incorrecto', { intentosRestantes: MAX_CODE_ATTEMPTS - intentos });
    }
    if (result !== 'ok' || !user || !record) throw codeError(result === 'ok' ? 'incorrecto' : result);
    // Consumo atómico: si dos peticiones llegan a la vez, solo una entra.
    if (!(await repos.consumeLoginCode(record.id, now))) throw codeError('usado');
    const primeraVez = await repos.markLogin(user.id, now);
    await emitEvent(deps, req.log, { userId: user.id, entityId: user.entityId, tipo: 'codigo_verificado', payload: { primeraVez } });
    reply.startSession(user.id);
    const { ultimoIngresoEn: _omit, ...usuario } = user;
    const access = await repos.userAccess(user.id);
    return { usuario, primeraVez, cuentaActivada: Boolean(access?.datosAutorizadosEn) };
  });

  app.get(endpoints.authMe.path, { preHandler: requireRole() }, async (req): Promise<AuthMeResponse> => {
    const usuario = currentUser(req);
    const access = await repos.userAccess(usuario.id);
    return { usuario, cuentaActivada: Boolean(access?.datosAutorizadosEn) };
  });

  app.post(endpoints.authLogout.path, async (_req, reply): Promise<AuthLogoutResponse> => {
    reply.endSession();
    return { ok: true };
  });
}
