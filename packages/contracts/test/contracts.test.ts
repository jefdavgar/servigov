import { describe, expect, it } from 'vitest';
import {
  AiEvaluation,
  AiFlag,
  ChatMessage,
  EXAMPLE_AI_EVALUATION,
  EXAMPLE_TRANSCRIPT,
  ReviewSubmitRequest,
  buildPath,
  canTransition,
  endpoints,
  findMissingEvidence,
  voiceAudioUrl,
  CertificateStatusResponse,
  AdminRoutesResponse,
} from '../src';

describe('AiEvaluation', () => {
  it('acepta el JSON de ejemplo de specs §7', () => {
    expect(AiEvaluation.safeParse(EXAMPLE_AI_EVALUATION).success).toBe(true);
  });

  it('rechaza puntaje fuera de rango, confianza > 1, criterio faltante y claves extra', () => {
    const [first, ...rest] = EXAMPLE_AI_EVALUATION.criterios;
    const casos: unknown[] = [
      { ...EXAMPLE_AI_EVALUATION, total: 140 },
      { ...EXAMPLE_AI_EVALUATION, confianza: 1.2 },
      { ...EXAMPLE_AI_EVALUATION, criterios: [...rest, { ...first, id: 'claridad' }] },
      { ...EXAMPLE_AI_EVALUATION, nota_final: 90 },
      { ...EXAMPLE_AI_EVALUATION, banderas: ['inventada'] },
    ];
    for (const c of casos) expect(AiEvaluation.safeParse(c).success).toBe(false);
  });

  it('acepta las banderas intento_manipulacion y evaluacion_invalida', () => {
    const e = { ...EXAMPLE_AI_EVALUATION, banderas: ['intento_manipulacion'] };
    expect(AiEvaluation.safeParse(e).success).toBe(true);
    expect(AiFlag.safeParse('evaluacion_invalida').success).toBe(true);
  });

  it('detecta evidencias que no están en la transcripción', () => {
    expect(findMissingEvidence(EXAMPLE_AI_EVALUATION, EXAMPLE_TRANSCRIPT)).toEqual([]);
    expect(findMissingEvidence(EXAMPLE_AI_EVALUATION, 'otra conversación')).toHaveLength(4);
  });
});

describe('estados e IA', () => {
  it('no permite saltarse la revisión humana', () => {
    expect(canTransition('propuesta_ia', 'validado')).toBe(false);
    expect(canTransition('en_revision', 'validado')).toBe(true);
  });

  it('exige isAi en Sofía y ciudadano', () => {
    const base = { id: 'm1', texto: 'Hola', creadoEn: '2026-12-12T10:00:00Z' };
    expect(ChatMessage.safeParse({ ...base, role: 'sofia', isAi: true }).success).toBe(true);
    expect(ChatMessage.safeParse({ ...base, role: 'ciudadano', isAi: false }).success).toBe(false);
    expect(ChatMessage.safeParse({ ...base, role: 'servidor', isAi: true }).success).toBe(false);
  });

  it('audioUrl acepta URL absoluta o ruta del mismo origen (respuesta hablada)', () => {
    const base = { id: 'm1', role: 'sofia', isAi: true, texto: 'Hola', creadoEn: '2026-12-12T10:00:00Z' };
    expect(voiceAudioUrl('a b')).toBe('/api/voice/audio/a%20b');
    expect(ChatMessage.safeParse({ ...base, audioUrl: voiceAudioUrl('abc') }).success).toBe(true);
    expect(ChatMessage.safeParse({ ...base, audioUrl: 'https://cdn.ejemplo.co/a.mp3' }).success).toBe(true);
    expect(ChatMessage.safeParse({ ...base, audioUrl: '//otro.sitio/a.mp3' }).success).toBe(false);
    expect(ChatMessage.safeParse({ ...base, audioUrl: 'audio.mp3' }).success).toBe(false);
  });

  it('ajustar exige motivo y puntajes', () => {
    expect(ReviewSubmitRequest.safeParse({ decision: 'confirma' }).success).toBe(true);
    expect(ReviewSubmitRequest.safeParse({ decision: 'ajusta' }).success).toBe(false);
    expect(
      ReviewSubmitRequest.safeParse({
        decision: 'ajusta',
        ajustes: [{ criterio: 'cierre', puntaje: 70 }],
        motivo: 'No confirmó la duda del ciudadano',
      }).success,
    ).toBe(true);
  });
});

describe('endpoints', () => {
  it('todas las rutas van bajo /api y arman parámetros', () => {
    for (const e of Object.values(endpoints)) expect(e.path.startsWith('/api/')).toBe(true);
    expect(buildPath(endpoints.submitReview.path, { attemptId: 'a 1' })).toBe('/api/reviews/a%201');
    expect(() => buildPath(endpoints.submitReview.path)).toThrow();
  });
});

describe('certificado: consultar sin emitir (aditivo)', () => {
  it('GET y POST comparten ruta; el estado admite certificado null con lo que falta', () => {
    expect(endpoints.certificateStatus.method).toBe('GET');
    expect(endpoints.certificateStatus.path).toBe(endpoints.issueCertificate.path);
    const ok = CertificateStatusResponse.safeParse({
      certificado: null,
      puedeSolicitar: false,
      unidadesPendientes: ['un-2'],
      razon: 'faltan_unidades_validadas',
    });
    expect(ok.success).toBe(true);
    expect(CertificateStatusResponse.safeParse({ certificado: null, puedeSolicitar: true }).success).toBe(false);
  });
});

describe('admin: rutas de la entidad (aditivo)', () => {
  it('GET /admin/routes lista las rutas con la misma forma de Route', () => {
    expect(endpoints.adminListRoutes).toMatchObject({ method: 'GET', path: '/api/admin/routes' });
    const ruta = { id: 'r-1', entityId: 'e-1', nombre: 'Nivel 1', canal: 'presencial', diagnosticoActivo: true, umbral: 70 };
    expect(AdminRoutesResponse.safeParse({ rutas: [ruta] }).success).toBe(true);
    expect(AdminRoutesResponse.safeParse({ rutas: [{ ...ruta, umbral: 120 }] }).success).toBe(false);
  });
});
