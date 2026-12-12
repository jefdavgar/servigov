import { describe, expect, it } from 'vitest';
import { redactarDatos } from '../../src/domain/redaccion';

describe('redacción de datos del ciudadano (reglas en código, antes de guardar y de la IA)', () => {
  it('tapa cédulas con o sin puntos, con o sin «C.C.»', () => {
    expect(redactarDatos('Su cédula es 1.023.456.789 y la de la hija 52345678.')).toBe('Su cédula es [cédula] y la de la hija [cédula].');
    expect(redactarDatos('C.C. 80 123 456 de Bogotá')).toBe('C.C. [cédula] de Bogotá');
  });

  it('tapa celulares, fijos y números con indicativo', () => {
    expect(redactarDatos('Me dio su celular 300 123 4567 para que lo llamara')).toBe('Me dio su celular [teléfono] para que lo llamara');
    expect(redactarDatos('al +57 312-555-0101 o al 601 7654321')).toBe('al [teléfono] o al [teléfono]');
    expect(redactarDatos('teléfono: 765 43 21')).toBe('teléfono: [teléfono]');
  });

  it('tapa correos', () => {
    expect(redactarDatos('escribió a maria.perez+citas@correo.example.co ayer')).toBe('escribió a [correo] ayer');
  });

  it('tapa placas de carro y moto', () => {
    expect(redactarDatos('el carro de placa ABC123 y la moto XYZ 12D')).toBe('el carro de placa [placa] y la moto [placa]');
    expect(redactarDatos('la placa era bcd-456')).toBe('la placa era [placa]');
  });

  it('no toca montos, horas, fechas ni palabras comunes', () => {
    const texto = 'Pagó $1.200.000 el 12-dic a las 10:30; esperó 45 minutos por 3 trámites en la fila 2 con 123 personas.';
    expect(redactarDatos(texto)).toBe(texto);
  });

  it('es idempotente', () => {
    const una = redactarDatos('cédula 52345678, cel 3001234567, correo a@b.co, placa ABC123');
    expect(redactarDatos(una)).toBe(una);
    expect(una).toBe('cédula [cédula], cel [teléfono], correo [correo], placa [placa]');
  });
});
