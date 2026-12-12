/**
 * Catálogo de pantallas: ruta, título y tableros del prototipo (M = teléfono 390 px,
 * D = computador 1440 px). El frente web reemplaza cada placeholder por la pantalla real.
 */
export type Zone = 'publica' | 'app' | 'admin';

export interface PageDef {
  path: string;
  title: string;
  boards: string[];
  zone: Zone;
}

export const PAGES: PageDef[] = [
  { path: '/', title: 'Aprende fácil, atiende mejor', boards: ['Portada', 'M01'], zone: 'publica' },
  { path: '/entrar', title: 'Entrar con tu correo', boards: ['M02', 'D01'], zone: 'publica' },
  { path: '/entrar/codigo', title: 'Código de 6 dígitos', boards: ['M04'], zone: 'publica' },
  { path: '/activar', title: 'Activar invitación', boards: ['M03', 'D02'], zone: 'publica' },
  { path: '/recuperar', title: '¿No puedes entrar?', boards: ['M05'], zone: 'publica' },
  { path: '/bienvenida', title: 'Bienvenida con Sofía', boards: ['M06'], zone: 'publica' },
  { path: '/bienvenida/diagnostico', title: 'Diagnóstico inicial', boards: ['M07', 'M08', 'M09'], zone: 'publica' },
  { path: '/verificar', title: 'Verificar un certificado', boards: [], zone: 'publica' },
  { path: '/academia', title: 'Academia · cómo usar Servigov', boards: [], zone: 'publica' },
  { path: '/verificar/:codigo', title: 'Verificar un certificado', boards: [], zone: 'publica' },

  { path: '/app', title: 'Mi ruta', boards: ['M10', 'D03'], zone: 'app' },
  { path: '/app/leccion/:id', title: 'Lección', boards: ['M11', 'M12', 'M13', 'M14', 'D04'], zone: 'app' },
  { path: '/app/clase', title: 'Clase con Sofía', boards: ['M12', 'M13', 'D04'], zone: 'app' },
  { path: '/app/practicar', title: 'Practicar', boards: ['M15'], zone: 'app' },
  { path: '/app/practica/:id', title: 'Práctica con ciudadano simulado', boards: ['M16', 'M17', 'M18', 'D05', 'D06'], zone: 'app' },
  { path: '/app/devolucion/:attemptId', title: 'Devolución', boards: ['M19', 'M20', 'D07'], zone: 'app' },
  { path: '/app/devolucion/:attemptId/mentora', title: 'Validación y plan de tu mentora', boards: ['M21'], zone: 'app' },
  { path: '/app/certificado', title: 'Certificado', boards: ['M22', 'D08'], zone: 'app' },
  { path: '/app/certificado/hoja-de-vida', title: 'Agregar a mi hoja de vida', boards: ['D09'], zone: 'app' },
  { path: '/app/avance', title: 'Mi avance', boards: ['M23', 'D10'], zone: 'app' },
  // Programa «Cuidadores de la Confianza» (12-dic): sin tablero en el prototipo.
  { path: '/app/apoyo', title: 'Tengo un ciudadano exaltado', boards: [], zone: 'app' },
  { path: '/app/reportar', title: 'Me pasó esto', boards: [], zone: 'app' },
  { path: '/app/reportes', title: 'Mis reportes', boards: [], zone: 'app' },
  { path: '/app/actividades', title: 'Actividades de mi entidad', boards: [], zone: 'app' },
  { path: '/app/sesiones', title: 'Mis sesiones', boards: [], zone: 'app' },

  { path: '/admin', title: 'Tablero del líder', boards: ['D11'], zone: 'admin' },
  { path: '/admin/servidores', title: 'Servidores y accesos', boards: ['D12'], zone: 'admin' },
  { path: '/admin/casos', title: 'Lecciones y casos', boards: ['D13'], zone: 'admin' },
  { path: '/admin/rutas', title: 'Diseñar una ruta', boards: ['D14'], zone: 'admin' },
  { path: '/admin/revision', title: 'Revisión humana', boards: ['D15'], zone: 'admin' },
  { path: '/admin/reportes', title: 'Reportes «me pasó esto»', boards: [], zone: 'admin' },
  { path: '/admin/actividades', title: 'Actividades de la entidad', boards: [], zone: 'admin' },
  { path: '/admin/sesiones', title: 'Sesiones de la entidad', boards: [], zone: 'admin' },
];

