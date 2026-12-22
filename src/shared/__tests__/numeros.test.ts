import { describe, expect, it } from 'vitest';
import { lerNumero } from '../numeros.js';

describe('lerNumero', () => {
  it.each([
    ['1.550,00', 1550],
    ['1.550', 1550],
    ['1.234.567,89', 1234567.89],
    ['1550', 1550],
    ['1550,5', 1550.5],
    ['1550.50', 1550.5],
    ['R$ 88,38', 88.38],
    ['0,99', 0.99]
  ])('%s → %d', (texto, valor) => {
    expect(lerNumero(texto)).toBe(valor);
  });

  it.each(['', 'abc', '1.55,00', '1,2,3', '-5'])('recusa %j', texto => {
    expect(lerNumero(texto)).toBeNaN();
  });
});
