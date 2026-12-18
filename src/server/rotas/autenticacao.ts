/**
 * Entrada do gestor: e-mail + senha. Abre a mesma sessão por cookie do
 * motorista (sem veículo); o que cada um alcança sai de `avaliarAcesso`
 * (src/shared/acesso.ts), aplicada em toda requisição no index.ts.
 *
 * Erro de e-mail e de senha dão a mesma resposta, e cinco erros seguidos
 * bloqueiam por 15 minutos — a mesma regra da identificação do motorista.
 */

import type { FastifyInstance } from 'fastify';
import { prisma } from '../prisma.js';
import { entrarGestorSchema } from '../../shared/validacao.js';
import { identificacaoBloqueada, registrarTentativa } from '../../shared/identificacao.js';
import { abrirSessao, fecharSessao } from '../sessao.js';
import { conferirSenha } from '../servicos/senha.js';

const RECUSA = 'E-mail ou senha';

export async function rotasAutenticacao(app: FastifyInstance) {
  app.post('/api/entrar', async (req, reply) => {
    const corpo = entrarGestorSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({ erro: 'Dados inválidos.', detalhes: corpo.error.flatten() });
    }
    const { email, senha } = corpo.data;
    const agora = new Date();

    const usuario = await prisma.usuario.findUnique({ where: { email } });
    const gestor = usuario?.ativo && usuario.papel === 'GESTOR' ? usuario : null;

    // Confere mesmo sem gestor, com hash fictício: o tempo não revela se o e-mail existe.
    const senhaConfere = await conferirSenha(senha, gestor?.senhaHash ?? null);
    if (!gestor) return reply.code(401).send({ erro: `${RECUSA} não conferem.` });

    const estado = { tentativasErradas: gestor.tentativasIdentificacao, bloqueadoAte: gestor.identificacaoBloqueadaAte };
    const confere = !identificacaoBloqueada(estado, agora) && senhaConfere;
    const resultado = registrarTentativa(estado, confere, agora, RECUSA);

    await prisma.usuario.update({
      where: { id: gestor.id },
      data: {
        tentativasIdentificacao: resultado.proximo.tentativasErradas,
        identificacaoBloqueadaAte: resultado.proximo.bloqueadoAte
      }
    });

    if (!resultado.ok) return reply.code(401).send({ erro: resultado.motivo });

    abrirSessao(reply, gestor.id, null);
    return { usuario: { id: gestor.id, nome: gestor.nome, papel: gestor.papel } };
  });

  /** Sai de qualquer das duas áreas. */
  app.post('/api/sair', async (_req, reply) => {
    fecharSessao(reply);
    return { ok: true };
  });
}
