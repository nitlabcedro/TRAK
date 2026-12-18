/**
 * Separação entre as duas áreas da plataforma:
 *
 * - **gestor**: entra com e-mail e senha e usa toda a API;
 * - **motorista** (papel FUNCIONARIO): entra com nome + 3 primeiros dígitos do
 *   CPF e só alcança o que o celular dele usa — a própria situação, a escolha
 *   do veículo e o check-list.
 *
 * O fornecedor não tem conta: o token na URL é conferido pela própria rota.
 * Esta regra é a única lista do que cada um pode chamar; o servidor a aplica
 * em toda requisição, antes de qualquer rota.
 */

export type PapelAcesso = 'GESTOR' | 'FUNCIONARIO';

export type ResultadoAcesso = 'LIVRE' | 'NAO_AUTENTICADO' | 'PROIBIDO';

/** Rotas abertas: entrar, sair, saber quem está logado e o portal do fornecedor. */
const PUBLICAS_EXATAS = new Set([
  '/api/saude',
  '/api/sessao',
  '/api/entrar',
  '/api/sair',
  '/api/identificacao',
  '/api/identificacao/opcoes',
  '/api/identificacao/sair'
]);
const PUBLICAS_PREFIXO = ['/api/fornecedor/'];

/** O que o motorista alcança além das rotas públicas. */
function motoristaAlcanca(metodo: string, caminho: string): boolean {
  if (caminho.startsWith('/api/motorista/')) return true;
  if (metodo === 'GET' && caminho.startsWith('/api/checklists/modelo/')) return true;
  if (metodo === 'POST' && caminho === '/api/checklists') return true;
  return false;
}

/** Caminho sem query string e sem barra final. */
export function caminhoDaUrl(url: string): string {
  const semQuery = url.split('?')[0] ?? '';
  return semQuery.length > 1 ? semQuery.replace(/\/+$/, '') : semQuery;
}

export function avaliarAcesso(papel: PapelAcesso | null, metodo: string, url: string): ResultadoAcesso {
  const caminho = caminhoDaUrl(url);
  const verbo = metodo.toUpperCase();

  // Fora da API (arquivos do front) não é com esta regra.
  if (!caminho.startsWith('/api/')) return 'LIVRE';
  if (PUBLICAS_EXATAS.has(caminho) || PUBLICAS_PREFIXO.some(p => caminho.startsWith(p))) return 'LIVRE';

  if (!papel) return 'NAO_AUTENTICADO';
  if (papel === 'GESTOR') return 'LIVRE';
  return motoristaAlcanca(verbo, caminho) ? 'LIVRE' : 'PROIBIDO';
}

/** E-mail comparado sem espaços e sem diferença de maiúsculas. */
export function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}
