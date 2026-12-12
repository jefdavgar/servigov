/**
 * Academia: guía visual para manejar Servigov, por rol. Cada paso es una captura real del
 * producto (datos ficticios de la demo) con una frase corta y fichas, sin párrafos.
 * Las capturas viven en `public/academia/` y se regeneran con el guion de capturas.
 */
export type RolAcademia = 'servidor' | 'mentora' | 'lider' | 'contenido' | 'enlace';

export interface PasoAcademia {
  id: string;
  titulo: string;
  texto: string;
  fichas: string[];
  /** Captura en `public/academia/<img>.webp`. */
  img: string;
  formato: 'movil' | 'pc';
  /** Pantalla real a la que lleva el paso. */
  ir?: string;
}

export interface Recorrido {
  rol: RolAcademia;
  nombre: string;
  quien: string;
  minutos: number;
  pasos: PasoAcademia[];
}

export const RECORRIDOS: Recorrido[] = [
  {
    rol: 'servidor',
    nombre: 'Servidor',
    quien: 'Atiendes a la ciudadanía',
    minutos: 5,
    pasos: [
      { id: 'entrar', titulo: 'Entra con tu correo', texto: 'Te llega un código de 6 dígitos.', fichas: ['Sin contraseñas', 'Correo de tu entidad'], img: 'entrar', formato: 'movil', ir: '/entrar' },
      { id: 'ruta', titulo: 'Tu siguiente paso', texto: 'Video, clase, quiz y práctica. Toca «Empezar».', fichas: ['Un paso al día', 'Racha y XP'], img: 'ruta', formato: 'movil', ir: '/app' },
      { id: 'camino', titulo: 'Tu camino', texto: 'Elige la habilidad y sigue los círculos.', fichas: ['✓ logrado', '▶ te toca', '🔒 después'], img: 'camino', formato: 'movil', ir: '/app' },
      { id: 'clase', titulo: 'Clase con Sofía', texto: 'Tres minutos. Hablas o escribes.', fichas: ['Sofía es IA y lo dice', 'Subtítulos'], img: 'clase', formato: 'movil', ir: '/app/clase?modo=voz' },
      { id: 'practicar', titulo: 'Practica un caso', texto: 'Un ciudadano simulado te habla.', fichas: ['Por voz', 'Por chat', 'Misma rúbrica'], img: 'practicar', formato: 'movil', ir: '/app/practicar' },
      { id: 'devolucion', titulo: 'Tu evaluación', texto: 'La IA propone. Tu mentora valida.', fichas: ['Frases tuyas como evidencia', 'Cuenta al validar'], img: 'devolucion', formato: 'movil' },
      { id: 'sesiones', titulo: 'Agenda tus 3 sesiones', texto: 'Elige día y franja de 1,5 h entre 7:00 y 16:30.', fichas: ['Lunes a viernes', 'Reprograma o cancela', 'Tu enlace lo ve'], img: 'sesiones', formato: 'movil', ir: '/app/sesiones' },
      { id: 'apoyo', titulo: 'Ciudadano exaltado', texto: 'Botón rojo arriba. Primero respiras tú.', fichas: ['Menos de 90 s', 'Paso a paso'], img: 'apoyo', formato: 'movil', ir: '/app/apoyo' },
      { id: 'reportar', titulo: 'Me pasó esto', texto: 'Cuenta algo fuera de protocolo.', fichas: ['Datos del ciudadano tapados', 'Puedes dictar'], img: 'reportar', formato: 'movil', ir: '/app/reportar' },
      { id: 'avance', titulo: 'Mi avance', texto: 'Racha, XP y dominio por habilidad.', fichas: ['Solo lo ves tú'], img: 'avance', formato: 'movil', ir: '/app/avance' },
      { id: 'certificado', titulo: 'Certificado', texto: 'Lo emite una persona. Dura un año.', fichas: ['Se verifica con un código', 'Recertificación anual'], img: 'certificado', formato: 'movil', ir: '/app/certificado' },
    ],
  },
  {
    rol: 'mentora',
    nombre: 'Mentora',
    quien: 'Validas las prácticas',
    minutos: 2,
    pasos: [
      { id: 'revision', titulo: 'Bandeja de revisión', texto: 'Lee la evidencia, ajusta la nota y valida.', fichas: ['Prioridad sugerida', 'Tú decides', 'Plan para el servidor'], img: 'revision', formato: 'pc', ir: '/admin/revision' },
    ],
  },
  {
    rol: 'lider',
    nombre: 'Líder',
    quien: 'Sigues el programa',
    minutos: 2,
    pasos: [
      { id: 'tablero', titulo: 'Tablero del programa', texto: 'Acceso, uso, recurrencia y satisfacción por entidad.', fichas: ['Meta 10 % graduados', 'Recertificación anual', 'Filtros por estado'], img: 'tablero', formato: 'pc', ir: '/admin' },
      { id: 'servidores', titulo: 'Servidores y accesos', texto: 'Invita, activa y mira quién falta.', fichas: ['Invitación por correo', 'Estado de cada cuenta'], img: 'servidores', formato: 'pc', ir: '/admin/servidores' },
    ],
  },
  {
    rol: 'contenido',
    nombre: 'Contenido',
    quien: 'Creas casos y lecciones',
    minutos: 2,
    pasos: [
      { id: 'reportes', titulo: 'Reportes «me pasó esto»', texto: 'La IA sugiere categoría. Tú respondes o lo vuelves caso.', fichas: ['Sin nombres', 'Convertir en caso'], img: 'reportes', formato: 'pc', ir: '/admin/reportes' },
      { id: 'casos', titulo: 'Lecciones y casos', texto: 'Crea casos desde trámites oficiales.', fichas: ['Borrador hasta aprobar', 'Fichas del Distrito'], img: 'casos', formato: 'pc', ir: '/admin/casos' },
    ],
  },
  {
    rol: 'enlace',
    nombre: 'Enlace',
    quien: 'Coordinas tu entidad',
    minutos: 2,
    pasos: [
      { id: 'agenda-entidad', titulo: 'Sesiones de tu entidad', texto: 'Quién agendó, cuándo y a quién le falta.', fichas: ['Por servidor', 'Por día', 'Solo tu entidad'], img: 'agenda-entidad', formato: 'pc', ir: '/admin/sesiones' },
      { id: 'actividades', titulo: 'Actividades de la entidad', texto: 'Propón actividades y envíalas al programa.', fichas: ['Borrador', 'Enviada', 'Aprobada'], img: 'actividades', formato: 'pc', ir: '/admin/actividades' },
    ],
  },
];

export const ROLES_ACADEMIA = RECORRIDOS.map((r) => r.rol);

/** Rol de la sesión → recorrido que abre la Academia. */
export const rolDeSesion = (rol: string | null | undefined): RolAcademia => {
  if (rol === 'mentora' || rol === 'contenido' || rol === 'enlace') return rol;
  if (rol === 'admin') return 'lider';
  return 'servidor';
};
