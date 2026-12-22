/**
 * Portal do fornecedor: abre pelo link com token, sem conta e sem senha.
 * Mostra só aquela OS e as ações que a máquina de estados permite ao fornecedor.
 */

import { useState, type FormEvent } from 'react';
import { api, type PortalFornecedor } from '../api.js';
import { Aviso, Esqueleto, Esteira, EtiquetaOS, Icone, Marca, mensagemDeErro, useCarregar } from '../componentes.js';
import { brl, data } from '../formato.js';
import { LIMITE_ALCADA_SETOR } from '../../shared/dominio.js';
import { avaliarTransicao } from '../../shared/os-maquina.js';
import { lerNumero } from '../../shared/numeros.js';

export function PortalFornecedorVista({ token }: { token: string }) {
  const { dados, erro, recarregar } = useCarregar(() => api.portal(token), [token]);

  return (
    <div className="movel movel--largo">
      <header className="movel__topo">
        <span className="movel__marca">
          <Marca clara className="movel__logo" /> Fornecedor
        </span>
      </header>
      {erro && (
        <div className="movel__corpo">
          <Aviso tipo="erro">
            {erro} Se o serviço ainda está em andamento, peça um link novo ao Setor Transportes.
          </Aviso>
        </div>
      )}
      {!dados && !erro && <Esqueleto forma="cartoes" />}
      {dados && <Conteudo dados={dados} token={token} aoMudar={recarregar} />}
    </div>
  );
}

function Conteudo({ dados, token, aoMudar }: { dados: PortalFornecedor; token: string; aoMudar: () => void }) {
  const { ordem } = dados;
  const pode = (destino: 'AGUARDANDO_APROVACAO' | 'EM_EXECUCAO' | 'CONCLUIDA') =>
    avaliarTransicao(ordem, destino, { valorOrcado: 1, valorRealizado: 1, notaFiscal: 'x' }, 'FORNECEDOR').ok;

  return (
    <div className="movel__corpo">
      <p className="kpi__nota">{dados.solicitante}</p>
      <div className="linha" style={{ flexWrap: 'wrap' }}>
        <h1 className="movel__titulo">OS #{ordem.numero}</h1>
        <span className="espaco" />
        <EtiquetaOS estado={ordem.estado} />
      </div>
      <Esteira estado={ordem.estado} />

      <div className="cartao">
        <div className="linha">
          <span className="placa movel__placa">{ordem.veiculo.placa}</span>
          <span className="kpi__nota">
            {ordem.veiculo.modelo} · {ordem.veiculo.ano}
          </span>
        </div>
        <p style={{ fontSize: '.875rem', margin: '.75rem 0 .25rem' }}>{ordem.descricao}</p>
        <p className="kpi__nota">
          {ordem.tipo === 'PREVENTIVA' ? 'Manutenção preventiva' : 'Manutenção corretiva'} · aberta em {data(ordem.abertaEm)}
        </p>
      </div>

      {dados.naoConformidades.length > 0 && (
        <>
          <h2 className="subtitulo">Encontrado no check-list</h2>
          <ul className="lista-simples">
            {dados.naoConformidades.map(n => (
              <li key={n.item}>
                <strong>{n.item}</strong> {n.critico && <span className="critico">CRÍTICO</span>}
                {n.observacao && <div className="kpi__nota">{n.observacao}</div>}
              </li>
            ))}
          </ul>
        </>
      )}

      {ordem.itens.length > 0 && (
        <>
          <h2 className="subtitulo">Orçamento enviado</h2>
          <ul className="lista-simples">
            {ordem.itens.map(i => (
              <li key={i.id} className="linha">
                <span>
                  {i.quantidade}× {i.descricao}
                </span>
                <span className="espaco" />
                <span className="mono">{brl(Number(i.valorUnitario) * i.quantidade)}</span>
              </li>
            ))}
          </ul>
          <p className="linha" style={{ fontWeight: 700 }}>
            Total <span className="espaco" /> <span className="mono">{brl(ordem.valorOrcado)}</span>
          </p>
        </>
      )}

      {ordem.estado === 'AGUARDANDO_APROVACAO' && (
        <Aviso tipo="info">Orçamento recebido. Aguarde a aprovação do Setor Transportes antes de começar o serviço.</Aviso>
      )}
      {ordem.estado === 'REPROVADA' && <Aviso tipo="erro">Orçamento reprovado. Não execute o serviço.</Aviso>}

      {pode('AGUARDANDO_APROVACAO') && <EnviarOrcamento token={token} aoEnviar={aoMudar} />}
      {pode('EM_EXECUCAO') && <IniciarServico token={token} aoIniciar={aoMudar} />}
      {pode('CONCLUIDA') && <ConcluirServico token={token} aoConcluir={aoMudar} />}

      {['CONCLUIDA', 'ENCERRADA'].includes(ordem.estado) && (
        <Aviso tipo="info">
          Serviço concluído{ordem.valorRealizado != null ? ` por ${brl(ordem.valorRealizado)}` : ''}
          {ordem.notaFiscal ? `, ${ordem.notaFiscal}` : ''}. Obrigado!
        </Aviso>
      )}
    </div>
  );
}

