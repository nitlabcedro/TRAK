/**
 * Tipos do domínio do Setor Transportes.
 *
 * Deliberadamente independente do Prisma: este módulo é puro e roda no
 * servidor, no navegador e no teste. Os enums do schema.prisma usam
 * exatamente estes mesmos literais.
 */

export const ESTADOS_OS = [
  'SOLICITADA',
  'EM_AVALIACAO',
  'DIRECIONADA',
  'AGUARDANDO_APROVACAO',
  'AUTORIZADA',
  'EM_EXECUCAO',
  'CONCLUIDA',
  'ENCERRADA',
  'REPROVADA',
  'CANCELADA'
] as const;
export type EstadoOS = (typeof ESTADOS_OS)[number];

/** A esteira feliz, na ordem. Usada para desenhar progresso na interface. */
export const ESTEIRA_OS = [
  'SOLICITADA',
  'EM_AVALIACAO',
  'DIRECIONADA',
  'AGUARDANDO_APROVACAO',
  'AUTORIZADA',
  'EM_EXECUCAO',
  'CONCLUIDA',
  'ENCERRADA'
] as const satisfies readonly EstadoOS[];

export const ROTULO_ESTADO_OS: Record<EstadoOS, string> = {
  SOLICITADA: 'Solicitada',
  EM_AVALIACAO: 'Em avaliação',
  DIRECIONADA: 'Direcionada',
  AGUARDANDO_APROVACAO: 'Aguardando aprovação',
  AUTORIZADA: 'Autorizada',
  EM_EXECUCAO: 'Em execução',
  CONCLUIDA: 'Concluída',
  ENCERRADA: 'Encerrada',
  REPROVADA: 'Reprovada',
  CANCELADA: 'Cancelada'
};

export type TipoVeiculo = 'CARRO' | 'MOTO';
export type StatusVeiculo = 'DISPONIVEL' | 'MANUTENCAO' | 'BLOQUEADO';
export type TipoManutencao = 'PREVENTIVA' | 'CORRETIVA';
export type MomentoChecklist = 'SAIDA' | 'RETORNO';
export type RespostaItem = 'OK' | 'NAO_CONFORME' | 'NAO_APLICA';
export type CanalFornecedor = 'EMAIL' | 'WHATSAPP';
export type Papel = 'GESTOR' | 'FUNCIONARIO';

export const GRAVIDADES_MULTA = ['LEVE', 'MEDIA', 'GRAVE', 'GRAVISSIMA'] as const;
export type GravidadeMulta = (typeof GRAVIDADES_MULTA)[number];

export const ROTULO_GRAVIDADE: Record<GravidadeMulta, string> = {
  LEVE: 'Leve',
  MEDIA: 'Média',
  GRAVE: 'Grave',
  GRAVISSIMA: 'Gravíssima'
};

export const ESTADOS_MULTA = [
  'NOVA',
  'NOTIFICADA',
  'INDICADA',
  'BOLETO_EMITIDO',
  'PAGA',
  'PRAZO_PERDIDO',
  'EM_RECURSO',
  /** Recurso deferido: a multa deixa de ser devida. */
  'ARQUIVADA'
] as const;
export type EstadoMulta = (typeof ESTADOS_MULTA)[number];

export const ROTULO_ESTADO_MULTA: Record<EstadoMulta, string> = {
  NOVA: 'Nova',
  NOTIFICADA: 'Notificada',
  INDICADA: 'Condutor indicado',
  BOLETO_EMITIDO: 'Boleto emitido',
  PAGA: 'Paga',
  PRAZO_PERDIDO: 'Prazo perdido',
  EM_RECURSO: 'Em recurso',
  ARQUIVADA: 'Arquivada'
};

/** Quem arca com o valor da multa. */
export type ResponsavelMulta = 'EMPRESA' | 'MOTORISTA';

/* --------------------------------------------------------------- regras */

/** Acima deste valor o orçamento sai da alçada do setor e sobe para a diretoria. */
export const LIMITE_ALCADA_SETOR = 1500;

/**
 * Prazo sugerido para indicar o condutor, em dias corridos a partir do
 * recebimento da notificação.
 *
 * É só a sugestão que preenche o formulário: o prazo que vale é o impresso na
 * notificação, digitado pelo gestor, porque varia por órgão autuador.
 */
export const PRAZO_INDICACAO_DIAS = 30;

