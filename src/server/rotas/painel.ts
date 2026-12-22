/**
 * Painel de gestão à vista e cadastros de apoio.
 *
 * Nenhum indicador é lido do banco: todos saem das funções puras de
 * src/shared/indicadores.ts sobre as linhas do exercício.
 */

import type { FastifyInstance } from 'fastify';
import { prisma } from '../prisma.js';
import { paraMulta, paraOrdemServico, paraVeiculo } from '../mapeadores.js';
import {
  acoesDeHoje,
  calcularIndicadoresFrota,
  calcularIndicadoresMultas,
  custoPorMes
} from '../../shared/indicadores.js';
import { situacaoPreventiva } from '../../shared/dominio.js';
import { mascararCpf } from '../../shared/identificacao.js';
import { exigirGestor } from '../sessao.js';

export async function rotasPainel(app: FastifyInstance) {
  app.get('/api/painel', { preHandler: exigirGestor }, async (req) => {
    const { ano } = req.query as { ano?: string };
    const hoje = new Date();
    const exercicio = Number(ano ?? hoje.getFullYear());
    const inicio = new Date(exercicio, 0, 1);
    const fim = new Date(exercicio + 1, 0, 1);

    const [ordens, veiculos, multas, multasAguardando, impedidas, checklistsSemVisto] = await Promise.all([
      prisma.ordemServico.findMany({
        where: { OR: [{ abertaEm: { gte: inicio, lt: fim } }, { estado: { notIn: ['ENCERRADA', 'CANCELADA', 'REPROVADA'] } }] }
      }),
      prisma.veiculo.findMany({ where: { ativo: true } }),
      prisma.multa.findMany({ where: { cometidaEm: { gte: inicio, lt: fim } } }),
      // A faixa de hoje olha todo prazo correndo, não só as multas do exercício.
      prisma.multa.findMany({ where: { motoristaId: null, estado: { in: ['NOVA', 'NOTIFICADA'] } } }),
      // Motorista retido no pátio por falta de CNH, documento ou EPI, ainda sem visto do setor.
      prisma.checklist.findMany({
        where: { saidaImpedida: true, vistoEm: null },
        include: {
          veiculo: { select: { placa: true } },
          motorista: { include: { usuario: { select: { nome: true } } } },
          respostas: { where: { resposta: 'NAO_CONFORME', item: { tipo: 'PORTE_OBRIGATORIO' } }, include: { item: true } }
        }
      }),
      prisma.checklist.count({ where: { vistoEm: null } })
    ]);

    const saidasImpedidas = impedidas.map(c => ({
      checklistId: c.id,
      placa: c.veiculo.placa,
      motorista: c.motorista.usuario.nome,
      itens: c.respostas.map(r => r.item.nome),
      em: c.criadoEm,
      vistoEm: c.vistoEm
    }));

    const ordensPuras = ordens.map(paraOrdemServico);
    const veiculosPuros = veiculos.map(paraVeiculo);
    const multasPuras = multas.map(paraMulta);

    return {
      exercicio,
      acoesDeHoje: acoesDeHoje(veiculosPuros, multasAguardando.map(paraMulta), hoje, 7, saidasImpedidas),
      checklistsSemVisto,
      frota: calcularIndicadoresFrota(ordensPuras, veiculosPuros, hoje),
      custoMensal: custoPorMes(ordensPuras, exercicio),
      multas: calcularIndicadoresMultas(multasPuras, hoje)
    };
  });

  app.get('/api/veiculos', async () => {
    const hoje = new Date();
    const veiculos = await prisma.veiculo.findMany({ where: { ativo: true }, orderBy: { placa: 'asc' } });
    return veiculos.map(v => {
      const puro = paraVeiculo(v);
      const preventiva = situacaoPreventiva(puro, hoje);
      return { ...puro, kmAteProximaPreventiva: preventiva.kmRestantes, preventiva };
    });
  });

  app.get('/api/veiculos/:id/historico-status', async (req) => {
    const { id } = req.params as { id: string };
    return prisma.historicoStatusVeiculo.findMany({
      where: { veiculoId: Number(id) },
      include: { autor: { select: { nome: true } } },
      orderBy: { em: 'desc' }
    });
  });

  // Por padrão só os ativos (é a lista para direcionar OS); ?todos=1 traz também os inativos.
  app.get('/api/fornecedores', async (req) => {
    const { todos } = req.query as { todos?: string };
    return prisma.fornecedor.findMany({
      where: todos === '1' ? {} : { ativo: true },
      orderBy: { nome: 'asc' },
      include: { _count: { select: { ordens: true } } }
    });
  });

  app.get('/api/motoristas', { preHandler: exigirGestor }, async () => {
    const motoristas = await prisma.motorista.findMany({
      include: {
        usuario: {
          select: { id: true, nome: true, email: true, matricula: true, identificacaoBloqueadaAte: true }
        }
      },
      orderBy: { id: 'asc' }
    });
    // O CPF completo não sai do servidor: a lista mostra o começo (o que o motorista digita) e o fim.
    const agora = new Date();
    return motoristas.map(({ cpf, usuario: { identificacaoBloqueadaAte, ...usuario }, ...m }) => ({
      ...m,
      cpfMascarado: mascararCpf(cpf),
      usuario: {
        ...usuario,
        bloqueadoAte: identificacaoBloqueadaAte && identificacaoBloqueadaAte > agora ? identificacaoBloqueadaAte : null
      }
    }));
  });
}
