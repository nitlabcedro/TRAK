/**
 * Ordens de serviço: lista, detalhe com trilha de auditoria e transições.
 *
 * Cada formulário de transição roda `avaliarTransicao` (a mesma do servidor)
 * enquanto o gestor digita: o motivo da recusa aparece antes do envio.
 */

import { useMemo, useState, type FormEvent } from 'react';
import { api, type OrdemDetalhe, type OrdemLista } from '../api.js';
import {
  Aviso,
  Esqueleto,
  Esteira,
  EtiquetaOS,
  Icone,
  Modal,
  Vazio,
  mensagemDeErro,
  useCarregar,
  useToast
} from '../componentes.js';
import { brl, data, dataHora, km } from '../formato.js';
import { ROTULO_ESTADO_OS, exigeAlcadaSuperior, LIMITE_ALCADA_SETOR, type CanalFornecedor, type EstadoOS } from '../../shared/dominio.js';
import { avaliarTransicao, type DadosTransicao } from '../../shared/os-maquina.js';
import { linkEnvioFornecedor, mensagemEnvioLink } from '../../shared/fornecedores.js';
import { lerNumero } from '../../shared/numeros.js';

const GRUPOS: Array<{ id: string; rotulo: string; estados: EstadoOS[] | null }> = [
  { id: 'abertas', rotulo: 'Em andamento', estados: ['SOLICITADA', 'EM_AVALIACAO', 'DIRECIONADA', 'AUTORIZADA', 'EM_EXECUCAO', 'CONCLUIDA'] },
  { id: 'aprovacao', rotulo: 'Aguardando aprovação', estados: ['AGUARDANDO_APROVACAO'] },
  { id: 'encerradas', rotulo: 'Encerradas', estados: ['ENCERRADA'] },
  { id: 'recusadas', rotulo: 'Reprovadas e canceladas', estados: ['REPROVADA', 'CANCELADA'] },
  { id: 'todas', rotulo: 'Todas', estados: null }
];

