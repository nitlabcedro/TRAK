/**
 * Lê um número digitado em português: "1.550,00", "1.550", "1550,5" e também
 * "1550.50". Ponto seguido de grupos de três dígitos é separador de milhar;
 * fora disso, é decimal. Texto que não é número devolve NaN, nunca um palpite.
 */
export function lerNumero(texto: string): number {
  const t = texto.replace(/R\$|\s/g, '');
  if (t === '') return NaN;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
  if (/^\d+([.,]\d+)?$/.test(t)) return Number(t.replace(',', '.'));
  return NaN;
}
