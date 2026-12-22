/**
 * Máquina de estados da Ordem de Serviço.
 *
 * Toda transição passa por aqui — servidor, front e teste. Nenhuma rota deve
 * escrever `estado` direto no banco sem chamar `avaliarTransicao` antes.
 */

import {
  type EstadoOS,
  type OrdemServico,
  type Papel,
  type StatusVeiculo,
  type TipoManutencao,
  ROTULO_ESTADO_OS,
  exigeAlcadaSuperior
} from './dominio.js';

/** Quem está pedindo a transição. O fornecedor não é usuário: entra por token. */
export type Ator = Papel | 'FORNECEDOR' | 'SISTEMA';

const TRANSICOES: Record<EstadoOS, readonly EstadoOS[]> = {
  SOLICITADA: ['EM_AVALIACAO', 'CANCELADA'],
  EM_AVALIACAO: ['DIRECIONADA', 'CANCELADA'],
  DIRECIONADA: ['AGUARDANDO_APROVACAO', 'CANCELADA'],
  AGUARDANDO_APROVACAO: ['AUTORIZADA', 'REPROVADA'],
  AUTORIZADA: ['EM_EXECUCAO', 'CANCELADA'],
  EM_EXECUCAO: ['CONCLUIDA'],
  CONCLUIDA: ['ENCERRADA'],
  ENCERRADA: [],
  REPROVADA: [],
  CANCELADA: []
};

/**
 * Quem pode pedir cada destino. Todo destino tem dono explícito: o que não
 * está listado aqui não é permitido a ninguém além da rotina do sistema.
 * O funcionário não move OS — ele só a origina pelo check-list.
 */
const ATORES_PERMITIDOS: Record<EstadoOS, readonly Ator[]> = {
  SOLICITADA: ['GESTOR'],
  EM_AVALIACAO: ['GESTOR'],
  DIRECIONADA: ['GESTOR'],
  AGUARDANDO_APROVACAO: ['FORNECEDOR', 'GESTOR'],
  AUTORIZADA: ['GESTOR'],
  EM_EXECUCAO: ['FORNECEDOR', 'GESTOR'],
  CONCLUIDA: ['FORNECEDOR', 'GESTOR'],
  ENCERRADA: ['GESTOR'],
  REPROVADA: ['GESTOR'],
  CANCELADA: ['GESTOR']
};

export interface DadosTransicao {
  /** Obrigatório ao direcionar. */
  fornecedorId?: number | null;
  /** Obrigatório ao mandar para aprovação. */
  valorOrcado?: number | null;
  /** Obrigatórios ao concluir. */
  valorRealizado?: number | null;
  notaFiscal?: string | null;
  /** Quilometragem lida na devolução do veículo, ao encerrar. */
  kmDevolucao?: number | null;
  /**
   * Hodômetro corrente do veículo, lido do banco pelo servidor (nunca do corpo
   * da requisição). Obrigatório ao encerrar: a devolução não pode retroceder.
   */
  kmAtualVeiculo?: number | null;
}

export type ResultadoTransicao =
  | { ok: true; alerta?: string }
  | { ok: false; motivo: string };

export function proximosEstados(estado: EstadoOS): readonly EstadoOS[] {
  return TRANSICOES[estado];
}

export function estadoFinal(estado: EstadoOS): boolean {
  return TRANSICOES[estado].length === 0;
}

/**
 * Diz se a OS pode ir para `destino` e por quê não, quando não pode.
 *
 * As guardas aqui são o que impede uma OS de chegar ao fim sem custo
 * realizado — sem elas, metade dos indicadores mente.
 */