/** Faixa, em km, dentro da qual o veículo já é sinalizado como perto da preventiva. */
export const JANELA_ALERTA_PREVENTIVA_KM = 1500;

/** Faixa, em dias, dentro da qual a preventiva por tempo já é sinalizada. */
export const JANELA_ALERTA_PREVENTIVA_DIAS = 30;

/* -------------------------------------------------- formas de leitura */

export interface Veiculo {
  id: number;
  placa: string;
  tipo: TipoVeiculo;
  modelo: string;
  ano: number;
  km: number;
  kmInicioAno: number;
  status: StatusVeiculo;
  ultimaPreventivaKm: number;
  intervaloKm: number;
  /** Data da última preventiva; nula se o veículo nunca fez uma. */
  ultimaPreventivaEm: Date | null;
  /** Intervalo da preventiva por tempo, em meses. Nulo: só por quilometragem. */
  intervaloMeses: number | null;
}

/** Quem estava com o veículo num período. Nasce no check-list de saída, fecha no de retorno. */
export interface PosseVeiculo {
  motoristaId: number;
  inicioEm: Date;
  fimEm: Date | null;
}

/**
 * VEICULO: defeito do veículo — reprovado, vira OS (e bloqueia se crítico).
 * PORTE_OBRIGATORIO: CNH, documento e EPI — não é caso de oficina; reprovado
 * na saída, o motorista não sai, mas nenhuma OS é aberta.
 */
export type TipoItemChecklist = 'VEICULO' | 'PORTE_OBRIGATORIO';

export interface ItemModeloChecklist {
  id: number;
  ordem: number;
  nome: string;
  critico: boolean;
  tipo: TipoItemChecklist;
}

/** Marcador de combustível do formulário. Só registro: abastecimento está fora da v1. */
export const NIVEIS_COMBUSTIVEL = ['VAZIO', 'UM_QUARTO', 'METADE', 'TRES_QUARTOS', 'CHEIO'] as const;
export type NivelCombustivel = (typeof NIVEIS_COMBUSTIVEL)[number];
export const ROTULO_COMBUSTIVEL: Record<NivelCombustivel, string> = {
  VAZIO: 'Vazio',
  UM_QUARTO: '1/4',
  METADE: '1/2',
  TRES_QUARTOS: '3/4',
  CHEIO: 'Cheio'
};

/** Legenda dos formulários FOR.TRA.0001 e FOR.TRA.0004. */
export const TIPOS_AVARIA = ['LEVE', 'GRAVE', 'QUEBRADO'] as const;
export type TipoAvaria = (typeof TIPOS_AVARIA)[number];
export const ROTULO_AVARIA: Record<TipoAvaria, string> = {
  LEVE: 'Avaria leve (riscos)',
  GRAVE: 'Avaria grave (batido)',
  QUEBRADO: 'Item quebrado'
};
export const SIMBOLO_AVARIA: Record<TipoAvaria, string> = { LEVE: 'X', GRAVE: '⊗', QUEBRADO: '*' };

/** Regiões que o motorista toca no desenho do veículo. */
export const REGIOES_AVARIA: Record<TipoVeiculo, Record<string, string>> = {
  CARRO: {
    PARACHOQUE_DIANTEIRO: 'Para-choque dianteiro e faróis',
    CAPO: 'Capô',
    PARABRISA: 'Para-brisa',
    TETO: 'Teto',
    TAMPA_TRASEIRA: 'Tampa e vidro traseiros',
    PARACHOQUE_TRASEIRO: 'Para-choque traseiro e lanternas',
    LATERAL_ESQ_DIANTEIRA: 'Lateral esquerda dianteira (paralama, porta, retrovisor)',
    LATERAL_ESQ_TRASEIRA: 'Lateral esquerda traseira (porta, paralama)',
    LATERAL_DIR_DIANTEIRA: 'Lateral direita dianteira (paralama, porta, retrovisor)',
    LATERAL_DIR_TRASEIRA: 'Lateral direita traseira (porta, paralama)'
  },
  MOTO: {
    FAROL_PAINEL: 'Farol, painel e carenagem',
    GUIDAO_RETROVISORES: 'Guidão, manetes e retrovisores',
    TANQUE: 'Tanque',
    BANCO: 'Banco',
    BAU: 'Baú',
    LANTERNA_PLACA: 'Lanterna traseira e placa',
    MOTOR_ESCAPAMENTO: 'Motor e escapamento',
    RODA_DIANTEIRA: 'Roda e para-lama dianteiros',
    RODA_TRASEIRA: 'Roda e para-lama traseiros'
  }
};

