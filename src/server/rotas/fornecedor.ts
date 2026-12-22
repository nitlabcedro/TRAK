/**
 * Portal do fornecedor — sem conta, sem senha.
 *
 * O token na URL abre exatamente uma OS. Tudo que o fornecedor vê e faz passa
 * por aqui, e o ator é sempre FORNECEDOR, nunca gestor.
 */

import type { FastifyInstance } from 'fastify';
import { prisma } from '../prisma.js';
import { validarToken } from '../servicos/token.js';
import { concluirOSFornecedorSchema, enviarOrcamentoSchema } from '../../shared/validacao.js';
import { avaliarTransicao, statusVeiculoApos } from '../../shared/os-maquina.js';
import { mudarStatusVeiculo } from '../servicos/status-veiculo.js';
import { paraOrdemServico } from '../mapeadores.js';

const RECUSA = { erro: 'Link inválido, expirado ou revogado.' };

export async function rotasFornecedor(app: FastifyInstance) {
  /** O que o fornecedor enxerga: aquela OS e nada mais. */
  app.get('/api/fornecedor/:token', async (req, reply) => {
    const { token } = req.params as { token: string };
    const valido = await validarToken(token, {
      ip: req.ip,
      userAgent: req.headers['user-agent']
    });
    if (!valido) return reply.code(404).send(RECUSA);

    const ordem = await prisma.ordemServico.findUnique({
      where: { id: valido.ordemId },
      include: {
        veiculo: { select: { placa: true, modelo: true, ano: true, tipo: true } },
        itens: true,
        checklist: { include: { respostas: { include: { item: true } } } }
      }
    });
    if (!ordem) return reply.code(404).send(RECUSA);

    return {
      ordem: { ...paraOrdemServico(ordem), veiculo: ordem.veiculo, itens: ordem.itens },
      naoConformidades:
        ordem.checklist?.respostas
          .filter(r => r.resposta === 'NAO_CONFORME')
          .map(r => ({ item: r.item.nome, critico: r.item.critico, observacao: r.observacao })) ?? [],
      solicitante: 'Setor Transportes — Laboratório Cedro'
    };
  });

  app.post('/api/fornecedor/:token/orcamento', async (req, reply) => {
    const { token } = req.params as { token: string };
    const valido = await validarToken(token, { ip: req.ip, userAgent: req.headers['user-agent'] });
    if (!valido) return reply.code(404).send(RECUSA);

    const corpo = enviarOrcamentoSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({ erro: 'Orçamento inválido.', detalhes: corpo.error.flatten() });
    }

    const ordem = await prisma.ordemServico.findUnique({ where: { id: valido.ordemId } });
    if (!ordem) return reply.code(404).send(RECUSA);

    const total = corpo.data.itens.reduce((s, i) => s + i.valorUnitario * i.quantidade, 0);
    const veredito = avaliarTransicao(
      paraOrdemServico(ordem),
      'AGUARDANDO_APROVACAO',
      { valorOrcado: total },
      'FORNECEDOR'
    );
    if (!veredito.ok) return reply.code(409).send({ erro: veredito.motivo });

    const fornecedor = ordem.fornecedorId
      ? await prisma.fornecedor.findUnique({ where: { id: ordem.fornecedorId } })
      : null;

    await prisma.$transaction(async (tx) => {
      await tx.itemOS.deleteMany({ where: { ordemId: ordem.id } });
      await tx.ordemServico.update({
        where: { id: ordem.id },
        data: {
          estado: 'AGUARDANDO_APROVACAO',
          valorOrcado: total,
          prazoDias: corpo.data.prazoDias ?? null,
          itens: { create: corpo.data.itens },
          historico: {
            create: {
              estado: 'AGUARDANDO_APROVACAO',
              autorNome: fornecedor?.nome ?? 'Fornecedor (link)',
              observacao: corpo.data.observacao ?? null
            }
          }
        }
      });
    });

    return { total, estado: 'AGUARDANDO_APROVACAO' as const };
  });

  /** O fornecedor recebeu o veículo e começou o serviço autorizado. */
  app.post('/api/fornecedor/:token/inicio', async (req, reply) => {
    const { token } = req.params as { token: string };
    const valido = await validarToken(token, { ip: req.ip, userAgent: req.headers['user-agent'] });
    if (!valido) return reply.code(404).send(RECUSA);

    const ordem = await prisma.ordemServico.findUnique({
      where: { id: valido.ordemId },
      include: { fornecedor: true, veiculo: true }
    });
    if (!ordem) return reply.code(404).send(RECUSA);

    const veredito = avaliarTransicao(paraOrdemServico(ordem), 'EM_EXECUCAO', {}, 'FORNECEDOR');
    if (!veredito.ok) return reply.code(409).send({ erro: veredito.motivo });

    await prisma.$transaction(async (tx) => {
      await tx.ordemServico.update({
        where: { id: ordem.id },
        data: {
          estado: 'EM_EXECUCAO',
          historico: { create: { estado: 'EM_EXECUCAO', autorNome: ordem.fornecedor?.nome ?? 'Fornecedor (link)' } }
        }
      });
      // Na oficina, o veículo está em manutenção mesmo que bloqueado (statusVeiculoApos).
      const novo = statusVeiculoApos('EM_EXECUCAO', { bloqueia: false, tipo: ordem.tipo, numero: ordem.numero }, [], ordem.veiculo.status);
      if (novo) await mudarStatusVeiculo(tx, ordem.veiculoId, novo, `OS ${ordem.numero} em execução`, null);
    });

    return { estado: 'EM_EXECUCAO' as const };
  });

  app.post('/api/fornecedor/:token/conclusao', async (req, reply) => {
    const { token } = req.params as { token: string };
    const valido = await validarToken(token, { ip: req.ip, userAgent: req.headers['user-agent'] });
    if (!valido) return reply.code(404).send(RECUSA);

    const corpo = concluirOSFornecedorSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({ erro: 'Dados inválidos.', detalhes: corpo.error.flatten() });
    }
    const { valorRealizado, notaFiscal } = corpo.data;

    const ordem = await prisma.ordemServico.findUnique({ where: { id: valido.ordemId } });
    if (!ordem) return reply.code(404).send(RECUSA);

    const veredito = avaliarTransicao(paraOrdemServico(ordem), 'CONCLUIDA', { valorRealizado, notaFiscal }, 'FORNECEDOR');
    if (!veredito.ok) return reply.code(409).send({ erro: veredito.motivo });

    const fornecedor = ordem.fornecedorId
      ? await prisma.fornecedor.findUnique({ where: { id: ordem.fornecedorId } })
      : null;

    await prisma.ordemServico.update({
      where: { id: ordem.id },
      data: {
        estado: 'CONCLUIDA',
        valorRealizado,
        notaFiscal,
        concluidaEm: new Date(),
        historico: {
          create: { estado: 'CONCLUIDA', autorNome: fornecedor?.nome ?? 'Fornecedor (link)' }
        }
      }
    });

    return { estado: 'CONCLUIDA' as const };
  });
}