export function avaliarTransicao(
  os: Pick<OrdemServico, 'estado' | 'fornecedorId' | 'valorOrcado'>,
  destino: EstadoOS,
  dados: DadosTransicao = {},
  ator: Ator = 'GESTOR'
): ResultadoTransicao {
  if (!TRANSICOES[os.estado].includes(destino)) {
    return {
      ok: false,
      motivo: `Uma OS ${ROTULO_ESTADO_OS[os.estado].toLowerCase()} não pode ir para ${ROTULO_ESTADO_OS[destino].toLowerCase()}.`
    };
  }

  if (ator !== 'SISTEMA' && !ATORES_PERMITIDOS[destino].includes(ator)) {
    return { ok: false, motivo: `Este perfil não pode mover a OS para ${ROTULO_ESTADO_OS[destino].toLowerCase()}.` };
  }

  switch (destino) {
    case 'DIRECIONADA': {
      const fornecedor = dados.fornecedorId ?? os.fornecedorId;
      if (!fornecedor) return { ok: false, motivo: 'Escolha o fornecedor antes de direcionar a OS.' };
      return { ok: true };
    }

    case 'AGUARDANDO_APROVACAO': {
      const valor = dados.valorOrcado ?? os.valorOrcado;
      if (valor == null) return { ok: false, motivo: 'O orçamento do fornecedor é obrigatório.' };
      if (valor <= 0) return { ok: false, motivo: 'O valor do orçamento precisa ser maior que zero.' };
      return exigeAlcadaSuperior(valor)
        ? { ok: true, alerta: 'Valor acima da alçada do setor: a aprovação sobe para a diretoria.' }
        : { ok: true };
    }

    case 'AUTORIZADA': {
      if (os.valorOrcado == null) return { ok: false, motivo: 'Não há orçamento para aprovar.' };
      return exigeAlcadaSuperior(os.valorOrcado)
        ? { ok: true, alerta: 'Aprovação acima da alçada do setor: registre o aval da diretoria.' }
        : { ok: true };
    }

    case 'CONCLUIDA': {
      if (dados.valorRealizado == null) return { ok: false, motivo: 'Informe o valor realizado do serviço.' };
      if (dados.valorRealizado <= 0) return { ok: false, motivo: 'O valor realizado precisa ser maior que zero.' };
      if (!dados.notaFiscal?.trim()) return { ok: false, motivo: 'Anexe a nota fiscal para concluir a OS.' };
      return { ok: true };
    }

    case 'ENCERRADA': {
      const km = dados.kmDevolucao;
      if (km == null) {
        return { ok: false, motivo: 'Informe a quilometragem na devolução do veículo.' };
      }
      if (!Number.isInteger(km) || km < 0) {
        return { ok: false, motivo: 'A quilometragem da devolução deve ser um número inteiro de quilômetros.' };
      }
      if (dados.kmAtualVeiculo == null) {
        return { ok: false, motivo: 'Leitura atual do veículo desconhecida: não é possível conferir a devolução.' };
      }
      if (km < dados.kmAtualVeiculo) {
        return {
          ok: false,
          motivo: `Hodômetro da devolução menor que a última leitura registrada (${dados.kmAtualVeiculo} km).`
        };
      }
      return { ok: true };
    }

    default:
      return { ok: true };
  }
}

/** Atalho booleano, para a interface decidir se mostra o botão. */
export function podeTransitar(
  os: Pick<OrdemServico, 'estado' | 'fornecedorId' | 'valorOrcado'>,
  destino: EstadoOS,
  dados: DadosTransicao = {},
  ator: Ator = 'GESTOR'
): boolean {
  return avaliarTransicao(os, destino, dados, ator).ok;
}

/** Efeito da transição sobre o veículo, sem olhar as outras OS. Prefira `statusVeiculoApos`. */
export function efeitoNoVeiculo(destino: EstadoOS): 'MANUTENCAO' | 'DISPONIVEL' | null {
  if (destino === 'EM_EXECUCAO') return 'MANUTENCAO';
  if (destino === 'ENCERRADA' || destino === 'REPROVADA' || destino === 'CANCELADA') return 'DISPONIVEL';
  return null;
}

/** Uma OS do veículo vista do ponto de vista do bloqueio. */
export interface OSDoVeiculo {
  estado: EstadoOS;
  /** Nasceu de item crítico reprovado no check-list. */
  bloqueia: boolean;
  tipo: TipoManutencao;
  /** Número sequencial: diz qual OS foi aberta depois de qual. */
  numero: number;
}

/**
 * Status do veículo depois da transição, considerando as outras OS abertas.
 *
 * Item crítico reprovado bloqueia o veículo, e o bloqueio só cai quando o
 * reparo for feito: a OS do bloqueio é encerrada ou, se ela foi cancelada ou
 * reprovada, uma corretiva aberta depois dela é encerrada. Preventiva ou OS
 * mais antiga não libera. Devolve nulo quando o status não muda.
 *
 * `outras` são todas as demais OS do veículo, inclusive as finalizadas: é
 * nelas que está o defeito que ficou sem reparo.
 */
export function statusVeiculoApos(
  destino: EstadoOS,
  estaOS: Omit<OSDoVeiculo, 'estado'>,
  outras: readonly OSDoVeiculo[],
  statusAtual: StatusVeiculo
): StatusVeiculo | null {
  const mudar = (novo: StatusVeiculo) => (novo === statusAtual ? null : novo);

  if (destino === 'EM_EXECUCAO') {
    // Na oficina, o veículo está em manutenção mesmo que bloqueado.
    return mudar('MANUTENCAO');
  }

  if (!estadoFinal(destino)) return null;

  const todas: OSDoVeiculo[] = [...outras, { ...estaOS, estado: destino }];
  const reparadaDepois = (numero: number) =>
    todas.some(o => o.estado === 'ENCERRADA' && o.tipo === 'CORRETIVA' && o.numero > numero);
  const defeitoSemReparo = todas.some(
    o => o.bloqueia && o.estado !== 'ENCERRADA' && (!estadoFinal(o.estado) || !reparadaDepois(o.numero))
  );

  if (defeitoSemReparo) return mudar('BLOQUEADO');
  if (outras.some(o => o.estado === 'EM_EXECUCAO')) return mudar('MANUTENCAO');
  return mudar('DISPONIVEL');
}
