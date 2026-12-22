/**
 * Identificação do motorista, em dois passos:
 *
 * 1. nome na lista + senha → abre a sessão sem veículo;
 * 2. escolhe o veículo entre os disponíveis (ou o que ele mesmo tirou e vai
 *    devolver) → a sessão passa a valer para aquele veículo.
 *
 * Os motoristas não têm e-mail corporativo, então não há SSO. Todos começam com
 * a senha padrão (servicos/senha.ts) e o gestor redefine a de cada um. O bloqueio
 * por tentativas e a lista de veículos vêm de src/shared/identificacao.ts.
 */

import type { FastifyInstance } from 'fastify';
import { prisma } from '../prisma.js';
import { escolherVeiculoSchema, identificarMotoristaSchema } from '../../shared/validacao.js';
import {
  identificacaoBloqueada,
  podeEscolherVeiculo,
  registrarTentativa,
  veiculosParaMotorista
} from '../../shared/identificacao.js';
import { abrirSessao, fecharSessao } from '../sessao.js';
import { conferirSenha } from '../servicos/senha.js';

/** Mesma mensagem para usuário inexistente e senha errada: não revela quem existe. */
const RECUSA_GENERICA = 'Nome ou senha não conferem.';

const CAMPOS_VEICULO = { id: true, placa: true, modelo: true, tipo: true, status: true, km: true } as const;

export async function rotasIdentificacao(app: FastifyInstance) {
  /** Nomes para a lista da tela de entrada. Rota pública: não expõe CPF nem veículos. */
  app.get('/api/identificacao/opcoes', async () => {
    const motoristas = await prisma.usuario.findMany({
      where: { ativo: true, papel: 'FUNCIONARIO', motorista: { isNot: null } },
      select: { id: true, nome: true },
      orderBy: { nome: 'asc' }
    });
    return { motoristas: motoristas.map(m => ({ usuarioId: m.id, nome: m.nome })) };
  });

  app.post('/api/identificacao', async (req, reply) => {
    const corpo = identificarMotoristaSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({ erro: 'Dados inválidos.', detalhes: corpo.error.flatten() });
    }
    const { usuarioId, senha } = corpo.data;
    const agora = new Date();

    const usuario = await prisma.usuario.findUnique({ where: { id: usuarioId }, include: { motorista: true } });
    // Confere sempre, mesmo sem usuário: o tempo de resposta não denuncia quem existe.
    const senhaConfere = await conferirSenha(senha, usuario?.senhaHash ?? null);
    if (!usuario || !usuario.ativo || !usuario.motorista) {
      return reply.code(401).send({ erro: RECUSA_GENERICA });
    }

    const estado = { tentativasErradas: usuario.tentativasIdentificacao, bloqueadoAte: usuario.identificacaoBloqueadaAte };
    // Bloqueado: recusa mesmo com a senha certa.
    const confere = !identificacaoBloqueada(estado, agora) && senhaConfere;
    const resultado = registrarTentativa(estado, confere, agora);

    await prisma.usuario.update({
      where: { id: usuario.id },
      data: {
        tentativasIdentificacao: resultado.proximo.tentativasErradas,
        identificacaoBloqueadaAte: resultado.proximo.bloqueadoAte
      }
    });

    if (!resultado.ok) return reply.code(401).send({ erro: resultado.motivo });

    abrirSessao(reply, usuario.id, null);
    return { usuario: { id: usuario.id, nome: usuario.nome, papel: usuario.papel } };
  });

  /** Veículos que o motorista identificado pode escolher. */
  app.get('/api/motorista/veiculos', async (req, reply) => {
    const motoristaId = req.usuario?.motoristaId;
    if (!motoristaId) return reply.code(401).send({ erro: 'Identifique-se com nome e senha.' });
    return opcoesDeVeiculo(motoristaId);
  });

  app.post('/api/motorista/veiculo', async (req, reply) => {
    const usuario = req.usuario;
    if (!usuario?.motoristaId) return reply.code(401).send({ erro: 'Identifique-se com nome e senha.' });
    const corpo = escolherVeiculoSchema.safeParse(req.body);
    if (!corpo.success) return reply.code(400).send({ erro: 'Escolha um veículo.' });

    const opcoes = await opcoesDeVeiculo(usuario.motoristaId);
    if (!podeEscolherVeiculo(corpo.data.veiculoId, opcoes)) {
      return reply.code(409).send({ erro: 'Este veículo não está disponível. Escolha outro da lista.' });
    }
    abrirSessao(reply, usuario.id, corpo.data.veiculoId);
    return { ok: true };
  });

  /** Volta à escolha de veículo sem sair. */
  app.post('/api/motorista/trocar-veiculo', async (req, reply) => {
    if (!req.usuario?.motoristaId) return reply.code(401).send({ erro: 'Identifique-se com nome e senha.' });
    abrirSessao(reply, req.usuario.id, null);
    return { ok: true };
  });

  app.post('/api/identificacao/sair', async (_req, reply) => {
    fecharSessao(reply);
    return { ok: true };
  });

  /** Quem está usando a aplicação agora. */
  app.get('/api/sessao', async (req, reply) => {
    if (!req.usuario) return reply.code(401).send({ erro: 'Não identificado.' });
    return { usuario: req.usuario };
  });

  /**
   * O que o celular do motorista precisa: o veículo escolhido, se o próximo
   * check-list é de saída ou de retorno, e as OS abertas daquele veículo.
   * Identificado mas sem veículo: 409, e a tela mostra a escolha.
   */
  app.get('/api/motorista/situacao', async (req, reply) => {
    const usuario = req.usuario;
    if (!usuario?.motoristaId) return reply.code(401).send({ erro: 'Identifique-se com nome e senha.' });
    if (!usuario.veiculoId) return reply.code(409).send({ erro: 'Escolha o veículo.', semVeiculo: true });

    const [veiculo, posseAberta, ordens] = await Promise.all([
      prisma.veiculo.findUnique({ where: { id: usuario.veiculoId }, select: CAMPOS_VEICULO }),
      prisma.posseVeiculo.findFirst({
        where: { veiculoId: usuario.veiculoId, motoristaId: usuario.motoristaId, fimEm: null },
        orderBy: { inicioEm: 'desc' }
      }),
      prisma.ordemServico.findMany({
        where: { veiculoId: usuario.veiculoId, estado: { notIn: ['ENCERRADA', 'CANCELADA', 'REPROVADA'] } },
        select: { id: true, numero: true, estado: true, tipo: true, descricao: true, abertaEm: true },
        orderBy: { abertaEm: 'desc' }
      })
    ]);
    if (!veiculo) return reply.code(404).send({ erro: 'Veículo não encontrado.' });

    return {
      motorista: { nome: usuario.nome },
      veiculo,
      // Com a posse aberta, o próximo check-list fecha o período: é o de retorno.
      momentoSugerido: posseAberta ? 'RETORNO' : 'SAIDA',
      saidaEm: posseAberta?.inicioEm ?? null,
      ordens
    };
  });
}

async function opcoesDeVeiculo(motoristaId: number) {
  const [veiculos, posses] = await Promise.all([
    prisma.veiculo.findMany({ where: { ativo: true }, select: CAMPOS_VEICULO, orderBy: { placa: 'asc' } }),
    prisma.posseVeiculo.findMany({ where: { fimEm: null }, select: { veiculoId: true, motoristaId: true } })
  ]);
  return veiculosParaMotorista(veiculos, posses, motoristaId);
}