interface Linha {
  descricao: string;
  quantidade: string;
  valorUnitario: string;
}

const linhaVazia = (): Linha => ({ descricao: '', quantidade: '1', valorUnitario: '' });
const numero = lerNumero;

function EnviarOrcamento({ token, aoEnviar }: { token: string; aoEnviar: () => void }) {
  const [linhas, setLinhas] = useState<Linha[]>([linhaVazia()]);
  const [prazoDias, setPrazoDias] = useState('');
  const [observacao, setObservacao] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const total = linhas.reduce((s, l) => s + (numero(l.valorUnitario) || 0) * (Number(l.quantidade) || 0), 0);
  const validas = linhas.every(l => l.descricao.trim().length >= 2 && Number(l.quantidade) > 0 && numero(l.valorUnitario) > 0);

  const mudar = (i: number, campo: keyof Linha, valor: string) =>
    setLinhas(ls => ls.map((l, j) => (j === i ? { ...l, [campo]: valor } : l)));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      await api.enviarOrcamento(token, {
        itens: linhas.map(l => ({
          descricao: l.descricao.trim(),
          quantidade: Number(l.quantidade),
          valorUnitario: numero(l.valorUnitario)
        })),
        ...(prazoDias ? { prazoDias: Number(prazoDias) } : {}),
        ...(observacao.trim() ? { observacao: observacao.trim() } : {})
      });
      aoEnviar();
    } catch (err) {
      setErro(mensagemDeErro(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="cartao formulario" onSubmit={enviar}>
      <h2 className="subtitulo" style={{ marginTop: 0 }}>Enviar orçamento</h2>
      <p className="kpi__nota">Separe peças e mão de obra em linhas diferentes.</p>
      {linhas.map((l, i) => (
        <div className="orcamento-linha" key={i}>
          <div className="campo-grupo">
            <label htmlFor={`o-d-${i}`}>Item {i + 1}</label>
            <input id={`o-d-${i}`} className="campo" placeholder="Peça ou serviço" value={l.descricao} onChange={e => mudar(i, 'descricao', e.target.value)} />
          </div>
          <div className="campo-grupo">
            <label htmlFor={`o-q-${i}`}>Qtd.</label>
            <input id={`o-q-${i}`} className="campo mono" inputMode="numeric" value={l.quantidade} onChange={e => mudar(i, 'quantidade', e.target.value.replace(/\D/g, ''))} />
          </div>
          <div className="campo-grupo">
            <label htmlFor={`o-v-${i}`}>Valor unit. (R$)</label>
            <input id={`o-v-${i}`} className="campo mono" inputMode="decimal" value={l.valorUnitario} onChange={e => mudar(i, 'valorUnitario', e.target.value)} />
          </div>
          {linhas.length > 1 && (
            <button
              type="button"
              className="botao botao--secundario botao--pequeno orcamento-linha__remover"
              aria-label={`Remover item ${i + 1}`}
              onClick={() => setLinhas(ls => ls.filter((_, j) => j !== i))}
            >
              <Icone nome="fechar" />
            </button>
          )}
        </div>
      ))}
      <button type="button" className="botao botao--pastel" onClick={() => setLinhas(ls => [...ls, linhaVazia()])}>
        <Icone nome="mais" /> Adicionar item
      </button>
      <div className="grade grade--form">
        <div className="campo-grupo">
          <label htmlFor="o-prazo">Prazo de execução (dias)</label>
          <input id="o-prazo" className="campo mono" inputMode="numeric" value={prazoDias} onChange={e => setPrazoDias(e.target.value.replace(/\D/g, ''))} />
        </div>
      </div>
      <div className="campo-grupo">
        <label htmlFor="o-obs">Observação (opcional)</label>
        <textarea id="o-obs" className="campo" value={observacao} onChange={e => setObservacao(e.target.value)} maxLength={1000} />
      </div>
      <p className="linha" style={{ fontWeight: 700 }}>
        Total <span className="espaco" /> <span className="mono">{brl(total)}</span>
      </p>
      {total > LIMITE_ALCADA_SETOR && (
        <p className="kpi__nota">Valores acima de {brl(LIMITE_ALCADA_SETOR)} passam pela diretoria e a aprovação pode demorar mais.</p>
      )}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <button type="submit" className="botao botao--primario botao--bloco" disabled={!validas || enviando}>
        {enviando ? 'Enviando…' : 'Enviar orçamento'}
      </button>
    </form>
  );
}

function IniciarServico({ token, aoIniciar }: { token: string; aoIniciar: () => void }) {
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  return (
    <div className="cartao formulario">
      <Aviso tipo="info">Orçamento aprovado. Quando o veículo chegar e o serviço começar, avise aqui.</Aviso>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <button
        type="button"
        className="botao botao--primario botao--bloco"
        disabled={enviando}
        onClick={async () => {
          setEnviando(true);
          setErro(null);
          try {
            await api.iniciarServico(token);
            aoIniciar();
          } catch (e) {
            setErro(mensagemDeErro(e));
          } finally {
            setEnviando(false);
          }
        }}
      >
        {enviando ? 'Registrando…' : 'Iniciar serviço'}
      </button>
    </div>
  );
}

function ConcluirServico({ token, aoConcluir }: { token: string; aoConcluir: () => void }) {
  const [valor, setValor] = useState('');
  const [nota, setNota] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const v = numero(valor);

  async function concluir(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      await api.concluirServico(token, { valorRealizado: v, notaFiscal: nota.trim() });
      aoConcluir();
    } catch (err) {
      setErro(mensagemDeErro(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="cartao formulario" onSubmit={concluir}>
      <h2 className="subtitulo" style={{ marginTop: 0 }}>Concluir serviço</h2>
      <p className="kpi__nota">A conclusão exige o valor final e a nota fiscal: é com eles que o custo entra nos indicadores.</p>
      <div className="campo-grupo">
        <label htmlFor="c-valor">Valor realizado (R$)</label>
        <input id="c-valor" className="campo mono" inputMode="decimal" value={valor} onChange={e => setValor(e.target.value)} />
      </div>
      <div className="campo-grupo">
        <label htmlFor="c-nf">Número da nota fiscal</label>
        <input id="c-nf" className="campo" value={nota} onChange={e => setNota(e.target.value)} placeholder="NF 12345" />
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <button type="submit" className="botao botao--primario botao--bloco" disabled={!(v > 0) || !nota.trim() || enviando}>
        {enviando ? 'Enviando…' : 'Concluir serviço'}
      </button>
    </form>
  );
}
