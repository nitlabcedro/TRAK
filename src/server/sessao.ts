/**
 * Sessão por cookie assinado (HMAC do @fastify/cookie).
 *
 * O cookie leva usuário, veículo escolhido depois da identificação e validade. Não
 * há tabela de sessão: revogar um motorista é desativá-lo,
 * e a sessão vence sozinha no fim do turno.
 */

import type { FastifyReply, FastifyRequest } from 'fastify';

export const COOKIE_SESSAO = 'sessao';
const DURACAO_HORAS = 12;

export interface DadosSessao {
  usuarioId: number;
  veiculoId: number | null;
  expiraEm: number;
}

export function abrirSessao(reply: FastifyReply, usuarioId: number, veiculoId: number | null): void {
  const expiraEm = Date.now() + DURACAO_HORAS * 3_600_000;
  reply.setCookie(COOKIE_SESSAO, `${usuarioId}:${veiculoId ?? 0}:${expiraEm}`, {
    path: '/',
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    signed: true,
    expires: new Date(expiraEm)
  });
}

export function fecharSessao(reply: FastifyReply): void {
  reply.clearCookie(COOKIE_SESSAO, { path: '/' });
}

export function lerSessao(req: FastifyRequest): DadosSessao | null {
  const bruto = req.cookies[COOKIE_SESSAO];
  if (!bruto) return null;

  const assinado = req.unsignCookie(bruto);
  if (!assinado.valid || !assinado.value) return null;

  const [usuario, veiculo, expira] = assinado.value.split(':').map(Number);
  if (!usuario || expira == null || Number.isNaN(expira) || expira < Date.now()) return null;

  return { usuarioId: usuario, veiculoId: veiculo ? veiculo : null, expiraEm: expira };
}

/** preHandler: só o gestor passa. */
export async function exigirGestor(req: FastifyRequest, reply: FastifyReply) {
  if (req.usuario?.papel !== 'GESTOR') {
    return reply.code(403).send({ erro: 'Apenas o gestor de transportes pode fazer isto.' });
  }
}
