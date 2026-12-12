// Reglas de negocio puras (sin E/S): estados del intento, elegibilidad del certificado,
// orden de la bandeja de revisión. Las transiciones viven en @servigov/contracts.
export { canTransition, isHumanValidated } from '@servigov/contracts';
