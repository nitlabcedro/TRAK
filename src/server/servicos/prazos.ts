/**
 * Varredura dos prazos de indicação do condutor.
 *
 * Marca como PRAZO_PERDIDO o que venceu sem condutor. É idempotente: rodar
 * várias vezes no dia não muda nada além da primeira. O servidor roda sozinho
 * de hora em hora, e a rota POST /api/multas/varrer-prazos força na hora.
 */

import { prisma } from '../prisma.js';
import { paraMulta } from '../mapeadores.js';
import { multasComPrazoPerdido } from '../../shared/multas.js';

export async function varrerPrazos(hoje = new Date()): Promise<number> {
  const candidatas = await prisma.multa.findMany({
    where: { motoristaId: null, estado: { in: ['NOVA', 'NOTIFICADA'] } }
  });
  const ids = multasComPrazoPerdido(candidatas.map(paraMulta), hoje);
  if (ids.length === 0) return 0;

  // Reconfere o estado no update: uma indicação feita no meio do caminho vence a varredura.
  const { count } = await prisma.multa.updateMany({
    where: { id: { in: ids }, motoristaId: null, estado: { in: ['NOVA', 'NOTIFICADA'] } },
    data: { estado: 'PRAZO_PERDIDO', responsavel: 'EMPRESA' }
  });
  return count;
}

const UMA_HORA = 3_600_000;

export function agendarVarreduraDePrazos(log: { info: (o: object, m: string) => void; error: (o: object, m: string) => void }) {
  const rodar = () =>
    varrerPrazos()
      .then(marcadas => {
        if (marcadas > 0) log.info({ marcadas }, 'Multas marcadas como prazo perdido');
      })
      .catch(erro => log.error({ erro }, 'Falha na varredura de prazos de multa'));

  void rodar();
  const timer = setInterval(rodar, UMA_HORA);
  timer.unref();
  return timer;
}
