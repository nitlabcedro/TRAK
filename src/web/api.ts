/**
 * Cliente da API. Em desenvolvimento o Vite faz proxy de /api/ para a porta 3333.
 *
 * Os tipos de resposta são os do núcleo (src/shared) quando existem; o resto
 * descreve o que as rotas devolvem. As datas chegam como texto ISO.
 */

import type { AcaoHoje, IndicadoresFrota, IndicadoresMultas, CustoMensal } from '../shared/indicadores.js';
import type { IndicadoresFornecedor } from '../shared/fornecedores.js';
import type {
  CanalFornecedor,
  EstadoMulta,
  EstadoOS,
  GravidadeMulta,
  MomentoChecklist,
  NivelCombustivel,
  RespostaItem,
  ResponsavelMulta,
  TipoAvaria,
  TipoItemChecklist,
  SituacaoPreventiva,
  StatusVeiculo,
  TipoManutencao,
  TipoVeiculo
} from '../shared/dominio.js';

export class ErroApi extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly detalhes?: unknown
  ) {
    super(message);
    this.name = 'ErroApi';
  }

  /** Erros de campo do Zod (`flatten().fieldErrors`), quando houver. */
  get campos(): Record<string, string[]> {
    const d = this.detalhes as { detalhes?: { fieldErrors?: Record<string, string[]> } } | undefined;
    return d?.detalhes?.fieldErrors ?? {};
  }

  /** Lista de problemas devolvida pelo check-list (422). */
  get problemas(): string[] {
    return (this.detalhes as { problemas?: string[] } | undefined)?.problemas ?? [];
  }
}

/** Datas como o JSON as entrega. */
type Json<T> = T extends Date
  ? string
  : T extends Array<infer U>
    ? Array<Json<U>>
    : T extends object
      ? { [K in keyof T]: Json<T[K]> }
      : T;

/** Leituras esperam a API subir por até ~15 s (503 do proxy ou rede fora). */
const ESPERAS_API_MS = [300, 500, 800, 1200, 1500, 2000, 2000, 3000, 3000];
const dormir = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Avisado quando uma chamada volta 401: a sessão venceu ou foi encerrada. */
export const EVENTO_SESSAO_ENCERRADA = 'transporte-cedro:sessao-encerrada';
/** 401 nelas é resposta normal (ninguém logado, senha errada), não sessão vencida. */
const ROTAS_DE_ENTRADA = new Set(['/api/sessao', '/api/entrar', '/api/identificacao', '/api/motorista/situacao']);

async function requisitar<T>(caminho: string, init?: RequestInit): Promise<T> {
  // Só leituras se repetem: repetir um POST poderia gravar duas vezes.
  const leitura = !init?.method || init.method === 'GET';
  const pedir = () =>
    fetch(caminho, {
      credentials: 'same-origin',
      ...init,
      headers: init?.body ? { 'content-type': 'application/json', ...(init.headers ?? {}) } : init?.headers
    });

  let resposta: Response | null = null;
  for (let tentativa = 0; ; tentativa++) {
    try {
      resposta = await pedir();
      if (resposta.status !== 503 || !leitura) break;
    } catch {
      if (!leitura) throw new ErroApi('Sem conexão com o servidor.', 0);
      resposta = null;
    }
    const espera = ESPERAS_API_MS[tentativa];
    if (espera === undefined) break;
    await dormir(espera);
  }
  if (!resposta) throw new ErroApi('Sem conexão com o servidor.', 0);
  const corpo = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const erro = (corpo as { erro?: string } | null)?.erro ?? 'Falha na comunicação com o servidor.';
    // Sessão vencida no meio do uso: a aplicação volta para a tela de entrada.
    if (resposta.status === 401 && !ROTAS_DE_ENTRADA.has(caminho.split('?')[0] ?? '')) {
      window.dispatchEvent(new Event(EVENTO_SESSAO_ENCERRADA));
    }
    throw new ErroApi(erro, resposta.status, corpo);
  }
  return corpo as T;
}

const enviar = <T>(caminho: string, corpo: unknown = {}) =>
  requisitar<T>(caminho, { method: 'POST', body: JSON.stringify(corpo) });
const substituir = <T>(caminho: string, corpo: unknown) =>
  requisitar<T>(caminho, { method: 'PUT', body: JSON.stringify(corpo) });

/* ------------------------------------------------------------------ tipos */

