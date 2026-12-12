import type { ApoyoContentResponse } from '@servigov/contracts';

/*
 * Respaldo del apoyo en vivo («Tengo un ciudadano exaltado»). Se usa si `content/programa/apoyo.json`
 * no existe o no cumple el contrato. Contenido estático, sin IA. Borrador: lo valida el equipo de
 * contenido. Es primer auxilio emocional y no reemplaza el apoyo psicológico.
 */
export const APOYO_RESPALDO: ApoyoContentResponse = {
  aviso:
    'Esto es un primer auxilio emocional para el momento. No reemplaza el apoyo psicológico: si lo que sientes sigue o te pesa, búscalo con tu coordinador o con el área de bienestar de tu entidad.',
  ejercicios: [
    {
      id: 'respiracion',
      titulo: 'Respiración lenta',
      duracionSeg: 60,
      pasos: [
        'Apoya los pies en el piso y suelta los hombros.',
        'Toma aire por la nariz contando hasta 4.',
        'Sostén el aire contando hasta 4.',
        'Suéltalo despacio por la boca contando hasta 6.',
        'Repite 4 veces.',
      ],
    },
    {
      id: 'anclaje',
      titulo: 'Anclaje 5-4-3-2-1',
      duracionSeg: 90,
      pasos: [
        'Nombra en silencio 5 cosas que ves.',
        'Nombra 4 cosas que puedes tocar.',
        'Nombra 3 sonidos que escuchas.',
        'Nombra 2 olores que notas.',
        'Nombra 1 sabor o toma una respiración lenta.',
      ],
    },
    {
      id: 'agua_fria',
      titulo: 'Agua fría en las manos',
      duracionSeg: 60,
      pasos: [
        'Si puedes dejar el puesto un momento, avísale a un compañero.',
        'Moja las manos y las muñecas con agua fría durante 30 segundos.',
        'Respira lento mientras sientes el frío.',
        'Sécate las manos y vuelve cuando te sientas listo.',
      ],
    },
  ],
  desescalar: [
    {
      titulo: '1. Baja el ritmo',
      texto: 'Habla más despacio y más bajo que la persona. Guarda distancia y mantén una postura abierta.',
      frases: ['Le escucho.', 'Vamos a revisarlo con calma.'],
    },
    {
      titulo: '2. Escucha sin interrumpir',
      texto: 'Deja que termine. No discutas ni corrijas mientras está alterada.',
      frases: ['Cuénteme qué pasó.', 'Quiero entender bien su caso.'],
    },
    {
      titulo: '3. Nombra lo que siente',
      texto: 'Reconoce la emoción sin darle la razón en todo.',
      frases: ['Entiendo que esto le tiene molesto.', 'Veo que ha esperado mucho y eso cansa.'],
    },
    {
      titulo: '4. Ofrece lo que sí puedes hacer',
      texto: 'Di el siguiente paso concreto y lo que depende de ti. No prometas lo que no puedes cumplir.',
      frases: ['Lo que sí puedo hacer ahora es…', 'El siguiente paso es…'],
    },
    {
      titulo: '5. Pon un límite con respeto',
      texto: 'Si hay gritos o insultos, di con calma que así no puedes seguir y ofrece continuar cuando baje el tono.',
      frases: ['Quiero ayudarle, y para eso necesito que hablemos sin gritos.', 'Si lo prefiere, le atiende mi coordinador.'],
    },
  ],
  pedirAyuda: [
    'Si la persona insulta, amenaza o no se calma después de dos intentos, llama al coordinador del punto.',
    'Si hay riesgo para alguien en el punto, avisa de inmediato a seguridad.',
    'Si hay riesgo para la vida o la integridad de alguien, llama a la Línea 123.',
    'Después de un momento difícil, cuéntaselo a tu coordinador o a tu mentora: no tienes que cargarlo solo.',
  ],
  fuente: 'Respaldo del programa en código (borrador pendiente de validación del equipo de contenido).',
};
