/**
 * Cálculo dos indicadores do painel de gestão à vista.
 *
 * Funções puras: recebem as linhas já lidas do banco e devolvem números.
 * Nenhum indicador é armazenado — todos derivam do custo realizado e do
 * hodômetro.
 */

import {
  type EstadoMulta,
  type GravidadeMulta,
  type Multa,
  type OrdemServico,
  type Veiculo,
  type SituacaoPreventiva,
  diasAte,
  situacaoPreventiva
} from './dominio.js';

export interface IndicadoresFrota {
  custoTotal: number;
  custoPreventiva: number;
  custoCorretiva: number;
  percentualPreventiva: number;
  percentualCorretiva: number;
  quantidadeEncerradas: number;
  quantidadePreventivas: number;
  quantidadeCorretivas: number;
  ticketMedio: number;
  kmRodados: number;
  custoPorKm: number;
  veiculosDisponiveis: number;
  percentualDisponivel: number;
  veiculosPertoDaPreventiva: Array<{ veiculo: Veiculo; kmRestantes: number; situacao: SituacaoPreventiva }>;
  osAguardandoAprovacao: number;
  valorAguardandoAprovacao: number;
  osEmAberto: number;
}

const EM_ABERTO_EXCLUI = new Set(['ENCERRADA', 'REPROVADA', 'CANCELADA']);

/**
 * `concluida` significa custo realizado em mãos. Orçamento nunca entra em
 * indicador de custo: uma OS aprovada mas não executada ainda não gastou nada.
 */
function temCustoRealizado(os: OrdemServico): boolean {
  return os.estado === 'ENCERRADA' && os.valorRealizado != null && os.valorRealizado > 0;
}

export function calcularIndicadoresFrota(
  ordens: readonly OrdemServico[],
  veiculos: readonly Veiculo[],
  hoje: Date
): IndicadoresFrota {
  const realizadas = ordens.filter(temCustoRealizado);
  const preventivas = realizadas.filter(o => o.tipo === 'PREVENTIVA');
  const corretivas = realizadas.filter(o => o.tipo === 'CORRETIVA');

  const soma = (lista: readonly OrdemServico[]) =>
    lista.reduce((total, o) => total + (o.valorRealizado ?? 0), 0);

  const custoTotal = soma(realizadas);
  const custoPreventiva = soma(preventivas);
  const custoCorretiva = soma(corretivas);

  const kmRodados = veiculos.reduce((total, v) => total + Math.max(0, v.km - v.kmInicioAno), 0);
  const disponiveis = veiculos.filter(v => v.status === 'DISPONIVEL').length;

  const aguardando = ordens.filter(o => o.estado === 'AGUARDANDO_APROVACAO');

  return {
    custoTotal,
    custoPreventiva,
    custoCorretiva,
    percentualPreventiva: custoTotal > 0 ? (custoPreventiva / custoTotal) * 100 : 0,
    percentualCorretiva: custoTotal > 0 ? (custoCorretiva / custoTotal) * 100 : 0,
    quantidadeEncerradas: realizadas.length,
    quantidadePreventivas: preventivas.length,
    quantidadeCorretivas: corretivas.length,
    ticketMedio: realizadas.length > 0 ? custoTotal / realizadas.length : 0,
    kmRodados,
    custoPorKm: kmRodados > 0 ? custoTotal / kmRodados : 0,
    veiculosDisponiveis: disponiveis,
    percentualDisponivel: veiculos.length > 0 ? (disponiveis / veiculos.length) * 100 : 0,
    veiculosPertoDaPreventiva: veiculos
      .map(veiculo => ({ veiculo, situacao: situacaoPreventiva(veiculo, hoje) }))
      .filter(x => x.situacao.perto)
      .map(x => ({ ...x, kmRestantes: Math.max(0, x.situacao.kmRestantes) }))
      // Vencidas primeiro; depois a que estiver mais perto, em km.
      .sort((a, b) => Number(b.situacao.vencida) - Number(a.situacao.vencida) || a.kmRestantes - b.kmRestantes),
    osAguardandoAprovacao: aguardando.length,
    valorAguardandoAprovacao: aguardando.reduce((total, o) => total + (o.valorOrcado ?? 0), 0),
    osEmAberto: ordens.filter(o => !EM_ABERTO_EXCLUI.has(o.estado)).length
  };
}

export interface CustoMensal {
  mes: number;
  preventiva: number;
  corretiva: number;
}

export function custoPorMes(ordens: readonly OrdemServico[], ano: number): CustoMensal[] {
  const meses: CustoMensal[] = Array.from({ length: 12 }, (_, i) => ({
    mes: i + 1,
    preventiva: 0,
    corretiva: 0
  }));

  for (const os of ordens) {
    if (!temCustoRealizado(os) || !os.concluidaEm) continue;
    if (os.concluidaEm.getFullYear() !== ano) continue;
    const alvo = meses[os.concluidaEm.getMonth()];
    if (!alvo) continue;
    if (os.tipo === 'PREVENTIVA') alvo.preventiva += os.valorRealizado ?? 0;
    else alvo.corretiva += os.valorRealizado ?? 0;
  }

  return meses;
}

/* ----------------------------------------------------------------- multas */