export interface Sessao {
  usuario: { id: number; nome: string; papel: 'GESTOR' | 'FUNCIONARIO'; motoristaId?: number; veiculoId?: number };
}

export interface PainelResposta {
  exercicio: number;
  acoesDeHoje: Array<Json<AcaoHoje>>;
  checklistsSemVisto: number;
  frota: Json<IndicadoresFrota>;
  custoMensal: CustoMensal[];
  multas: Json<IndicadoresMultas>;
}

export interface VeiculoLista {
  id: number;
  placa: string;
  tipo: TipoVeiculo;
  modelo: string;
  ano: number;
  km: number;
  status: StatusVeiculo;
  ultimaPreventivaKm: number;
  intervaloKm: number;
  ultimaPreventivaEm: string | null;
  intervaloMeses: number | null;
  preventiva: SituacaoPreventiva;
}

export interface MudancaStatus {
  id: number;
  de: StatusVeiculo;
  para: StatusVeiculo;
  motivo: string;
  em: string;
  autor: { nome: string } | null;
}

export interface Fornecedor {
  id: number;
  nome: string;
  especialidade: string;
  canal: CanalFornecedor;
  contato: string;
  ativo: boolean;
  _count?: { ordens: number };
}

/** Ficha do fornecedor: dados, OS recebidas e desempenho (shared/fornecedores.ts). */
export interface FornecedorFicha extends Fornecedor {
  ordens: Array<{
    id: number;
    numero: number;
    tipo: TipoManutencao;
    estado: EstadoOS;
    descricao: string;
    veiculo: { placa: string; modelo: string };
    valorOrcado: number | null;
    valorRealizado: number | null;
    abertaEm: string;
    direcionadaEm: string | null;
    concluidaEm: string | null;
    encerradaEm: string | null;
  }>;
  indicadores: IndicadoresFornecedor;
}

export interface OrdemLista {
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
  abertaEm: string;
  concluidaEm: string | null;
  encerradaEm: string | null;
  veiculo: { id: number; placa: string; modelo: string; km: number; status: StatusVeiculo };
  fornecedor: Fornecedor | null;
  proximosEstados: EstadoOS[];
}

export interface OrdemDetalhe extends OrdemLista {
  itens: Array<{ id: number; descricao: string; quantidade: number; valorUnitario: string }>;
  historico: Array<{ id: number; estado: EstadoOS; em: string; autorNome: string; observacao: string | null }>;
}

export interface TransicaoResposta {
  alerta: string | null;
}

export interface Motorista {
  id: number;
  cnh: string;
  cnhValidade: string;
  setor: string;
  /** Ex.: 123.***.***-09. O CPF completo não sai do servidor. */
  cpfMascarado: string;
  usuario: {
    id: number;
    nome: string;
    matricula: string | null;
    /** Preenchido enquanto a identificação estiver bloqueada por tentativas erradas. */
    bloqueadoAte: string | null;
  };
}

export interface MultaLista {
  id: number;
  ait: string;
  veiculoId: number;
  motoristaId: number | null;
  gravidade: GravidadeMulta;
  valor: string;
  local: string;
  cometidaEm: string;
  recebidaEm: string;
  prazoIndicacao: string;
  estado: EstadoMulta;
  responsavel: ResponsavelMulta;
  observacao: string | null;
  veiculo: { placa: string; modelo: string };
  motorista: { id: number; usuario: { nome: string } } | null;
}

export interface CondutorProvavel {
  motorista: { id: number; usuario: { nome: string } } | null;
  inicioEm?: string;
  fimEm?: string | null;
  aviso?: string;
}

export interface OpcoesIdentificacao {
  motoristas: Array<{ usuarioId: number; nome: string }>;
}

export interface VeiculoEscolha {
  id: number;
  placa: string;
  modelo: string;
  tipo: TipoVeiculo;
  status: StatusVeiculo;
  km: number;
}

/** Veículos que o motorista identificado pode escolher (GET /api/motorista/veiculos). */
export interface VeiculosDoMotorista {
  emPosse: VeiculoEscolha[];
  disponiveis: VeiculoEscolha[];
}

export interface SituacaoMotorista {
  motorista: { nome: string };
  veiculo: { id: number; placa: string; modelo: string; tipo: TipoVeiculo; status: StatusVeiculo; km: number };
  momentoSugerido: MomentoChecklist;
  saidaEm: string | null;
  ordens: Array<{ id: number; numero: number; estado: EstadoOS; tipo: TipoManutencao; descricao: string; abertaEm: string }>;
}

