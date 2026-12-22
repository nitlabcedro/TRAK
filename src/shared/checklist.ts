/**
 * Regras do check-list (formulários FOR.TRA.0001 — carros — e FOR.TRA.0004 — motos).
 *
 * O check-list é a única porta de entrada do hodômetro e o gatilho das OS
 * corretivas. Por isso a validação é dura: um envio incompleto não vira
 * registro.
 *
 * Três desfechos possíveis, independentes entre si:
 * - item do veículo reprovado → OS corretiva (e bloqueio, se crítico);
 * - item de porte obrigatório reprovado (CNH, documento, EPI) → na saída, o
 *   motorista não sai; nenhuma OS, porque não é caso de oficina;
 * - avaria grave ou quebrada no desenho → entra na OS; avaria leve (riscos)
 *   fica só registrada.
 */

import {
  REGIOES_AVARIA,
  ROTULO_AVARIA,
  type AvariaChecklist,
  type ItemModeloChecklist,
  type MomentoChecklist,
  type NivelCombustivel,
  type RespostaChecklist,
  type StatusVeiculo,
  type TipoVeiculo
} from './dominio.js';

export interface EntradaChecklist {
  veiculoKmAtual: number;
  kmInformado: number | null;
  momento: MomentoChecklist;
  tipoVeiculo: TipoVeiculo;
  nivelCombustivel: NivelCombustivel | null;
  itens: readonly ItemModeloChecklist[];
  respostas: readonly RespostaChecklist[];
  avarias?: readonly AvariaChecklist[];
}

type Constatacao = { item: ItemModeloChecklist; observacao: string };

export interface AvaliacaoChecklist {
  valido: boolean;
  erros: string[];
  /** Itens do veículo reprovados. Cada um entra na OS corretiva. */
  naoConformes: Constatacao[];
  /** Subconjunto dos não conformes marcados como críticos. */
  criticos: Constatacao[];
  /** Itens de porte obrigatório reprovados (CNH, documento, EPI). Não viram OS. */
  pendenciasPorte: Constatacao[];
  /** Avarias graves ou quebradas: entram na OS. As leves ficam só no registro. */
  avariasParaOS: AvariaChecklist[];
  /** Item crítico reprovado tira o veículo de circulação na hora. */
  bloqueiaVeiculo: boolean;
  /** Na saída, falta de documento ou EPI segura o motorista no pátio. */
  impedeSaida: boolean;
  /** Item do veículo reprovado ou avaria grave abre solicitação de OS. */
  geraOrdemServico: boolean;
  /** Descrição pronta para a OS gerada, quando houver. */
  descricaoOS: string | null;
  kmRodadoDesdeUltimaLeitura: number;
}

const GERA_OS: ReadonlySet<AvariaChecklist['tipo']> = new Set(['GRAVE', 'QUEBRADO']);