export function Ordens() {
  const { dados: ordens, erro, recarregar } = useCarregar(() => api.ordens());
  const [grupo, setGrupo] = useState('abertas');
  const [aberta, setAberta] = useState<number | null>(null);
  const [abrindo, setAbrindo] = useState(false);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!ordens) return <Esqueleto forma="tabela" />;

  const filtro = GRUPOS.find(g => g.id === grupo)?.estados;
  const lista = filtro ? ordens.filter(o => filtro.includes(o.estado)) : ordens;

  return (
    <>
      <div className="linha barra-acoes">
        <div className="filtros" role="group" aria-label="Filtrar ordens">
          {GRUPOS.map(g => (
            <button
              type="button"
              key={g.id}
              className={`filtro${grupo === g.id ? ' ativo' : ''}`}
              aria-pressed={grupo === g.id}
              onClick={() => setGrupo(g.id)}
            >
              {g.rotulo}{' '}
              <span className="filtro__total">
                {g.estados ? ordens.filter(o => g.estados!.includes(o.estado)).length : ordens.length}
              </span>
            </button>
          ))}
        </div>
        <span className="espaco" />
        <button type="button" className="botao botao--primario" onClick={() => setAbrindo(true)}>
          <Icone nome="mais" /> Abrir OS
        </button>
      </div>

      {lista.length === 0 ? (
        <Vazio>Nenhuma ordem de serviço neste filtro.</Vazio>
      ) : (
        <div className="tabela-caixa">
          <table>
            <thead>
              <tr>
                <th>OS</th>
                <th>Veículo</th>
                <th>Descrição</th>
                <th>Tipo</th>
                <th>Estado</th>
                <th>Valor</th>
                <th>Aberta em</th>
              </tr>
            </thead>
            <tbody>
              {lista.map(o => (
                <tr key={o.id} className="clicavel" onClick={() => setAberta(o.id)}>
                  <td>
                    <button type="button" className="link-tabela mono" onClick={() => setAberta(o.id)}>
                      #{o.numero}
                    </button>
                  </td>
                  <td className="placa">{o.veiculo.placa}</td>
                  <td className="celula-texto">{o.descricao}</td>
                  <td>
                    <span className={`etiqueta ${o.tipo === 'PREVENTIVA' ? 'et-verde' : 'et-laranja'}`}>
                      {o.tipo === 'PREVENTIVA' ? 'Preventiva' : 'Corretiva'}
                    </span>
                  </td>
                  <td>
                    <EtiquetaOS estado={o.estado} />
                  </td>
                  <td className="mono">
                    {o.valorRealizado != null ? brl(o.valorRealizado) : o.valorOrcado != null ? (
                      <span className="kpi__nota">orçado {brl(o.valorOrcado)}</span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="mono">{data(o.abertaEm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal titulo="Ordem de serviço" aberto={aberta != null} aoFechar={() => setAberta(null)} largo>
        {aberta != null && <DetalheOS id={aberta} aoMudar={recarregar} />}
      </Modal>

      <Modal titulo="Abrir ordem de serviço" aberto={abrindo} aoFechar={() => setAbrindo(false)}>
        <AbrirOS
          aoSalvar={id => {
            setAbrindo(false);
            recarregar();
            setAberta(id);
          }}
        />
      </Modal>
    </>
  );
}

/* --------------------------------------------------------------- detalhe */

function DetalheOS({ id, aoMudar }: { id: number; aoMudar: () => void }) {
  const { dados: os, erro, recarregar } = useCarregar(() => api.ordem(id), [id]);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!os) return <Esqueleto forma="detalhe" />;

  const atualizar = () => {
    recarregar();
    aoMudar();
  };

  return (
    <>
      <div className="linha" style={{ flexWrap: 'wrap' }}>
        <strong className="mono">OS #{os.numero}</strong>
        <EtiquetaOS estado={os.estado} />
        <span className={`etiqueta ${os.tipo === 'PREVENTIVA' ? 'et-verde' : 'et-laranja'}`}>
          {os.tipo === 'PREVENTIVA' ? 'Preventiva' : 'Corretiva'}
        </span>
      </div>
      <Esteira estado={os.estado} />

      <div className="grade grade--resumo">
        <div>
          <div className="rotulo">Veículo</div>
          <span className="placa">{os.veiculo.placa}</span> <span className="kpi__nota">{os.veiculo.modelo}</span>
        </div>
        <div>
          <div className="rotulo">Fornecedor</div>
          {os.fornecedor?.nome ?? '—'}
        </div>
        <div>
          <div className="rotulo">Orçado</div>
          <span className="mono">{brl(os.valorOrcado)}</span>
          {exigeAlcadaSuperior(os.valorOrcado) && <span className="etiqueta et-laranja" style={{ marginLeft: '.4rem' }}>Diretoria</span>}
        </div>
        <div>
          <div className="rotulo">Realizado</div>
          <span className="mono">{brl(os.valorRealizado)}</span>
          {os.notaFiscal && <div className="kpi__nota">{os.notaFiscal}</div>}
        </div>
      </div>

      <p style={{ margin: '1rem 0 .25rem', fontSize: '.875rem' }}>{os.descricao}</p>
      <p className="kpi__nota">Origem: {os.origem}</p>

      {os.itens.length > 0 && (
        <>
          <h3 className="subtitulo">Orçamento</h3>
          <div className="tabela-caixa">
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Qtd.</th>
                  <th>Unitário</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {os.itens.map(i => (
                  <tr key={i.id}>
                    <td>{i.descricao}</td>
                    <td className="mono">{i.quantidade}</td>
                    <td className="mono">{brl(i.valorUnitario)}</td>
                    <td className="mono">{brl(Number(i.valorUnitario) * i.quantidade)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {os.proximosEstados.length > 0 && <Acoes os={os} aoMudar={atualizar} />}

      <h3 className="subtitulo">Trilha de auditoria</h3>
      <ul className="trilha">
        {os.historico.map(h => (
          <li key={h.id}>
            <time>{dataHora(h.em)}</time>
            <strong>{ROTULO_ESTADO_OS[h.estado]}</strong> · {h.autorNome}
            {h.observacao && <div className="kpi__nota">{h.observacao}</div>}
          </li>
        ))}
      </ul>
    </>
  );
}

/* ---------------------------------------------------------------- ações */

const ROTULO_ACAO: Partial<Record<EstadoOS, string>> = {
  EM_AVALIACAO: 'Iniciar avaliação',
  DIRECIONADA: 'Direcionar ao fornecedor',
  AGUARDANDO_APROVACAO: 'Registrar orçamento',
  AUTORIZADA: 'Aprovar orçamento',
  REPROVADA: 'Reprovar orçamento',
  EM_EXECUCAO: 'Iniciar execução',
  CONCLUIDA: 'Registrar conclusão',
  ENCERRADA: 'Encerrar e receber o veículo',
  CANCELADA: 'Cancelar OS'
};

function Acoes({ os, aoMudar }: { os: OrdemDetalhe; aoMudar: () => void }) {
  const [destino, setDestino] = useState<EstadoOS | null>(null);

  return (
    <div className="acoes-os">
      <h3 className="subtitulo">Próximo passo</h3>
      <div className="linha" style={{ flexWrap: 'wrap', gap: '.5rem' }}>
        {os.proximosEstados.map(e => (
          <button
            type="button"
            key={e}
            className={`botao ${e === 'CANCELADA' || e === 'REPROVADA' ? 'botao--perigo' : destino === e ? 'botao--primario' : 'botao--pastel'}`}
            aria-pressed={destino === e}
            onClick={() => setDestino(destino === e ? null : e)}
          >
            {ROTULO_ACAO[e] ?? ROTULO_ESTADO_OS[e]}
          </button>
        ))}
      </div>
      {destino && (
        <FormTransicao
          key={destino}
          os={os}
          destino={destino}
          aoConcluir={() => {
            setDestino(null);
            aoMudar();
          }}
        />
      )}
    </div>
  );
}

function FormTransicao({ os, destino, aoConcluir }: { os: OrdemDetalhe; destino: EstadoOS; aoConcluir: () => void }) {
  const toast = useToast();
  const { dados: fornecedores } = useCarregar(api.fornecedores);
  const [fornecedorId, setFornecedorId] = useState<number | ''>(os.fornecedorId ?? '');
  const [valorOrcado, setValorOrcado] = useState('');
  const [valorRealizado, setValorRealizado] = useState('');
  const [notaFiscal, setNotaFiscal] = useState('');
  const [kmDevolucao, setKmDevolucao] = useState('');
  const [observacao, setObservacao] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [link, setLink] = useState<{ link: string; expiraEm: string; canal: CanalFornecedor; contato: string } | null>(null);

  const numOuNulo = (v: string) => {
    const n = lerNumero(v);
    return Number.isNaN(n) ? null : n;
  };

  const dados: DadosTransicao = {
    fornecedorId: fornecedorId === '' ? null : fornecedorId,
    valorOrcado: numOuNulo(valorOrcado),
    valorRealizado: numOuNulo(valorRealizado),
    notaFiscal: notaFiscal || null,
    kmDevolucao: numOuNulo(kmDevolucao),
    kmAtualVeiculo: os.veiculo.km
  };

  // A mesma regra do servidor, rodando no navegador: o gestor vê o motivo antes de enviar.
  const veredito = useMemo(() => avaliarTransicao(os, destino, dados, 'GESTOR'), [os, destino, JSON.stringify(dados)]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!veredito.ok) return;
    setEnviando(true);
    setErro(null);
    try {
      if (destino === 'DIRECIONADA') {
        const r = await api.direcionar(os.id, Number(fornecedorId));
        setLink(r);
        toast('OS direcionada. Envie o link ao fornecedor.');
        return;
      }
      const { kmAtualVeiculo: _ignorado, ...corpo } = dados;
      const r = await api.transicao(os.id, { destino, ...corpo, ...(observacao ? { observacao } : {}) });
      toast(r.alerta ?? `OS ${ROTULO_ESTADO_OS[destino].toLowerCase()}.`);
      aoConcluir();
    } catch (err) {
      setErro(mensagemDeErro(err));
    } finally {
      setEnviando(false);
    }
  }

  if (link) {
    // Mensagem pronta para o canal da oficina (shared/fornecedores.ts): um clique abre o WhatsApp ou o e-mail.
    const nomeFornecedor = fornecedores?.find(f => f.id === fornecedorId)?.nome ?? 'equipe';
    const envio = linkEnvioFornecedor(
      link.canal,
      link.contato,
      mensagemEnvioLink({
        fornecedor: nomeFornecedor,
        numeroOS: os.numero,
        placa: os.veiculo.placa,
        modelo: os.veiculo.modelo,
        descricao: os.descricao,
        link: link.link,
        expiraEm: new Date(link.expiraEm)
      })
    );
    return (
      <div className="cartao cartao--interno">
        <Aviso tipo="info">
          Link de acesso do fornecedor gerado. Ele abre só esta OS, expira sozinho e é revogado quando a OS termina. Envie por{' '}
          <strong>{link.canal === 'WHATSAPP' ? 'WhatsApp' : 'e-mail'}</strong> para {link.contato}.
        </Aviso>
        <div className="linha" style={{ marginTop: '.75rem' }}>
          <input className="campo mono" readOnly value={link.link} aria-label="Link do fornecedor" onFocus={e => e.currentTarget.select()} />
          <button
            type="button"
            className="botao botao--secundario"
            onClick={() => navigator.clipboard.writeText(link.link).then(() => toast('Link copiado.'))}
          >
            <Icone nome="copiar" /> Copiar
          </button>
        </div>
        {!envio && (
          <p className="kpi__nota" style={{ marginTop: '.5rem' }}>
            O contato cadastrado não serve para abrir o {link.canal === 'WHATSAPP' ? 'WhatsApp' : 'e-mail'} direto: copie o link e
            corrija o contato em Fornecedores.
          </p>
        )}
        <div className="linha formulario__acoes">
          <span className="espaco" />
          <button type="button" className={`botao ${envio ? 'botao--secundario' : 'botao--primario'}`} onClick={aoConcluir}>
            Feito
          </button>
          {envio && (
            <a className="botao botao--primario" href={envio} target="_blank" rel="noopener noreferrer">
              <Icone nome={link.canal === 'WHATSAPP' ? 'mensagem' : 'email'} />
              {link.canal === 'WHATSAPP' ? 'Enviar pelo WhatsApp' : 'Enviar por e-mail'}
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <form className="cartao cartao--interno formulario" onSubmit={enviar} noValidate>
      {destino === 'DIRECIONADA' && (
        <div className="campo-grupo">
          <label htmlFor="t-forn">Fornecedor</label>
          <select
            id="t-forn"
            className="campo"
            value={fornecedorId}
            onChange={e => setFornecedorId(e.target.value ? Number(e.target.value) : '')}
          >
            <option value="">Escolha a oficina…</option>
            {fornecedores?.map(f => (
              <option key={f.id} value={f.id}>
                {f.nome} — {f.especialidade} ({f.canal === 'WHATSAPP' ? 'WhatsApp' : 'e-mail'})
              </option>
            ))}
          </select>
        </div>
      )}

      {destino === 'AGUARDANDO_APROVACAO' && (
        <div className="campo-grupo">
          <label htmlFor="t-orc">Valor do orçamento (R$)</label>
          <input id="t-orc" className="campo mono" inputMode="decimal" value={valorOrcado} onChange={e => setValorOrcado(e.target.value)} />
          <span className="kpi__nota">Use quando o fornecedor mandou o orçamento fora do link (WhatsApp, papel).</span>
        </div>
      )}

      {(destino === 'AUTORIZADA' || destino === 'REPROVADA') && exigeAlcadaSuperior(os.valorOrcado) && (
        <Aviso tipo="atencao">
          Orçamento de {brl(os.valorOrcado)}, acima da alçada do setor ({brl(LIMITE_ALCADA_SETOR)}): a decisão é da diretoria.
          Registre o aval na observação.
        </Aviso>
      )}

      {destino === 'CONCLUIDA' && (
        <div className="grade grade--form">
          <div className="campo-grupo">
            <label htmlFor="t-real">Valor realizado (R$)</label>
            <input id="t-real" className="campo mono" inputMode="decimal" value={valorRealizado} onChange={e => setValorRealizado(e.target.value)} />
          </div>
          <div className="campo-grupo">
            <label htmlFor="t-nf">Nota fiscal</label>
            <input id="t-nf" className="campo" value={notaFiscal} onChange={e => setNotaFiscal(e.target.value)} placeholder="NF 12345" />
          </div>
        </div>
      )}

      {destino === 'ENCERRADA' && (
        <div className="campo-grupo">
          <label htmlFor="t-km">Hodômetro na devolução (km)</label>
          <input id="t-km" className="campo mono" inputMode="numeric" value={kmDevolucao} onChange={e => setKmDevolucao(e.target.value)} />
          <span className="kpi__nota">Última leitura registrada: {km(os.veiculo.km)}.</span>
        </div>
      )}

      <div className="campo-grupo">
        <label htmlFor="t-obs">Observação {destino === 'CANCELADA' || destino === 'REPROVADA' ? '(motivo)' : '(opcional)'}</label>
        <textarea id="t-obs" className="campo" value={observacao} onChange={e => setObservacao(e.target.value)} maxLength={1000} />
      </div>

      {!veredito.ok && <Aviso tipo="atencao">{veredito.motivo}</Aviso>}
      {/* Na aprovação, o aviso de alçada acima já diz o mesmo, com os valores. */}
      {veredito.ok && veredito.alerta && destino !== 'AUTORIZADA' && <Aviso tipo="atencao">{veredito.alerta}</Aviso>}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <div className="linha formulario__acoes">
        <span className="espaco" />
        <button
          type="submit"
          className={`botao ${destino === 'CANCELADA' || destino === 'REPROVADA' ? 'botao--perigo' : 'botao--primario'}`}
          disabled={!veredito.ok || enviando}
        >
          {enviando ? 'Enviando…' : `Confirmar: ${ROTULO_ACAO[destino] ?? ROTULO_ESTADO_OS[destino]}`}
        </button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------ abrir OS */

function AbrirOS({ aoSalvar }: { aoSalvar: (id: number) => void }) {
  const toast = useToast();
  const { dados: veiculos } = useCarregar(api.veiculos);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setEnviando(true);
    setErro(null);
    try {
      const os = await api.abrirOrdem({
        veiculoId: Number(f.get('veiculoId')),
        tipo: f.get('tipo'),
        descricao: String(f.get('descricao') ?? ''),
        origem: 'Abertura pelo gestor'
      });
      toast(`OS #${os.numero} aberta.`);
      aoSalvar(os.id);
    } catch (err) {
      setErro(mensagemDeErro(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="formulario" onSubmit={salvar}>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="campo-grupo">
        <label htmlFor="a-veic">Veículo</label>
        <select id="a-veic" name="veiculoId" className="campo" required defaultValue="">
          <option value="" disabled>
            Escolha o veículo…
          </option>
          {veiculos?.map(v => (
            <option key={v.id} value={v.id}>
              {v.placa} — {v.modelo}
            </option>
          ))}
        </select>
      </div>
      <fieldset className="campo-grupo campo-grupo--opcoes">
        <legend>Classificação</legend>
        <label className="opcao">
          <input type="radio" name="tipo" value="PREVENTIVA" defaultChecked /> Preventiva
        </label>
        <label className="opcao">
          <input type="radio" name="tipo" value="CORRETIVA" /> Corretiva
        </label>
      </fieldset>
      <div className="campo-grupo">
        <label htmlFor="a-desc">Descrição do serviço</label>
        <textarea id="a-desc" name="descricao" className="campo" required minLength={5} />
      </div>
      <p className="kpi__nota">Não conformidades do check-list já abrem OS corretiva sozinhas.</p>
      <div className="linha formulario__acoes">
        <span className="espaco" />
        <button type="submit" className="botao botao--primario" disabled={enviando}>
          {enviando ? 'Abrindo…' : 'Abrir OS'}
        </button>
      </div>
    </form>
  );
}

export type { OrdemLista };
