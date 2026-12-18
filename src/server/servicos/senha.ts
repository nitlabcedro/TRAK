/**
 * Senha do gestor: scrypt com sal aleatório, comparação em tempo constante.
 * Formato guardado: `scrypt$<sal hex>$<hash hex>`.
 */

import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb) as (senha: string, sal: Buffer, tamanho: number) => Promise<Buffer>;
const TAMANHO = 64;

export async function gerarHashSenha(senha: string): Promise<string> {
  const sal = randomBytes(16);
  const hash = await scrypt(senha, sal, TAMANHO);
  return `scrypt$${sal.toString('hex')}$${hash.toString('hex')}`;
}

/** Conferido quando o e-mail não existe: o tempo de resposta não denuncia quem existe. */
const HASH_FICTICIO = `scrypt$${'0'.repeat(32)}$${'0'.repeat(TAMANHO * 2)}`;

export async function conferirSenha(senha: string, guardado: string | null): Promise<boolean> {
  const [algoritmo, salHex, hashHex] = (guardado ?? HASH_FICTICIO).split('$');
  if (algoritmo !== 'scrypt' || !salHex || !hashHex) return false;
  const esperado = Buffer.from(hashHex, 'hex');
  const obtido = await scrypt(senha, Buffer.from(salHex, 'hex'), esperado.length);
  return guardado !== null && obtido.length === esperado.length && timingSafeEqual(obtido, esperado);
}
