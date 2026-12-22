/**
 * Ordens de serviço.
 *
 * Nenhuma rota escreve `estado` direto: toda mudança passa por
 * `avaliarTransicao`, do núcleo compartilhado.
 */

import type { FastifyInstance } from 'fastify';
import { prisma } from '../prisma.js';
import { paraOrdemServico } from '../mapeadores.js';
import { abrirOSSchema, transicaoOSSchema } from '../../shared/validacao.js';
import { avaliarTransicao, proximosEstados, statusVeiculoApos } from '../../shared/os-maquina.js';
import type { Ator } from '../../shared/os-maquina.js';
import { emitirLink, revogarTokensDaOrdem } from '../servicos/token.js';
import { mudarStatusVeiculo } from '../servicos/status-veiculo.js';
import { exigirGestor } from '../sessao.js';
import { ROTULO_ESTADO_OS } from '../../shared/dominio.js';

const INCLUDE = {
  veiculo: true,
  fornecedor: true,
  itens: true,
  historico: { orderBy: { em: 'asc' } as const }
};

export async function rotasOS(app: FastifyInstance) {
  app.get('/api/os', async (req) => {
    const { estado, veiculoId, fornecedorId } = req.query as Record<string, string | undefined>;

    // O motorista só acompanha as OS dos veículos que usa (ou usou).
    let veiculosDoMotorista: number[] | null = null;
    if (req.usuario?.papel === 'FUNCIONARIO') {
      const posses = await prisma.posseVeiculo.findMany({
        where: { motoristaId: req.usuario.motoristaId ?? -1 },
        select: { veiculoId: true },
        distinct: ['veiculoId']
      });
      veiculosDoMotorista = posses.map(p => p.veiculoId);
      if (req.usuario.veiculoId) veiculosDoMotorista.push(req.usuario.veiculoId);
    }

    const ordens = await prisma.ordemServico.findMany({
      where: {
        ...(estado ? { estado: estado as never } : {}),
        ...(veiculoId ? { veiculoId: Number(veiculoId) } : {}),
        ...(veiculosDoMotorista ? { veiculoId: { in: veiculosDoMotorista } } : {}),
        ...(fornecedorId ? { fornecedorId: Number(fornecedorId) } : {})
      },
      include: INCLUDE,
      orderBy: { abertaEm: 'desc' }
    });
    return ordens.map(o => ({
      ...paraOrdemServico(o),
      veiculo: o.veiculo,
      fornecedor: o.fornecedor,
      proximosEstados: proximosEstados(o.estado)
    }));
  });

  app.get('/api/os/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const ordem = await prisma.ordemServico.findUnique({
      where: { id: Number(id) },
      include: INCLUDE
    });
    if (!ordem) return reply.code(404).send({ erro: 'Ordem de serviço não encontrada.' });
    return {
      ...paraOrdemServico(ordem),
      veiculo: ordem.veiculo,
      fornecedor: ordem.fornecedor,
      itens: ordem.itens,
      historico: ordem.historico,
      proximosEstados: proximosEstados(ordem.estado)
    };
  });

  app.post('/api/os', { preHandler: exigirGestor }, async (req, reply) => {
    const corpo = abrirOSSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({ erro: 'Dados inválidos.', detalhes: corpo.error.flatten() });
    }
    const usuario = req.usuario;
    const ordem = await prisma.ordemServico.create({
      data: {
        ...corpo.data,
        historico: {
          create: { estado: 'SOLICITADA', autorId: usuario?.id ?? null, autorNome: usuario?.nome ?? 'Sistema' }
        }
      },
      include: INCLUDE
    });
    return reply.code(201).send(paraOrdemServico(ordem));
  });

  /** Única porta de mudança de estado. */
  app.post('/api/os/:id/transicao', async (req, reply) => {
    const { id } = req.params as { id: string };
    const corpo = transicaoOSSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({ erro: 'Dados inválidos.', detalhes: corpo.error.flatten() });
    }

    const ordem = await prisma.ordemServico.findUnique({ where: { id: Number(id) }, include: { veiculo: true } });
    if (!ordem) return reply.code(404).send({ erro: 'Ordem de serviço não encontrada.' });

    const atual = paraOrdemServico(ordem);
    const ator: Ator = req.ator ?? 'GESTOR';
    // O hodômetro atual vem do banco, nunca do corpo: é contra ele que a devolução é conferida.
    const veredito = avaliarTransicao(
      atual,
      corpo.data.destino,
      { ...corpo.data, kmAtualVeiculo: ordem.veiculo.km },
      ator
    );
    if (!veredito.ok) return reply.code(409).send({ erro: veredito.motivo });

    const { destino, observacao, kmDevolucao, ...dados } = corpo.data;
    const usuario = req.usuario;
    const agora = new Date();

    const atualizada = await prisma.$transaction(async (tx) => {
      const os = await tx.ordemServico.update({
        where: { id: ordem.id },
        data: {
          estado: destino,
          ...(dados.fornecedorId ? { fornecedorId: dados.fornecedorId } : {}),
          ...(dados.valorOrcado != null ? { valorOrcado: dados.valorOrcado } : {}),
          ...(dados.valorRealizado != null ? { valorRealizado: dados.valorRealizado } : {}),
          ...(dados.notaFiscal ? { notaFiscal: dados.notaFiscal } : {}),
          ...(destino === 'CONCLUIDA' ? { concluidaEm: agora } : {}),
          ...(destino === 'ENCERRADA' ? { encerradaEm: agora } : {}),
          historico: {
            create: {
              estado: destino,
              autorId: usuario?.id ?? null,
              autorNome: usuario?.nome ?? (ator === 'FORNECEDOR' ? 'Fornecedor (link)' : 'Sistema'),
              observacao: observacao ?? null
            }
          }
        },
        include: INCLUDE
      });

      // Devolução: a máquina já garantiu que a leitura não retrocede.
      if (destino === 'ENCERRADA' && kmDevolucao != null) {
        await tx.veiculo.update({
          where: { id: os.veiculoId },
          data: {
            km: kmDevolucao,
            ...(os.tipo === 'PREVENTIVA' ? { ultimaPreventivaKm: kmDevolucao, ultimaPreventivaEm: agora } : {})
          }
        });
        await tx.leituraHodometro.create({
          data: { veiculoId: os.veiculoId, km: kmDevolucao, origem: `Devolução da OS ${os.numero}` }
        });
      }

      const ordensDoVeiculo = await tx.ordemServico.findMany({
        where: { veiculoId: os.veiculoId },
        select: {
          id: true,
          estado: true,
          tipo: true,
          numero: true,
          checklist: { select: { respostas: { select: { resposta: true, item: { select: { critico: true } } } } } }
        }
      });
      // Bloqueia quem nasceu de item crítico reprovado no check-list.
      const bloqueia = (o: (typeof ordensDoVeiculo)[number]) =>
        o.checklist?.respostas.some(r => r.resposta === 'NAO_CONFORME' && r.item.critico) ?? false;
      const estaOS = ordensDoVeiculo.find(o => o.id === os.id);

      const novoStatus = statusVeiculoApos(
        destino,
        { bloqueia: estaOS ? bloqueia(estaOS) : false, tipo: os.tipo, numero: os.numero },
        ordensDoVeiculo
          .filter(o => o.id !== os.id)
          .map(o => ({ estado: o.estado, tipo: o.tipo, numero: o.numero, bloqueia: bloqueia(o) })),
        ordem.veiculo.status
      );
      if (novoStatus) {
        await mudarStatusVeiculo(
          tx,
          os.veiculoId,
          novoStatus,
          `OS ${os.numero} ${ROTULO_ESTADO_OS[destino].toLowerCase()}`,
          usuario?.id ?? null
        );
      }

      // O link do fornecedor morre junto com a OS.
      if (['ENCERRADA', 'REPROVADA', 'CANCELADA'].includes(destino)) {
        await revogarTokensDaOrdem(ordem.id, tx);
      }

      return os;
    });

    return { ...paraOrdemServico(atualizada), alerta: veredito.alerta ?? null };
  });

  /** Direciona ao fornecedor e devolve o link que será enviado por e-mail ou WhatsApp. */
  app.post('/api/os/:id/direcionar', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { fornecedorId } = req.body as { fornecedorId?: number };
    if (!Number.isInteger(fornecedorId) || !fornecedorId) return reply.code(400).send({ erro: 'Informe o fornecedor.' });

    const ordem = await prisma.ordemServico.findUnique({ where: { id: Number(id) } });
    if (!ordem) return reply.code(404).send({ erro: 'Ordem de serviço não encontrada.' });

    const fornecedor = await prisma.fornecedor.findFirst({ where: { id: fornecedorId, ativo: true } });
    if (!fornecedor) return reply.code(404).send({ erro: 'Fornecedor não encontrado.' });

    const veredito = avaliarTransicao(paraOrdemServico(ordem), 'DIRECIONADA', { fornecedorId }, req.ator ?? 'GESTOR');
    if (!veredito.ok) return reply.code(409).send({ erro: veredito.motivo });

    const usuario = req.usuario;
    // Estado e link entram juntos: sem link, a OS direcionada ficaria órfã.
    const link = await prisma.$transaction(async (tx) => {
      await tx.ordemServico.update({
        where: { id: ordem.id },
        data: {
          estado: 'DIRECIONADA',
          fornecedorId,
          historico: {
            create: { estado: 'DIRECIONADA', autorId: usuario?.id ?? null, autorNome: usuario?.nome ?? 'Sistema' }
          }
        }
      });
      return emitirLink(ordem.id, tx);
    });

    // TODO: disparar e-mail ou mensagem conforme fornecedor.canal.
    return { link: link.url, expiraEm: link.expiraEm, canal: fornecedor.canal, contato: fornecedor.contato };
  });
}