export interface ModeloChecklist {
  id: number;
  nome: string;
  codigo: string | null;
  revisao: number | null;
  itens: Array<{ id: number; ordem: number; nome: string; critico: boolean; tipo: TipoItemChecklist }>;
}

export interface AvariaMarcada {
  regiao: string;
  tipo: TipoAvaria;
  observacao?: string | null;
}

/** Check-list como o gestor confere (GET /api/checklists). */
export interface ChecklistDetalhe {
  id: number;
  momento: MomentoChecklist;
  km: number;
  criadoEm: string;
  nivelCombustivel: NivelCombustivel | null;
  observacoes: string | null;
  saidaImpedida: boolean;
  vistoEm: string | null;
  vistoPor: { nome: string } | null;
  veiculo: { id: number; placa: string; modelo: string; tipo: TipoVeiculo };
  motorista: { usuario: { nome: string } };
  modelo: { nome: string; codigo: string | null; revisao: number | null };
  respostas: Array<{
    id: number;
    resposta: RespostaItem;
    observacao: string | null;
    item: { id: number; ordem: number; nome: string; critico: boolean; tipo: TipoItemChecklist };
  }>;
  avarias: Array<AvariaMarcada & { id: number }>;
  ordemGerada: { id: number; numero: number; estado: EstadoOS } | null;
}

export interface EnvioChecklistResposta {
  checklistId: number;
  ordemGerada: { id: number; numero: number } | null;
  veiculoBloqueado: boolean;
  itensCriticos: string[];
  saidaImpedida: boolean;
  pendenciasPorte: string[];
  kmRodado: number;
}

export interface PortalFornecedor {
  ordem: {
    id: number;
    numero: number;
    fornecedorId: number | null;
    estado: EstadoOS;
    tipo: TipoManutencao;
    descricao: string;
    valorOrcado: number | null;
    valorRealizado: number | null;
    notaFiscal: string | null;
    abertaEm: string;
    veiculo: { placa: string; modelo: string; ano: number; tipo: TipoVeiculo };
    itens: Array<{ id: number; descricao: string; quantidade: number; valorUnitario: string }>;
  };
  naoConformidades: Array<{ item: string; critico: boolean; observacao: string | null }>;
  solicitante: string;
}

/* ------------------------------------------------------------- chamadas */

