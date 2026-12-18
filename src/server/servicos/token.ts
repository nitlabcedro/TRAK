/**
 * Acesso do fornecedor sem conta.
 *
 * Um token aleatório por OS, enviado por e-mail ou WhatsApp. O banco guarda só
 * o HMAC — vazamento da tabela não dá acesso a nada. O link é revogável e
 * expira sozinho.
 */

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '../prisma.js';

/** O cliente normal ou o de uma transação em curso. */
type Cliente = Prisma.TransactionClient;

const SEGREDO = process.env.TOKEN_SECRET ?? 'desenvolvimento-apenas';
const VALIDADE_DIAS = Number(process.env.TOKEN_VALIDADE_DIAS ?? 14);

if (process.env.NODE_ENV === 'production' && SEGREDO === 'desenvolvimento-apenas') {
  throw new Error('Defina TOKEN_SECRET antes de subir em produção.');
}

export function hashDoToken(token: string): string {
  return createHmac('sha256', SEGREDO).update(token).digest('hex');
}

export interface LinkFornecedor {
  token: string;
  url: string;
  expiraEm: Date;
}

/** Gera o link de uma OS. O token em claro só existe aqui e na mensagem enviada. */
export async function emitirLink(ordemId: number, cliente: Cliente = prisma): Promise<LinkFornecedor> {
  const token = randomBytes(32).toString('base64url');
  const expiraEm = new Date();
  expiraEm.setDate(expiraEm.getDate() + VALIDADE_DIAS);

  await cliente.tokenAcessoOS.create({
    data: { ordemId, hash: hashDoToken(token), expiraEm }
  });

  const base = process.env.APP_URL ?? 'http://localhost:5180';
  return { token, url: `${base}/fornecedor/${token}`, expiraEm };
}

export interface TokenValido {
  ordemId: number;
  tokenId: number;
}

/** Resolve o token e registra o acesso. Devolve null para inválido, expirado ou revogado. */
export async function validarToken(
  token: string,
  rastro: { ip?: string; userAgent?: string } = {}
): Promise<TokenValido | null> {
  if (!token || token.length < 20) return null;

  const registro = await prisma.tokenAcessoOS.findUnique({
    where: { hash: hashDoToken(token) }
  });
  if (!registro) return null;
  if (registro.revogadoEm) return null;
  if (registro.expiraEm.getTime() < Date.now()) return null;

  // defesa extra contra comparação por tempo em caminhos futuros
  const esperado = Buffer.from(registro.hash);
  const recebido = Buffer.from(hashDoToken(token));
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return null;

  await prisma.acessoToken.create({
    data: {
      tokenId: registro.id,
      ip: rastro.ip ?? null,
      userAgent: rastro.userAgent?.slice(0, 300) ?? null
    }
  });

  return { ordemId: registro.ordemId, tokenId: registro.id };
}

export async function revogarTokensDaOrdem(ordemId: number, cliente: Cliente = prisma): Promise<void> {
  await cliente.tokenAcessoOS.updateMany({
    where: { ordemId, revogadoEm: null },
    data: { revogadoEm: new Date() }
  });
}
