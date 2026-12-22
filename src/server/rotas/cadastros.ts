/**
 * Cadastros do gestor: veículos, fornecedores e motoristas.
 */

import type { FastifyInstance } from 'fastify';
import { numero, prisma } from '../prisma.js';
import { exigirGestor } from '../sessao.js';
import { ativarFornecedorSchema, cadastrarMotoristaSchema, fornecedorSchema, redefinirSenhaSchema, veiculoSchema } from '../../shared/validacao.js';
import { avaliarRedefinicaoSenha } from '../../shared/identificacao.js';
import { ESTADOS_COM_FORNECEDOR, avaliarAtivacaoFornecedor, indicadoresFornecedor } from '../../shared/fornecedores.js';
import { SENHA_PADRAO_USUARIOS, gerarHashSenha } from '../servicos/senha.js';

export async function rotasCadastros(app: FastifyInstance) {
  app.post('/api/veiculos', { preHandler: exigirGestor }, async (req, reply) => {
    const corpo = veiculoSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({ erro: 'Dados inválidos.', detalhes: corpo.error.flatten() });
    }
    const placa = corpo.data.placa.replace('-', '').replace(/^(.{3})/, '$1-');
    if (await prisma.veiculo.findUnique({ where: { placa } })) {
      return reply.code(409).send({ erro: `A placa ${placa} já está cadastrada.` });
    }

    // A leitura do cadastro é a primeira do hodômetro; daí em diante, só check-list e devolução de OS.
    const veiculo = await prisma.$transaction(async (tx) => {
      const criado = await tx.veiculo.create({
        data: {
          ...corpo.data,
          placa,
          kmInicioAno: corpo.data.km,
          ultimaPreventivaEm: corpo.data.ultimaPreventivaEm ?? null,
          intervaloMeses: corpo.data.intervaloMeses ?? null
        }
      });
      await tx.leituraHodometro.create({ data: { veiculoId: criado.id, km: criado.km, origem: 'Cadastro do veículo' } });
      return criado;
    });
    return reply.code(201).send(veiculo);
  });

  app.post('/api/fornecedores', { preHandler: exigirGestor }, async (req, reply) => {
    const corpo = fornecedorSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({ erro: 'Dados inválidos.', detalhes: corpo.error.flatten() });
    }
    return reply.code(201).send(await prisma.fornecedor.create({ data: corpo.data }));
  });

  /** Ficha do fornecedor: dados, OS que recebeu e o desempenho (shared/fornecedores.ts). */
  app.get('/api/fornecedores/:id', { preHandler: exigirGestor }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const fornecedor = await prisma.fornecedor.findUnique({
      where: { id: Number(id) || 0 },
      include: {
        ordens: {
          orderBy: { abertaEm: 'desc' },
          include: {
            veiculo: { select: { placa: true, modelo: true } },
            // Quando foi direcionada a esta oficina: a primeira linha DIRECIONADA do histórico.
            historico: { where: { estado: 'DIRECIONADA' }, orderBy: { em: 'asc' }, take: 1, select: { em: true } }
          }
        }
      }
    });
    if (!fornecedor) return reply.code(404).send({ erro: 'Fornecedor não encontrado.' });

    const { ordens, ...dados } = fornecedor;
    const lista = ordens.map(({ historico, veiculo, ...o }) => ({
      id: o.id,
      numero: o.numero,
      tipo: o.tipo,
      estado: o.estado,
      descricao: o.descricao,
      veiculo,
      valorOrcado: numero(o.valorOrcado),
      valorRealizado: numero(o.valorRealizado),
      abertaEm: o.abertaEm,
      direcionadaEm: historico[0]?.em ?? null,
      concluidaEm: o.concluidaEm,
      encerradaEm: o.encerradaEm
    }));
    return { ...dados, ordens: lista, indicadores: indicadoresFornecedor(lista) };
  });

  app.put('/api/fornecedores/:id', { preHandler: exigirGestor }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const corpo = fornecedorSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({ erro: 'Dados inválidos.', detalhes: corpo.error.flatten() });
    }
    const existe = await prisma.fornecedor.findUnique({ where: { id: Number(id) || 0 }, select: { id: true } });
    if (!existe) return reply.code(404).send({ erro: 'Fornecedor não encontrado.' });
    // Links já enviados continuam valendo: o token é da OS, não do contato.
    return prisma.fornecedor.update({ where: { id: existe.id }, data: corpo.data });
  });

  app.post('/api/fornecedores/:id/ativo', { preHandler: exigirGestor }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const corpo = ativarFornecedorSchema.safeParse(req.body);
    if (!corpo.success) return reply.code(400).send({ erro: corpo.error.issues[0]?.message ?? 'Dados inválidos.' });

    const fornecedor = await prisma.fornecedor.findUnique({ where: { id: Number(id) || 0 }, select: { id: true } });
    if (!fornecedor) return reply.code(404).send({ erro: 'Fornecedor não encontrado.' });

    const emAndamento = await prisma.ordemServico.count({
      where: { fornecedorId: fornecedor.id, estado: { in: [...ESTADOS_COM_FORNECEDOR] } }
    });
    const veredito = avaliarAtivacaoFornecedor(corpo.data.ativo, emAndamento);
    if (!veredito.ok) return reply.code(409).send({ erro: veredito.motivo });

    return prisma.fornecedor.update({ where: { id: fornecedor.id }, data: { ativo: corpo.data.ativo } });
  });

  app.post('/api/motoristas', { preHandler: exigirGestor }, async (req, reply) => {
    const corpo = cadastrarMotoristaSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({ erro: 'Dados inválidos.', detalhes: corpo.error.flatten() });
    }
    const { nome, matricula, cnh, cnhValidade, setor, cpf } = corpo.data;
    if (await prisma.usuario.findUnique({ where: { matricula } })) {
      return reply.code(409).send({ erro: `A matrícula ${matricula} já está cadastrada.` });
    }
    if (await prisma.motorista.findUnique({ where: { cpf } })) {
      return reply.code(409).send({ erro: 'Este CPF já está cadastrado para outro motorista.' });
    }

    const usuario = await prisma.usuario.create({
      data: {
        nome,
        matricula,
        papel: 'FUNCIONARIO',
        // Todo motorista novo começa com a senha padrão; o gestor redefine depois.
        senhaHash: await gerarHashSenha(SENHA_PADRAO_USUARIOS),
        motorista: { create: { cpf, cnh, cnhValidade, setor } }
      },
      select: { id: true, nome: true, matricula: true }
    });
    return reply.code(201).send(usuario);
  });

  /** Destrava um motorista bloqueado por tentativas erradas, sem esperar os 15 minutos. */
  app.post('/api/usuarios/:id/desbloquear', { preHandler: exigirGestor }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const usuario = await prisma.usuario.findUnique({ where: { id: Number(id) } });
    if (!usuario) return reply.code(404).send({ erro: 'Usuário não encontrado.' });
    await prisma.usuario.update({
      where: { id: usuario.id },
      data: { tentativasIdentificacao: 0, identificacaoBloqueadaAte: null }
    });
    req.log.info({ usuarioId: usuario.id, por: req.usuario?.id }, 'Identificação desbloqueada pelo gestor');
    return { ok: true };
  });

  /**
   * O gestor digita a nova senha de um usuário. A do administrador fica de fora
   * (avaliarRedefinicaoSenha). Redefinir também desfaz um bloqueio por tentativas:
   * quem esqueceu a senha costuma ter errado algumas vezes antes de pedir.
   */
  app.post('/api/usuarios/:id/senha', { preHandler: exigirGestor }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const corpo = redefinirSenhaSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({ erro: corpo.error.issues[0]?.message ?? 'Senha inválida.' });
    }
    const usuario = await prisma.usuario.findUnique({ where: { id: Number(id) } });
    if (!usuario) return reply.code(404).send({ erro: 'Usuário não encontrado.' });

    const avaliacao = avaliarRedefinicaoSenha(usuario, corpo.data.senha);
    if (!avaliacao.ok) return reply.code(422).send({ erro: avaliacao.motivo });

    await prisma.usuario.update({
      where: { id: usuario.id },
      data: {
        senhaHash: await gerarHashSenha(corpo.data.senha),
        tentativasIdentificacao: 0,
        identificacaoBloqueadaAte: null
      }
    });
    // Nunca registrar a senha: só quem teve a senha trocada e por quem.
    req.log.info({ usuarioId: usuario.id, por: req.usuario?.id }, 'Senha redefinida pelo gestor');
    return { ok: true };
  });
}
