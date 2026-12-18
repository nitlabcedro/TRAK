import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'production' ? ['warn', 'error'] : ['warn', 'error']
});

/** Prisma devolve Decimal; o núcleo compartilhado trabalha com number. */
export function numero(valor: unknown): number | null {
  if (valor == null) return null;
  if (typeof valor === 'number') return valor;
  return Number(valor.toString());
}
