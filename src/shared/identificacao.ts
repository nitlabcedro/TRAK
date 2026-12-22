/**
 * Identificação do motorista: nome na lista + senha. Depois de identificado,
 * ele escolhe o veículo entre os disponíveis.
 *
 * Os motoristas não têm e-mail corporativo. Todos começam com a mesma senha
 * padrão (a do servidor, `SENHA_PADRAO_USUARIOS`), sem troca obrigatória; o
 * gestor redefine a de cada um. Como a senha padrão é conhecida, o bloqueio
 * por tentativas é duro e mora aqui, testado; o servidor só grava o resultado.
 */

import type { Papel, StatusVeiculo } from './dominio.js';

export const MAX_TENTATIVAS = 5;
export const BLOQUEIO_MINUTOS = 15;

/* ---------------------------------------------------------------- senha */

export const TAMANHO_MINIMO_SENHA = 6;
export const TAMANHO_MAXIMO_SENHA = 200;

/** O que impede a senha de ser usada, ou null se ela serve. Espaço conta como caractere. */
export function problemaNaSenha(senha: string): string | null {
  if (senha.trim().length === 0) return 'Informe a nova senha.';
  if (senha.length < TAMANHO_MINIMO_SENHA) return `A senha precisa de pelo menos ${TAMANHO_MINIMO_SENHA} caracteres.`;
  if (senha.length > TAMANHO_MAXIMO_SENHA) return `A senha pode ter no máximo ${TAMANHO_MAXIMO_SENHA} caracteres.`;
  return null;
}

export type ResultadoRedefinicao = { ok: true } | { ok: false; motivo: string };

/**
 * O gestor redefine a senha de um usuário digitando a nova.
 * A conta do administrador (papel GESTOR) fica de fora: ela tem senha própria,
 * fora da senha padrão, e não é trocada por esta tela.
 */
export function avaliarRedefinicaoSenha(alvo: { papel: Papel; ativo: boolean }, novaSenha: string): ResultadoRedefinicao {
  if (alvo.papel === 'GESTOR') {
    return { ok: false, motivo: 'A senha do administrador não é redefinida por aqui.' };
  }
  if (!alvo.ativo) return { ok: false, motivo: 'Este usuário está inativo.' };
  const problema = problemaNaSenha(novaSenha);
  return problema ? { ok: false, motivo: problema } : { ok: true };
}

/* ------------------------------------------------------------------- CPF */

export const normalizarCpf = (cpf: string): string => cpf.replace(/\D/g, '');

/** CPF com 11 dígitos e os dois dígitos verificadores corretos. */
export function cpfValido(entrada: string): boolean {
  const cpf = normalizarCpf(entrada);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digito = (base: string) => {
    const soma = [...base].reduce((acc, d, i) => acc + Number(d) * (base.length + 1 - i), 0);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return digito(cpf.slice(0, 9)) === Number(cpf[9]) && digito(cpf.slice(0, 10)) === Number(cpf[10]);
}

/** Para listagens: mostra só o começo e o fim do CPF. */
export function mascararCpf(cpf: string | null): string {
  const d = normalizarCpf(cpf ?? '');
  return d.length === 11 ? `${d.slice(0, 3)}.***.***-${d.slice(9)}` : '—';
}

/* ------------------------------------------------- tentativas e bloqueio */

export interface EstadoTentativas {
  tentativasErradas: number;
  bloqueadoAte: Date | null;
}

export type ResultadoTentativa =
  | { ok: true; proximo: EstadoTentativas }
  | { ok: false; motivo: string; proximo: EstadoTentativas };

export function identificacaoBloqueada(estado: EstadoTentativas, agora: Date): boolean {
  return estado.bloqueadoAte != null && estado.bloqueadoAte > agora;
}

/**
 * Aplica uma tentativa. Bloqueado, recusa mesmo com a senha certa: senão o
 * bloqueio não protegeria nada. Acerto zera a contagem.
 *
 * `recusa` nomeia o que não conferiu: "Nome ou senha" na entrada do motorista,
 * "E-mail ou senha" na do gestor. A mesma mensagem vale para usuário
 * inexistente e dado errado, para não revelar quem existe.
 */
export function registrarTentativa(
  estado: EstadoTentativas,
  confere: boolean,
  agora: Date,
  recusa = 'Nome ou senha'
): ResultadoTentativa {
  if (identificacaoBloqueada(estado, agora)) {
    return {
      ok: false,
      motivo: 'Acesso bloqueado por excesso de tentativas. Tente de novo mais tarde ou procure o gestor de transportes.',
      proximo: estado
    };
  }
  if (confere) return { ok: true, proximo: { tentativasErradas: 0, bloqueadoAte: null } };

  // Bloqueio vencido: a contagem recomeça.
  const tentativas = (estado.bloqueadoAte ? 0 : estado.tentativasErradas) + 1;
  if (tentativas >= MAX_TENTATIVAS) {
    return {
      ok: false,
      motivo: `${recusa} não conferem. Acesso bloqueado por ${BLOQUEIO_MINUTOS} minutos.`,
      proximo: { tentativasErradas: tentativas, bloqueadoAte: new Date(agora.getTime() + BLOQUEIO_MINUTOS * 60_000) }
    };
  }
  const restantes = MAX_TENTATIVAS - tentativas;
  return {
    ok: false,
    motivo: `${recusa} não conferem. ${restantes === 1 ? 'Resta 1 tentativa' : `Restam ${restantes} tentativas`} antes do bloqueio.`,
    proximo: { tentativasErradas: tentativas, bloqueadoAte: null }
  };
}

/* ------------------------------------------------- escolha do veículo */

export interface VeiculoEscolha {
  id: number;
  status: StatusVeiculo;
}

export interface PosseAberta {
  veiculoId: number;
  motoristaId: number;
}

/**
 * O que o motorista identificado pode escolher:
 * - `emPosse`: veículos que ele mesmo tirou e ainda não devolveu (vai fazer o
 *   check-list de retorno), qualquer que seja o status;
 * - `disponiveis`: status DISPONÍVEL e sem posse aberta de ninguém. Bloqueado,
 *   em manutenção ou na rua com outro motorista não aparece.
 */
export function veiculosParaMotorista<V extends VeiculoEscolha>(
  veiculos: readonly V[],
  possesAbertas: readonly PosseAberta[],
  motoristaId: number
): { emPosse: V[]; disponiveis: V[] } {
  const comEle = new Set(possesAbertas.filter(p => p.motoristaId === motoristaId).map(p => p.veiculoId));
  const naRua = new Set(possesAbertas.map(p => p.veiculoId));
  return {
    emPosse: veiculos.filter(v => comEle.has(v.id)),
    disponiveis: veiculos.filter(v => v.status === 'DISPONIVEL' && !naRua.has(v.id))
  };
}

export function podeEscolherVeiculo(
  veiculoId: number,
  opcoes: { emPosse: readonly VeiculoEscolha[]; disponiveis: readonly VeiculoEscolha[] }
): boolean {
  return [...opcoes.emPosse, ...opcoes.disponiveis].some(v => v.id === veiculoId);
}