export interface IndicadoresMultas {
  total: number;
  valorTotal: number;
  pagas: number;
  pendentes: number;
  indicadas: number;
  naoIndicadas: number;
  prazoPerdido: number;
  /** Sem condutor indicado e com prazo acabando: o alerta que importa. */
  prazoVencendo: Array<{ multa: Multa; diasRestantes: number }>;
  porGravidade: Record<GravidadeMulta, number>;
  rankingMotoristas: Array<{ motoristaId: number; quantidade: number; valor: number }>;
}

const PENDENTES = new Set<EstadoMulta>(['NOVA', 'NOTIFICADA', 'INDICADA', 'BOLETO_EMITIDO', 'EM_RECURSO']);

export function calcularIndicadoresMultas(
  multas: readonly Multa[],
  hoje: Date,
  janelaAlertaDias = 7
): IndicadoresMultas {
  const porGravidade: Record<GravidadeMulta, number> = {
    LEVE: 0,
    MEDIA: 0,
    GRAVE: 0,
    GRAVISSIMA: 0
  };
  const ranking = new Map<number, { quantidade: number; valor: number }>();

  for (const multa of multas) {
    porGravidade[multa.gravidade] += 1;
    if (multa.motoristaId != null) {
      const atual = ranking.get(multa.motoristaId) ?? { quantidade: 0, valor: 0 };
      atual.quantidade += 1;
      atual.valor += multa.valor;
      ranking.set(multa.motoristaId, atual);
    }
  }

  const semCondutor = multas.filter(m => m.motoristaId == null && m.estado !== 'PRAZO_PERDIDO');

  return {
    total: multas.length,
    valorTotal: multas.reduce((t, m) => t + m.valor, 0),
    pagas: multas.filter(m => m.estado === 'PAGA').length,
    pendentes: multas.filter(m => PENDENTES.has(m.estado)).length,
    indicadas: multas.filter(m => m.motoristaId != null).length,
    naoIndicadas: semCondutor.length,
    prazoPerdido: multas.filter(m => m.estado === 'PRAZO_PERDIDO').length,
    prazoVencendo: semCondutor
      .map(multa => ({ multa, diasRestantes: diasAte(hoje, multa.prazoIndicacao) }))
      .filter(x => x.diasRestantes >= 0 && x.diasRestantes <= janelaAlertaDias)
      .sort((a, b) => a.diasRestantes - b.diasRestantes),
    porGravidade,
    rankingMotoristas: [...ranking.entries()]
      .map(([motoristaId, d]) => ({ motoristaId, ...d }))
      .sort((a, b) => b.quantidade - a.quantidade || b.valor - a.valor)
  };
}

/* ------------------------------------------------------ exige ação hoje */

export type AcaoHoje =
  | { tipo: 'VEICULO_BLOQUEADO'; veiculo: Veiculo }
  | { tipo: 'SAIDA_IMPEDIDA'; saida: SaidaImpedida }
  | { tipo: 'PRAZO_MULTA'; multa: Multa; diasRestantes: number }
  | { tipo: 'PREVENTIVA'; veiculo: Veiculo; situacao: SituacaoPreventiva };

/** Check-list de saída em que faltou CNH, documento ou EPI. */
export interface SaidaImpedida {
  checklistId: number;
  placa: string;
  motorista: string;
  itens: string[];
  em: Date;
  vistoEm: Date | null;
}

/**
 * A faixa que abre o painel: o que o gestor precisa resolver hoje. Ordem de
 * urgência fixa: veículo parado, motorista retido no pátio, prazo de multa
 * correndo, preventiva chegando.
 */
export function acoesDeHoje(
  veiculos: readonly Veiculo[],
  multas: readonly Multa[],
  hoje: Date,
  janelaMultaDias = 7,
  saidasImpedidas: readonly SaidaImpedida[] = []
): AcaoHoje[] {
  const bloqueados: AcaoHoje[] = veiculos
    .filter(v => v.status === 'BLOQUEADO')
    .map(veiculo => ({ tipo: 'VEICULO_BLOQUEADO', veiculo }));

  // O visto do Setor de Transporte é a baixa: conferido, sai da faixa.
  const retidos: AcaoHoje[] = saidasImpedidas
    .filter(s => !s.vistoEm)
    .sort((a, b) => b.em.getTime() - a.em.getTime())
    .map(saida => ({ tipo: 'SAIDA_IMPEDIDA', saida }));

  const prazos: AcaoHoje[] = calcularIndicadoresMultas(multas, hoje, janelaMultaDias).prazoVencendo.map(
    ({ multa, diasRestantes }) => ({ tipo: 'PRAZO_MULTA', multa, diasRestantes })
  );

  // Veículo bloqueado já está na faixa; não repete pela preventiva.
  const preventivas: AcaoHoje[] = veiculos
    .filter(v => v.status !== 'BLOQUEADO')
    .map(veiculo => ({ veiculo, situacao: situacaoPreventiva(veiculo, hoje) }))
    .filter(x => x.situacao.perto)
    .sort((a, b) => Number(b.situacao.vencida) - Number(a.situacao.vencida) || a.situacao.kmRestantes - b.situacao.kmRestantes)
    .map(({ veiculo, situacao }) => ({ tipo: 'PREVENTIVA', veiculo, situacao }));

  return [...bloqueados, ...retidos, ...prazos, ...preventivas];
}
