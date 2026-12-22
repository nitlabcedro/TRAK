/**
 * Check-list (formulários FOR.TRA.0001 e FOR.TRA.0004).
 *
 * É aqui que o hodômetro entra no sistema e que nascem as OS corretivas.
 * Tudo acontece numa transação: ou o check-list, a leitura, as avarias, a
 * posse do veículo e a OS entram juntos, ou nada entra.
 */

import type { FastifyInstance } from 'fastify';
import { prisma } from '../prisma.js';
import { enviarChecklistSchema } from '../../shared/validacao.js';
import { abrePosse, avaliarChecklist, avaliarPosseNaSaida, avaliarVisto } from '../../shared/checklist.js';
import { mudarStatusVeiculo } from '../servicos/status-veiculo.js';
import { exigirGestor } from '../sessao.js';

const DETALHE = {
  veiculo: { select: { id: true, placa: true, modelo: true, tipo: true } },
  motorista: { include: { usuario: { select: { nome: true } } } },
  modelo: { select: { nome: true, codigo: true, revisao: true } },
  respostas: { include: { item: true }, orderBy: { item: { ordem: 'asc' } } },
  avarias: true,
  vistoPor: { select: { nome: true } },
  ordemGerada: { select: { id: true, numero: true, estado: true } }
} as const;