export interface AvariaChecklist {
  regiao: string;
  tipo: TipoAvaria;
  observacao?: string | null;
}

export interface RespostaChecklist {
  itemId: number;
  resposta: RespostaItem;
  observacao?: string | null;
  fotoUrl?: string | null;
}

export interface OrdemServico {
  id: number;
  numero: number;
  veiculoId: number;
  fornecedorId: number | null;
  tipo: TipoManutencao;
  estado: EstadoOS;
  descricao: string;
  origem: string;
  valorOrcado: number | null;
  valorRealizado: number | null;
  notaFiscal: string | null;
  abertaEm: Date;
  concluidaEm: Date | null;
  encerradaEm: Date | null;
}

export interface Multa {
  id: number;
  ait: string;
  veiculoId: number;
  motoristaId: number | null;
  gravidade: GravidadeMulta;
  valor: number;
  cometidaEm: Date;
  recebidaEm: Date;
  prazoIndicacao: Date;
  estado: EstadoMulta;
}

/* ------------------------------------------------------------ utilidades */

export function kmAteProximaPreventiva(veiculo: Veiculo): number {
  return veiculo.ultimaPreventivaKm + veiculo.intervaloKm - veiculo.km;
}

/** Dias até a preventiva por tempo; nulo quando o plano é só por quilometragem. */
export function diasAteProximaPreventiva(veiculo: Veiculo, hoje: Date): number | null {
  if (veiculo.intervaloMeses == null || veiculo.ultimaPreventivaEm == null) return null;
  const vencimento = new Date(veiculo.ultimaPreventivaEm);
  vencimento.setMonth(vencimento.getMonth() + veiculo.intervaloMeses);
  return diasAte(hoje, vencimento);
}

export interface SituacaoPreventiva {
  kmRestantes: number;
  diasRestantes: number | null;
  /** O que disparou o alerta: o primeiro critério a vencer. */
  motivo: 'KM' | 'TEMPO' | null;
  vencida: boolean;
  perto: boolean;
}

/** A preventiva vence pelo que chegar primeiro: quilometragem ou tempo. */
export function situacaoPreventiva(veiculo: Veiculo, hoje: Date): SituacaoPreventiva {
  const kmRestantes = kmAteProximaPreventiva(veiculo);
  const diasRestantes = diasAteProximaPreventiva(veiculo, hoje);

  const pertoKm = kmRestantes <= JANELA_ALERTA_PREVENTIVA_KM;
  const pertoTempo = diasRestantes != null && diasRestantes <= JANELA_ALERTA_PREVENTIVA_DIAS;
  const vencida = kmRestantes <= 0 || (diasRestantes != null && diasRestantes <= 0);

  let motivo: SituacaoPreventiva['motivo'] = null;
  if (pertoKm && pertoTempo) {
    // Compara a urgência relativa de cada critério dentro da própria janela.
    motivo = kmRestantes / JANELA_ALERTA_PREVENTIVA_KM <= diasRestantes! / JANELA_ALERTA_PREVENTIVA_DIAS ? 'KM' : 'TEMPO';
  } else if (pertoKm) motivo = 'KM';
  else if (pertoTempo) motivo = 'TEMPO';

  return { kmRestantes, diasRestantes, motivo, vencida, perto: pertoKm || pertoTempo };
}

export function pertoDaPreventiva(veiculo: Veiculo, hoje: Date): boolean {
  return situacaoPreventiva(veiculo, hoje).perto;
}

export function exigeAlcadaSuperior(valor: number | null | undefined): boolean {
  return (valor ?? 0) > LIMITE_ALCADA_SETOR;
}

/** Só preenche o formulário: o prazo que vale é o impresso na notificação. */
export function sugerirPrazoIndicacao(recebidaEm: Date): Date {
  const prazo = new Date(recebidaEm);
  prazo.setDate(prazo.getDate() + PRAZO_INDICACAO_DIAS);
  return prazo;
}

export function diasAte(referencia: Date, alvo: Date): number {
  const umDia = 86_400_000;
  const a = Date.UTC(referencia.getFullYear(), referencia.getMonth(), referencia.getDate());
  const b = Date.UTC(alvo.getFullYear(), alvo.getMonth(), alvo.getDate());
  return Math.round((b - a) / umDia);
}
