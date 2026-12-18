/**
 * Mudança de status do veículo com histórico.
 *
 * Única porta para escrever `Veiculo.status`: toda mudança deixa linha em
 * HistoricoStatusVeiculo, com motivo e autor. Chamar sempre dentro da
 * transação que causou a mudança.
 */

import type { Prisma } from '@prisma/client';
import type { StatusVeiculo } from '../../shared/dominio.js';

export async function mudarStatusVeiculo(
  tx: Prisma.TransactionClient,
  veiculoId: number,
  para: StatusVeiculo,
  motivo: string,
  autorId: number | null
): Promise<void> {
  const atual = await tx.veiculo.findUniqueOrThrow({ where: { id: veiculoId }, select: { status: true } });
  if (atual.status === para) return;

  await tx.veiculo.update({ where: { id: veiculoId }, data: { status: para } });
  await tx.historicoStatusVeiculo.create({
    data: { veiculoId, de: atual.status, para, motivo, autorId }
  });
}
