import { describe, expect, it } from 'vitest';
import type { User } from '@servigov/contracts';
import { homeFor } from '../src/pages/public/Code';

const u = (rol: User['rol']): User => ({ id: 'u1', entityId: 'e1', email: 'x@entidad.example', nombre: 'X', rol, canal: 'presencial', mentorId: null });

describe('homeFor: a dónde entra cada rol', () => {
  it('admin, enlace y contenido van al tablero; mentora a la revisión; servidor a su ruta', () => {
    expect(homeFor(u('admin'), false)).toBe('/admin');
    expect(homeFor(u('enlace'), false)).toBe('/admin');
    expect(homeFor(u('contenido'), false)).toBe('/admin');
    expect(homeFor(u('mentora'), false)).toBe('/admin/revision');
    expect(homeFor(u('servidor'), false)).toBe('/app');
    expect(homeFor(u('servidor'), true)).toBe('/bienvenida');
  });
});
