/**
 * Fornecedores (oficinas sem conta): envio do link da OS pelo canal
 * cadastrado, desempenho de cada oficina e a regra para desativar uma.
 *
 * Função pura: o servidor calcula com ela, a tela de Ordens monta o link de
 * envio com ela, o teste roda só ela.
 */

import type { CanalFornecedor, EstadoOS } from './dominio.js';

/** Etapas em que a OS está nas mãos da oficina (ou esperando por ela). */
export const ESTADOS_COM_FORNECEDOR: readonly EstadoOS[] = [
  'DIRECIONADA',
  'AGUARDANDO_APROVACAO',
  'AUTORIZADA',
  'EM_EXECUCAO',
  'CONCLUIDA'
];

/* ------------------------------------------------------- envio do link */

/**
 * Número no formato do WhatsApp (só dígitos, com o 55 do Brasil), ou null se
 * não der para montar: o gestor então copia o link à mão.
 */
export function telefoneWhatsApp(contato: string): string | null {
  const digitos = contato.replace(/\D/g, '').replace(/^0+/, '');
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  if (digitos.startsWith('55') && (digitos.length === 12 || digitos.length === 13)) return digitos;
  return null;
}

export interface DadosEnvioLink {
  fornecedor: string;
  numeroOS: number;
  placa: string;
  modelo: string;
  descricao: string;
  link: string;
  expiraEm: Date;
}

/** Assunto e texto da mensagem que leva o link à oficina. */
export function mensagemEnvioLink(d: DadosEnvioLink): { assunto: string; texto: string } {
  const validade = d.expiraEm.toLocaleDateString('pt-BR', { timeZone: 'America/Fortaleza' });
  const assunto = `OS ${d.numeroOS} · ${d.placa} — Setor Transportes Cedro`;
  const texto = [
    `Olá, ${d.fornecedor}!`,
    '',
    `O Setor Transportes do Laboratório Cedro direcionou a OS ${d.numeroOS} para vocês:`,
    `${d.modelo} (${d.placa}) — ${d.descricao}`,
    '',
    'Pelo link abaixo vocês enviam o orçamento, avisam o início do serviço e informam a conclusão com a nota fiscal. Não precisa de cadastro nem de senha.',
    d.link,
    '',
    `O link vale até ${validade} e abre só esta OS.`
  ].join('\n');
  return { assunto, texto };
}

/**
 * Endereço que abre o WhatsApp ou o e-mail já com a mensagem pronta.
 * null quando o contato não serve para o canal (telefone incompleto, e-mail torto).
 */
export function linkEnvioFornecedor(
  canal: CanalFornecedor,
  contato: string,
  mensagem: { assunto: string; texto: string }
): string | null {
  if (canal === 'WHATSAPP') {
    const numero = telefoneWhatsApp(contato);
    return numero ? `https://wa.me/${numero}?text=${encodeURIComponent(mensagem.texto)}` : null;
  }
  const email = contato.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return `mailto:${email}?subject=${encodeURIComponent(mensagem.assunto)}&body=${encodeURIComponent(mensagem.texto)}`;
}

/* ------------------------------------------------- desempenho da oficina */

export interface OSDoFornecedor {
  estado: EstadoOS;
  valorOrcado: number | null;
  valorRealizado: number | null;
  /** Quando a OS foi direcionada à oficina (histórico). */
  direcionadaEm: Date | null;
  concluidaEm: Date | null;
}

export interface IndicadoresFornecedor {
  total: number;
  emAndamento: number;
  encerradas: number;
  /** Só OS encerradas com valor realizado (com NF): orçado nunca vira custo. */
  custoRealizado: number;
  ticketMedio: number | null;
  /** Dias, em média, entre direcionar a OS e a oficina concluir. */
  diasMediosAteConclusao: number | null;
  /** Encerradas que têm orçado e realizado: quanto o realizado fugiu do orçado. */
  orcadoVsRealizado: { orcado: number; realizado: number; diferenca: number; percentual: number } | null;
}

const MS_DIA = 86_400_000;
const centavos = (v: number) => Math.round(v * 100) / 100;

export function indicadoresFornecedor(ordens: readonly OSDoFornecedor[]): IndicadoresFornecedor {
  const encerradas = ordens.filter(o => o.estado === 'ENCERRADA' && o.valorRealizado !== null);
  const custoRealizado = centavos(encerradas.reduce((s, o) => s + (o.valorRealizado ?? 0), 0));

  const prazos = ordens
    .filter(o => o.direcionadaEm && o.concluidaEm && o.concluidaEm >= o.direcionadaEm)
    .map(o => (o.concluidaEm!.getTime() - o.direcionadaEm!.getTime()) / MS_DIA);

  const comparaveis = encerradas.filter(o => o.valorOrcado !== null && o.valorOrcado > 0);
  const orcado = centavos(comparaveis.reduce((s, o) => s + (o.valorOrcado ?? 0), 0));
  const realizado = centavos(comparaveis.reduce((s, o) => s + (o.valorRealizado ?? 0), 0));

  return {
    total: ordens.length,
    emAndamento: ordens.filter(o => ESTADOS_COM_FORNECEDOR.includes(o.estado)).length,
    encerradas: encerradas.length,
    custoRealizado,
    ticketMedio: encerradas.length ? centavos(custoRealizado / encerradas.length) : null,
    diasMediosAteConclusao: prazos.length ? Math.round((prazos.reduce((s, d) => s + d, 0) / prazos.length) * 10) / 10 : null,
    orcadoVsRealizado: comparaveis.length
      ? {
          orcado,
          realizado,
          diferenca: centavos(realizado - orcado),
          percentual: Math.round(((realizado - orcado) / orcado) * 1000) / 10
        }
      : null
  };
}

/* ------------------------------------------------------- desativação */

export type ResultadoDesativacao = { ok: true } | { ok: false; motivo: string };

/**
 * Oficina com OS em andamento não sai da lista: o link dela continua valendo e a
 * OS ficaria sem dono. Conclua, cancele ou redirecione antes. Reativar é sempre livre.
 */
export function avaliarAtivacaoFornecedor(ativar: boolean, osEmAndamento: number): ResultadoDesativacao {
  if (ativar || osEmAndamento === 0) return { ok: true };
  return {
    ok: false,
    motivo:
      osEmAndamento === 1
        ? 'Esta oficina tem 1 OS em andamento. Conclua ou cancele a OS antes de desativar.'
        : `Esta oficina tem ${osEmAndamento} OS em andamento. Conclua ou cancele essas OS antes de desativar.`
  };
}