export const api = {
  sessao: () => requisitar<Sessao>('/api/sessao'),

  painel: () => requisitar<PainelResposta>('/api/painel'),

  veiculos: () => requisitar<VeiculoLista[]>('/api/veiculos'),
  historicoStatus: (id: number) => requisitar<MudancaStatus[]>(`/api/veiculos/${id}/historico-status`),
  cadastrarVeiculo: (corpo: unknown) => enviar<VeiculoLista>('/api/veiculos', corpo),

  fornecedores: () => requisitar<Fornecedor[]>('/api/fornecedores'),
  cadastrarFornecedor: (corpo: unknown) => enviar<Fornecedor>('/api/fornecedores', corpo),
  /** Ativos e inativos, para a página de Fornecedores. */
  todosFornecedores: () => requisitar<Fornecedor[]>('/api/fornecedores?todos=1'),
  fichaFornecedor: (id: number) => requisitar<FornecedorFicha>(`/api/fornecedores/${id}`),
  editarFornecedor: (id: number, corpo: unknown) => substituir<Fornecedor>(`/api/fornecedores/${id}`, corpo),
  ativarFornecedor: (id: number, ativo: boolean) => enviar<Fornecedor>(`/api/fornecedores/${id}/ativo`, { ativo }),

  motoristas: () => requisitar<Motorista[]>('/api/motoristas'),
  cadastrarMotorista: (corpo: unknown) => enviar<{ id: number }>('/api/motoristas', corpo),
  desbloquearIdentificacao: (usuarioId: number) => enviar<{ ok: true }>(`/api/usuarios/${usuarioId}/desbloquear`),
  redefinirSenha: (usuarioId: number, senha: string) =>
    enviar<{ ok: true }>(`/api/usuarios/${usuarioId}/senha`, { senha }),

  ordens: (filtro = '') => requisitar<OrdemLista[]>(`/api/os${filtro}`),
  ordem: (id: number) => requisitar<OrdemDetalhe>(`/api/os/${id}`),
  abrirOrdem: (corpo: unknown) => enviar<OrdemLista>('/api/os', corpo),
  transicao: (id: number, corpo: unknown) => enviar<TransicaoResposta>(`/api/os/${id}/transicao`, corpo),
  direcionar: (id: number, fornecedorId: number) =>
    enviar<{ link: string; expiraEm: string; canal: CanalFornecedor; contato: string }>(`/api/os/${id}/direcionar`, {
      fornecedorId
    }),

  multas: (filtro = '') => requisitar<MultaLista[]>(`/api/multas${filtro}`),
  prazoSugerido: (recebidaEm: string) =>
    requisitar<{ prazoIndicacao: string }>(`/api/multas/prazo-sugerido?recebidaEm=${encodeURIComponent(recebidaEm)}`),
  registrarMulta: (corpo: unknown) => enviar<MultaLista>('/api/multas', corpo),
  condutorProvavel: (id: number) => requisitar<CondutorProvavel>(`/api/multas/${id}/condutor-provavel`),
  indicarCondutor: (id: number, motoristaId: number, justificativa?: string) =>
    enviar<MultaLista>(`/api/multas/${id}/indicar`, { motoristaId, ...(justificativa ? { justificativa } : {}) }),
  emitirBoleto: (id: number) => enviar<MultaLista>(`/api/multas/${id}/boleto`),
  registrarPagamento: (id: number) => enviar<MultaLista>(`/api/multas/${id}/pagamento`),
  recurso: (id: number, resultado?: 'DEFERIDO' | 'INDEFERIDO') =>
    enviar<MultaLista>(`/api/multas/${id}/recurso`, resultado ? { resultado } : {}),
  definirResponsavel: (id: number, responsavel: ResponsavelMulta) =>
    enviar<MultaLista>(`/api/multas/${id}/responsavel`, { responsavel }),

  opcoesIdentificacao: () => requisitar<OpcoesIdentificacao>('/api/identificacao/opcoes'),
  identificar: (corpo: { usuarioId: number; senha: string }) =>
    enviar<{ usuario: { id: number; nome: string } }>('/api/identificacao', corpo),
  entrarGestor: (corpo: { email: string; senha: string }) =>
    enviar<{ usuario: { id: number; nome: string; papel: 'GESTOR' } }>('/api/entrar', corpo),
  sair: () => enviar<{ ok: true }>('/api/identificacao/sair'),
  sairDaPlataforma: () => enviar<{ ok: true }>('/api/sair'),
  situacaoMotorista: () => requisitar<SituacaoMotorista>('/api/motorista/situacao'),
  veiculosDoMotorista: () => requisitar<VeiculosDoMotorista>('/api/motorista/veiculos'),
  escolherVeiculo: (veiculoId: number) => enviar<{ ok: true }>('/api/motorista/veiculo', { veiculoId }),
  trocarVeiculo: () => enviar<{ ok: true }>('/api/motorista/trocar-veiculo'),
  modeloChecklist: (tipo: TipoVeiculo) => requisitar<ModeloChecklist>(`/api/checklists/modelo/${tipo}`),
  enviarChecklist: (corpo: {
    veiculoId: number;
    modeloId: number;
    momento: MomentoChecklist;
    km: number;
    nivelCombustivel: NivelCombustivel;
    respostas: Array<{ itemId: number; resposta: RespostaItem; observacao?: string }>;
    avarias: AvariaMarcada[];
    observacoes?: string;
  }) => enviar<EnvioChecklistResposta>('/api/checklists', corpo),
  checklists: (filtro: { semVisto?: boolean } = {}) =>
    requisitar<ChecklistDetalhe[]>(`/api/checklists${filtro.semVisto ? '?semVisto=1' : ''}`),
  checklist: (id: number) => requisitar<ChecklistDetalhe>(`/api/checklists/${id}`),
  darVisto: (id: number) => enviar<ChecklistDetalhe>(`/api/checklists/${id}/visto`),

  portal: (token: string) => requisitar<PortalFornecedor>(`/api/fornecedor/${encodeURIComponent(token)}`),
  enviarOrcamento: (token: string, corpo: unknown) =>
    enviar<{ total: number }>(`/api/fornecedor/${encodeURIComponent(token)}/orcamento`, corpo),
  iniciarServico: (token: string) => enviar<{ estado: EstadoOS }>(`/api/fornecedor/${encodeURIComponent(token)}/inicio`),
  concluirServico: (token: string, corpo: { valorRealizado: number; notaFiscal: string }) =>
    enviar<{ estado: EstadoOS }>(`/api/fornecedor/${encodeURIComponent(token)}/conclusao`, corpo)
};
