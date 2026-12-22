/** Formatação para exibição, sempre em pt-BR. */

const BRL_FMT = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const NUM_FMT = new Intl.NumberFormat('pt-BR');
const DATA_FMT = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const DATA_HORA_FMT = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

export const brl = (valor: number | string | null | undefined) =>
  valor == null || valor === '' ? '—' : BRL_FMT.format(Number(valor));

export const num = (valor: number) => NUM_FMT.format(valor);

export const km = (valor: number) => `${NUM_FMT.format(valor)} km`;

export const data = (valor: string | Date | null | undefined) => (valor ? DATA_FMT.format(new Date(valor)) : '—');

export const dataHora = (valor: string | Date | null | undefined) =>
  valor ? DATA_HORA_FMT.format(new Date(valor)) : '—';

/** `2026-12-17` no fuso local, para `<input type="date">`. */
export function paraInputData(valor: Date = new Date()): string {
  const d = new Date(valor);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

/** Data de `<input type="date">` ao meio-dia local, para não virar o dia anterior em UTC. */
export function deInputData(valor: string): string {
  return new Date(`${valor}T12:00:00`).toISOString();
}

/** Data e hora locais de `<input type="date">` e `<input type="time">`. */
export function deInputDataHora(dia: string, hora: string): string {
  return new Date(`${dia}T${hora}`).toISOString();
}

export const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`;
}

export function diasRestantesTexto(dias: number): string {
  if (dias < 0) return `Venceu há ${plural(-dias, 'dia', 'dias')}`;
  if (dias === 0) return 'Vence hoje';
  if (dias === 1) return 'Vence amanhã';
  return `Faltam ${dias} dias`;
}
