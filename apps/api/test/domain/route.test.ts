import { describe, expect, it } from 'vitest';
import { MyRouteResponse, type Lesson } from '@servigov/contracts';
import { buildMyRoute, type RouteUnitContent } from '../../src/domain/route';
import { attempt, review } from './fixtures';

const route = { id: 'r1', entityId: 'e1', nombre: 'Ruta', canal: 'presencial' as const, diagnosticoActivo: true, umbral: 70 };
const lesson = (id: string, unitId: string, tipo: Lesson['tipo'], caseId?: string): Lesson => ({
  id,
  unitId,
  tipo,
  titulo: id,
  contenido: caseId ? { caseId } : {},
});
const unit = (n: number, obligatoria: boolean): RouteUnitContent => ({
  unidad: { id: `u${n}`, titulo: `Unidad ${n}`, criterioPrincipal: 'empatia', orden: n },
  orden: n,
  obligatoria,
  lecciones: [lesson(`l${n}v`, `u${n}`, 'video'), lesson(`l${n}p`, `u${n}`, 'practica', `c${n}`)],
  casos: [{ id: `c${n}`, unitId: `u${n}`, titulo: 'Caso', personaSimulada: 'p', situacion: 's', objetivo: 'o', vozId: null }],
});
const units = [unit(1, true), unit(2, true), unit(3, false)];

describe('buildMyRoute', () => {
  it('ruta nueva: primera lección es el paso principal; lo demás bloqueado; avance 0', () => {
    const r = MyRouteResponse.parse(
      buildMyRoute({ route, units, unidadesSaltadas: [], leccionesHechas: new Set(), practices: [] }),
    );
    expect(r.unidades.map((u) => u.estado)).toEqual(['ahora', 'bloqueada', 'bloqueada']);
    expect(r.unidades[0]!.lecciones.map((l) => l.estado)).toEqual(['ahora', 'bloqueada']);
    expect(r.siguientePaso).toEqual({ tipo: 'leccion', id: 'l1v', titulo: 'l1v' });
    expect(r.avance).toBe(0);
    expect(r.puedeCertificar).toBe(false);
  });

  it('práctica enviada (en revisión) no cuenta como hecha pero deja seguir a la siguiente unidad', () => {
    const r = buildMyRoute({
      route,
      units,
      unidadesSaltadas: [],
      leccionesHechas: new Set(['l1v']),
      practices: [{ unitId: 'u1', attempt: attempt({ estado: 'en_revision' }), revision: null }],
    });
    expect(r.unidades.map((u) => u.estado)).toEqual(['ahora', 'ahora', 'bloqueada']);
    expect(r.unidades[0]!.lecciones.map((l) => l.estado)).toEqual(['hecha', 'hecha']);
    expect(r.siguientePaso).toEqual({ tipo: 'leccion', id: 'l2v', titulo: 'l2v' });
    expect(r.avance).toBe(0);
  });

  it('la práctica pendiente lleva al caso; solo lo validado por una persona suma avance y certifica', () => {
    const pending = buildMyRoute({ route, units, unidadesSaltadas: [], leccionesHechas: new Set(['l1v']), practices: [] });
    expect(pending.siguientePaso).toEqual({ tipo: 'practica', id: 'c1', titulo: 'l1p' });

    const done = buildMyRoute({
      route,
      units,
      unidadesSaltadas: ['u3'],
      leccionesHechas: new Set(['l1v', 'l2v']),
      practices: [
        { unitId: 'u1', attempt: attempt({ estado: 'validado' }), revision: review(80) },
        { unitId: 'u2', attempt: attempt({ estado: 'validado' }), revision: review(75) },
      ],
    });
    expect(done.unidades.map((u) => u.estado)).toEqual(['hecha', 'hecha', 'saltada']);
    expect(done.avance).toBe(100);
    expect(done.puedeCertificar).toBe(true);
    expect(done.siguientePaso).toEqual({ tipo: 'certificado', id: 'r1', titulo: 'Certificado' });
  });

  it('una obligatoria saltada por el diagnóstico sigue exigida', () => {
    const r = buildMyRoute({ route, units, unidadesSaltadas: ['u1'], leccionesHechas: new Set(), practices: [] });
    expect(r.unidades[0]!.estado).toBe('ahora');
  });

  it('validada bajo el umbral: la práctica vuelve a estar pendiente', () => {
    const r = buildMyRoute({
      route,
      units,
      unidadesSaltadas: [],
      leccionesHechas: new Set(['l1v']),
      practices: [{ unitId: 'u1', attempt: attempt({ estado: 'validado' }), revision: review(50) }],
    });
    expect(r.unidades[0]!.estado).toBe('ahora');
    expect(r.siguientePaso?.tipo).toBe('practica');
  });
});
