import { ApoyoContentResponse } from '@servigov/contracts';

/*
 * Apoyo en vivo en el puesto: copia empaquetada en el bundle. La pantalla la muestra de
 * inmediato (sin esperar la red) y la reemplaza por la de la API cuando llega; la última que
 * llegó se guarda en `localStorage` para que funcione sin red. Contenido estático, sin IA.
 * Borrador del equipo de contenido (docs/decisiones.md): lo valida una persona antes de salir.
 */
export const APOYO_RESPALDO: ApoyoContentResponse = {
  aviso: 'Primer auxilio emocional. No reemplaza el apoyo psicológico.',
  ejercicios: [
    {
      id: 'respiracion',
      titulo: 'Respirar',
      duracionSeg: 60,
      pasos: ['Inhala por la nariz', 'Suelta lento por la boca', 'Baja los hombros'],
    },
    {
      id: 'anclaje',
      titulo: '5-4-3-2-1',
      duracionSeg: 90,
      pasos: ['5 cosas que ves', '4 cosas que tocas', '3 sonidos que oyes', '2 olores', '1 respiración lenta'],
    },
    {
      id: 'agua_fria',
      titulo: 'Agua fría',
      duracionSeg: 45,
      pasos: ['Manos bajo el agua fría', 'O algo frío entre las manos', 'Respira despacio'],
    },
  ],
  desescalar: [
    { titulo: 'Escucha sin interrumpir', texto: 'Deja que termine. Asiente.', frases: ['Lo escucho.', 'Cuénteme qué pasó.'] },
    { titulo: 'Nombra lo que siente', texto: 'Valida la emoción, no la ofensa.', frases: ['Entiendo que esté molesto.', 'Tiene razón en querer una respuesta.'] },
    { titulo: 'Baja el tono', texto: 'Voz lenta y baja. Distancia segura.', frases: ['Vamos a resolverlo juntos.'] },
    { titulo: 'Ofrece un paso concreto', texto: 'Lo que sí puedes hacer hoy.', frases: ['Lo que puedo hacer ahora es…', 'Le dejo por escrito el siguiente paso.'] },
    { titulo: 'Pon un límite con respeto', texto: 'Si hay insultos, avisa con calma.', frases: ['Quiero ayudarle. Para seguir, hablemos con respeto.'] },
  ],
  pedirAyuda: [
    'Amenazas o golpes: seguridad del punto',
    'No baja el tono en 2 minutos: coordinador del punto',
    'Alguien en riesgo: línea 123',
  ],
  fuente: 'Borrador del equipo de contenido, pendiente de validación. Basado en Primera ayuda psicológica (OMS, 2011) y el Manual de servicio a la ciudadanía v3.',
};

const KEY = 'sg.apoyo.v1';

/** Última copia guardada (o la empaquetada si no hay o está dañada). */
export function apoyoGuardado(): ApoyoContentResponse {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = ApoyoContentResponse.safeParse(JSON.parse(raw));
      if (parsed.success) return parsed.data;
    }
  } catch {
    /* sin almacenamiento o dañado: la empaquetada */
  }
  return APOYO_RESPALDO;
}

export function guardarApoyo(c: ApoyoContentResponse): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* modo privado: queda la empaquetada */
  }
}
