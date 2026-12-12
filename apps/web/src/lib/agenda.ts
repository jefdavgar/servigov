import { rangoFranja } from '@servigov/contracts';

/** «lun 15 dic» desde «2026-12-15» (la fecha ya es de Bogotá: no se convierte de zona). */
export const diaCorto = (fecha: string) => `${diaSemanaCorto(fecha)} ${diaNumero(fecha)} ${mesCorto(fecha)}`;
const mesCorto = (fecha: string) => new Date(`${fecha}T12:00:00Z`).toLocaleDateString('es-CO', { month: 'short', timeZone: 'UTC' }).replace('.', '');
/** «lun» y «15» por separado, para los botones de día. */
export const diaSemanaCorto = (fecha: string) => new Date(`${fecha}T12:00:00Z`).toLocaleDateString('es-CO', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
export const diaNumero = (fecha: string) => String(Number(fecha.slice(8, 10)));
/** «14 a 18 dic» (o «28 dic a 1 ene») de una semana de lunes a viernes. */
export const rangoSemana = (lunes: string, viernes: string) => {
  const mes = mesCorto;
  return mes(lunes) === mes(viernes) ? `${diaNumero(lunes)} a ${diaNumero(viernes)} ${mes(viernes)}` : `${diaNumero(lunes)} ${mes(lunes)} a ${diaNumero(viernes)} ${mes(viernes)}`;
};
/** «lun 15 dic · 8:30 a 10:00». */
export const fechaFranja = (fecha: string, hora: string) => `${diaCorto(fecha)} · ${rangoFranja(hora)}`;