export async function rotasChecklists(app: FastifyInstance) {
  // Conferência do Setor de Transporte: só o gestor lê os check-lists de todos.
  app.get('/api/checklists', { preHandler: exigirGestor }, async (req) => {
    const { veiculoId, limite, semVisto } = req.query as Record<string, string | undefined>;
    return prisma.checklist.findMany({
      where: {
        ...(veiculoId ? { veiculoId: Number(veiculoId) } : {}),
        ...(semVisto === '1' ? { vistoEm: null } : {})
      },
      include: DETALHE,
      orderBy: { criadoEm: 'desc' },
      take: Math.min(Number(limite ?? 50), 200)
    });
  });

  app.get('/api/checklists/:id', { preHandler: exigirGestor }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const checklist = await prisma.checklist.findUnique({ where: { id: Number(id) }, include: DETALHE });
    if (!checklist) return reply.code(404).send({ erro: 'Check-list não encontrado.' });
    return checklist;
  });

  app.post('/api/checklists/:id/visto', { preHandler: exigirGestor }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const checklist = await prisma.checklist.findUnique({ where: { id: Number(id) } });
    if (!checklist) return reply.code(404).send({ erro: 'Check-list não encontrado.' });

    const veredito = avaliarVisto(checklist);
    if (!veredito.ok) return reply.code(409).send({ erro: veredito.motivo });

    // updateMany com vistoEm nulo: dois gestores ao mesmo tempo não sobrescrevem um ao outro.
    const { count } = await prisma.checklist.updateMany({
      where: { id: checklist.id, vistoEm: null },
      data: { vistoEm: new Date(), vistoPorId: req.usuario?.id ?? null }
    });
    if (count === 0) return reply.code(409).send({ erro: 'Este check-list já recebeu o visto do Setor de Transporte.' });
    return prisma.checklist.findUnique({ where: { id: checklist.id }, include: DETALHE });
  });

  app.get('/api/checklists/modelo/:tipoVeiculo', async (req, reply) => {
    const { tipoVeiculo } = req.params as { tipoVeiculo: string };
    const modelo = await prisma.modeloChecklist.findFirst({
      where: { tipoVeiculo: tipoVeiculo.toUpperCase() as never, ativo: true },
      include: { itens: { orderBy: { ordem: 'asc' } } }
    });
    if (!modelo) return reply.code(404).send({ erro: 'Nenhum modelo ativo para este tipo de veículo.' });
    return modelo;
  });

  app.post('/api/checklists', async (req, reply) => {
    const corpo = enviarChecklistSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({ erro: 'Dados inválidos.', detalhes: corpo.error.flatten() });
    }
    const { veiculoId, modeloId, momento, km, respostas, nivelCombustivel, avarias, observacoes } = corpo.data;

    const motoristaId = req.usuario?.motoristaId;
    if (!motoristaId) return reply.code(403).send({ erro: 'Apenas um motorista cadastrado pode enviar check-list.' });
    // A placa vem do veículo escolhido depois da identificação: não dá para preencher pelo carro de outro.
    if (req.usuario?.veiculoId !== veiculoId) {
      return reply.code(403).send({ erro: 'Este check-list é de outro veículo. Escolha o veículo certo na lista.' });
    }

    const [veiculo, modelo] = await Promise.all([
      prisma.veiculo.findUnique({ where: { id: veiculoId } }),
      prisma.modeloChecklist.findUnique({
        where: { id: modeloId },
        include: { itens: { orderBy: { ordem: 'asc' } } }
      })
    ]);
    if (!veiculo) return reply.code(404).send({ erro: 'Veículo não encontrado.' });
    if (!modelo) return reply.code(404).send({ erro: 'Modelo de check-list não encontrado.' });
    if (modelo.tipoVeiculo !== veiculo.tipo) {
      return reply.code(422).send({ erro: 'Este modelo de check-list é de outro tipo de veículo.' });
    }

    const avaliacao = avaliarChecklist({
      veiculoKmAtual: veiculo.km,
      kmInformado: km,
      momento,
      tipoVeiculo: veiculo.tipo,
      nivelCombustivel,
      itens: modelo.itens,
      respostas,
      avarias
    });

    if (!avaliacao.valido) {
      return reply.code(422).send({ erro: 'Check-list incompleto.', problemas: avaliacao.erros });
    }

    const resultado = await prisma.$transaction(async (tx) => {
      if (momento === 'SAIDA') {
        // Trava a linha do veículo: duas saídas ao mesmo tempo entram em fila, e a segunda já vê a posse da primeira.
        await tx.$queryRaw`SELECT id FROM "Veiculo" WHERE id = ${veiculoId} FOR UPDATE`;
        const aberta = await tx.posseVeiculo.findFirst({
          where: { veiculoId, fimEm: null },
          orderBy: { inicioEm: 'desc' }
        });
        const posse = avaliarPosseNaSaida(aberta, motoristaId);
        if (!posse.ok) return { recusa: posse.motivo };
        if (posse.encerraAnterior) {
          await tx.posseVeiculo.updateMany({ where: { veiculoId, motoristaId, fimEm: null }, data: { fimEm: new Date() } });
        }
      }

      const checklist = await tx.checklist.create({
        data: {
          veiculoId,
          modeloId,
          motoristaId,
          momento,
          km,
          nivelCombustivel,
          observacoes: observacoes || null,
          saidaImpedida: avaliacao.impedeSaida,
          respostas: {
            create: respostas.map(r => ({
              itemId: r.itemId,
              resposta: r.resposta,
              observacao: r.observacao ?? null,
              fotoUrl: r.fotoUrl ?? null
            }))
          },
          avarias: {
            create: avarias.map(a => ({ regiao: a.regiao, tipo: a.tipo, observacao: a.observacao || null }))
          }
        }
      });

      await tx.leituraHodometro.create({
        data: { veiculoId, km, origem: `Check-list de ${momento.toLowerCase()}` }
      });

      await tx.veiculo.update({ where: { id: veiculoId }, data: { km } });

      if (avaliacao.bloqueiaVeiculo) {
        await mudarStatusVeiculo(
          tx,
          veiculoId,
          'BLOQUEADO',
          `Item crítico reprovado no check-list: ${avaliacao.criticos.map(c => c.item.nome).join(', ')}`,
          req.usuario?.id ?? null
        );
      }

      // A posse nasce no check-list de saída (se o veículo e o motorista podem
      // sair) e fecha no de retorno.
      if (abrePosse(momento, avaliacao.bloqueiaVeiculo || avaliacao.impedeSaida, veiculo.status)) {
        await tx.posseVeiculo.create({
          data: { veiculoId, motoristaId, inicioEm: new Date(), checklistSaidaId: checklist.id }
        });
      } else if (momento === 'RETORNO') {
        const aberta = await tx.posseVeiculo.findFirst({
          where: { veiculoId, motoristaId, fimEm: null },
          orderBy: { inicioEm: 'desc' }
        });
        if (aberta) {
          await tx.posseVeiculo.update({
            where: { id: aberta.id },
            data: { fimEm: new Date(), checklistRetornoId: checklist.id }
          });
        }
      }

      let ordem = null;
      if (avaliacao.geraOrdemServico) {
        ordem = await tx.ordemServico.create({
          data: {
            veiculoId,
            checklistId: checklist.id,
            tipo: 'CORRETIVA',
            descricao: avaliacao.descricaoOS ?? 'Não conformidade em check-list',
            origem: `Check-list de ${momento.toLowerCase()}`,
            historico: {
              create: { estado: 'SOLICITADA', autorId: req.usuario?.id ?? null, autorNome: req.usuario?.nome ?? 'Motorista' }
            }
          }
        });
      }

      return { checklist, ordem };
    });
    if ('recusa' in resultado) return reply.code(409).send({ erro: resultado.recusa });

    if (avaliacao.bloqueiaVeiculo) {
      // O painel mostra o bloqueio na faixa "exige ação hoje"; o log deixa rastro para alerta externo.
      req.log.warn(
        { veiculoId, placa: veiculo.placa, itens: avaliacao.criticos.map(c => c.item.nome) },
        'Veículo bloqueado por item crítico no check-list'
      );
    }

    return reply.code(201).send({
      checklistId: resultado.checklist.id,
      ordemGerada: resultado.ordem ? { id: resultado.ordem.id, numero: resultado.ordem.numero } : null,
      veiculoBloqueado: avaliacao.bloqueiaVeiculo,
      itensCriticos: avaliacao.criticos.map(c => c.item.nome),
      saidaImpedida: avaliacao.impedeSaida,
      pendenciasPorte: avaliacao.pendenciasPorte.map(p => p.item.nome),
      kmRodado: avaliacao.kmRodadoDesdeUltimaLeitura
    });
  });
}