export function avaliarChecklist(entrada: EntradaChecklist): AvaliacaoChecklist {
  const erros: string[] = [];
  const { itens, respostas, kmInformado, veiculoKmAtual, tipoVeiculo, momento } = entrada;
  const avarias = entrada.avarias ?? [];

  if (kmInformado == null || Number.isNaN(kmInformado)) {
    erros.push('Informe o hodômetro: ele é a origem do custo por km e do alerta de preventiva.');
  } else if (!Number.isInteger(kmInformado) || kmInformado < 0) {
    erros.push('O hodômetro deve ser um número inteiro de quilômetros.');
  } else if (kmInformado < veiculoKmAtual) {
    erros.push(`Hodômetro menor que a última leitura registrada (${veiculoKmAtual} km).`);
  }

  if (!entrada.nivelCombustivel) {
    erros.push('Marque o nível de combustível.');
  }

  const porItem = new Map(respostas.map(r => [r.itemId, r]));
  const naoConformes: Constatacao[] = [];
  const pendenciasPorte: Constatacao[] = [];

  for (const item of itens) {
    const resposta = porItem.get(item.id);
    if (!resposta) {
      erros.push(`Item sem resposta: ${item.nome}.`);
      continue;
    }
    if (resposta.resposta !== 'NAO_CONFORME') continue;

    const observacao = resposta.observacao?.trim() ?? '';
    if (!observacao) {
      erros.push(`Descreva o que foi encontrado em: ${item.nome}.`);
      continue;
    }
    (item.tipo === 'PORTE_OBRIGATORIO' ? pendenciasPorte : naoConformes).push({ item, observacao });
  }

  const respostasOrfas = respostas.filter(r => !itens.some(i => i.id === r.itemId));
  if (respostasOrfas.length > 0) {
    erros.push('Há respostas para itens que não pertencem a este modelo de check-list.');
  }

  const regioes = REGIOES_AVARIA[tipoVeiculo];
  const vistas = new Set<string>();
  for (const avaria of avarias) {
    if (!(avaria.regiao in regioes)) {
      erros.push(`Região de avaria desconhecida para este veículo: ${avaria.regiao}.`);
    } else if (vistas.has(avaria.regiao)) {
      erros.push(`Avaria marcada duas vezes em: ${regioes[avaria.regiao]}.`);
    }
    vistas.add(avaria.regiao);
  }

  const criticos = naoConformes.filter(n => n.item.critico);
  const avariasParaOS = avarias.filter(a => GERA_OS.has(a.tipo) && a.regiao in regioes);
  const geraOrdemServico = naoConformes.length > 0 || avariasParaOS.length > 0;

  return {
    valido: erros.length === 0,
    erros,
    naoConformes,
    criticos,
    pendenciasPorte,
    avariasParaOS,
    bloqueiaVeiculo: criticos.length > 0,
    impedeSaida: momento === 'SAIDA' && pendenciasPorte.length > 0,
    geraOrdemServico,
    descricaoOS: geraOrdemServico ? montarDescricao(naoConformes, avariasParaOS, regioes) : null,
    kmRodadoDesdeUltimaLeitura: kmInformado != null ? Math.max(0, kmInformado - veiculoKmAtual) : 0
  };
}

/**
 * A posse nasce no check-list de saída — mas só se o veículo puder sair. Um
 * veículo bloqueado (antes ou por este check-list), ou um motorista retido no
 * pátio por falta de documento ou EPI, não sai: abrir posse aí atribuiria
 * multas e avarias a quem nunca saiu com ele.
 */
export function abrePosse(
  momento: MomentoChecklist,
  retido: boolean,
  statusAntes: StatusVeiculo
): boolean {
  return momento === 'SAIDA' && !retido && statusAntes !== 'BLOQUEADO';
}

/**
 * Um veículo tem no máximo uma posse aberta. Na saída:
 * - com outro motorista: recusa, senão o retorno fecharia só uma das posses e
 *   o veículo sumiria da lista;
 * - com o próprio motorista: ele esqueceu o retorno (ou enviou duas vezes), e
 *   a posse anterior é encerrada antes de a nova começar.
 */
export function avaliarPosseNaSaida(
  posseAberta: { motoristaId: number } | null,
  motoristaId: number
): { ok: true; encerraAnterior: boolean } | { ok: false; motivo: string } {
  if (!posseAberta) return { ok: true, encerraAnterior: false };
  if (posseAberta.motoristaId === motoristaId) return { ok: true, encerraAnterior: true };
  return { ok: false, motivo: 'Este veículo já saiu com outro motorista. Escolha outro da lista.' };
}

/** O visto do Setor de Transporte é dado uma vez; não se sobrescreve quem conferiu. */
export function avaliarVisto(checklist: { vistoEm: Date | null }): { ok: true } | { ok: false; motivo: string } {
  return checklist.vistoEm ? { ok: false, motivo: 'Este check-list já recebeu o visto do Setor de Transporte.' } : { ok: true };
}

function montarDescricao(
  naoConformes: Constatacao[],
  avarias: AvariaChecklist[],
  regioes: Record<string, string>
): string {
  return [
    ...naoConformes.map(({ item, observacao }) => `${item.nome}: ${observacao}`),
    ...avarias.map(a => {
      const obs = a.observacao?.trim();
      return `${ROTULO_AVARIA[a.tipo]} — ${regioes[a.regiao]}${obs ? `: ${obs}` : ''}`;
    })
  ].join(' · ');
}
