/**
 * Cadastros do gestor: veículos, fornecedores e motoristas.
 */

import type { FastifyInstance } from 'fastify';
import { prisma } from '../prisma.js';
import { exigirGestor } from '../sessao.js';
import { cadastrarMotoristaSchema, fornecedorSchema, veiculoSchema } from '../../shared/validacao.js';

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
}
