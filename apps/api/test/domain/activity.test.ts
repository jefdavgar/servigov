import { describe, expect, it } from 'vitest';
import { ActivityFields } from '@servigov/contracts';
import { attendCheck, editCheck, manualDraft, PENDIENTE, pendingFields, reviewCheck, submitCheck } from '../../src/domain/activity';
import { scopedEntityId } from '../../src/domain/scope';

const campos: ActivityFields = {
  titulo: 'Pausa activa',
  objetivo: 'Bajar la tensión',
  habilidad: 'socioemocional',
  duracionMin: 30,
  fecha: null,
  lugar: null,
  pasos: ['Respirar'],
  materiales: [],
  comoSeMide: 'Asistencia',
};
const act = (over: Partial<{ autorId: string; estado: 'borrador' | 'en_revision' | 'aprobada' | 'rechazada'; entityId: string }> = {}) => ({
  autor: { id: over.autorId ?? 'enlace-1' },
  estado: over.estado ?? 'borrador',
  entityId: over.entityId ?? 'e1',
  ...campos,
});

describe('actividades: edición y envío solo del autor y en borrador', () => {
  it('el autor edita su borrador; otra persona no; fuera de borrador nadie', () => {
    expect(editCheck(act(), 'enlace-1')).toBeNull();
    expect(editCheck(act(), 'enlace-2')).toBe('solo_autor');
    for (const estado of ['en_revision', 'aprobada', 'rechazada'] as const) expect(editCheck(act({ estado }), 'enlace-1')).toBe('no_editable');
  });

  it('no se envía con campos «por completar»', () => {
    const manual = { ...act(), ...manualDraft({ idea: 'lunes al parque con gestores' }) };
    expect(pendingFields(manual).sort()).toEqual(['comoSeMide', 'objetivo', 'pasos']);
    expect(submitCheck(manual, 'enlace-1')).toBe('campos_por_completar');
    expect(submitCheck(act(), 'enlace-1')).toBeNull();
    expect(submitCheck(act({ estado: 'en_revision' }), 'enlace-1')).toBe('no_editable');
  });
});

describe('borrador a mano (IA caída)', () => {
  it('cumple ActivityFields, toma lo que dio el enlace y deja el resto por completar', () => {
    const d = manualDraft({ idea: 'lunes al parque con gestores', habilidad: 'tecnica', lugar: 'Parque', duracionMin: 45 });
    expect(ActivityFields.parse(d)).toEqual(d);
    expect(d).toMatchObject({ titulo: 'Lunes al parque con gestores', habilidad: 'tecnica', lugar: 'Parque', duracionMin: 45, objetivo: PENDIENTE, pasos: [PENDIENTE] });
  });
});

describe('cuatro ojos', () => {
  const rev = (id: string, rol: 'contenido' | 'admin' | 'enlace' | 'mentora') => ({ id, rol });
  it('revisa contenido o admin, nunca el autor, solo en revisión', () => {
    const enRevision = act({ estado: 'en_revision' });
    expect(reviewCheck(enRevision, rev('diana', 'contenido'))).toBeNull();
    expect(reviewCheck(enRevision, rev('carlos', 'admin'))).toBeNull();
    expect(reviewCheck(enRevision, rev('otro', 'enlace'))).toBe('sin_permiso');
    expect(reviewCheck(enRevision, rev('marta', 'mentora'))).toBe('sin_permiso');
    expect(reviewCheck(enRevision, rev('enlace-1', 'admin'))).toBe('mismo_autor');
    expect(reviewCheck(act({ estado: 'borrador' }), rev('diana', 'contenido'))).toBe('no_revisable');
    expect(reviewCheck(act({ estado: 'aprobada' }), rev('diana', 'contenido'))).toBe('no_revisable');
  });
});

describe('asistencia', () => {
  it('solo aprobadas y de la entidad de la persona', () => {
    expect(attendCheck(act({ estado: 'aprobada' }), { entityId: 'e1' })).toBeNull();
    expect(attendCheck(act({ estado: 'aprobada' }), { entityId: 'e2' })).toBe('no_encontrada');
    expect(attendCheck(act({ estado: 'en_revision' }), { entityId: 'e1' })).toBe('no_encontrada');
  });
});

describe('alcance por entidad (?entityId=)', () => {
  it('por defecto la de la sesión; otra entidad solo admin', () => {
    expect(scopedEntityId({ rol: 'admin', entityId: 'e1' }, undefined)).toBe('e1');
    expect(scopedEntityId({ rol: 'admin', entityId: 'e1' }, 'e2')).toBe('e2');
    expect(scopedEntityId({ rol: 'enlace', entityId: 'e1' }, 'e1')).toBe('e1');
    expect(scopedEntityId({ rol: 'enlace', entityId: 'e1' }, 'e2')).toBeNull();
    expect(scopedEntityId({ rol: 'contenido', entityId: 'e1' }, 'e2')).toBeNull();
  });
});
