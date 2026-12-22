/**
 * Multas: o prazo de indicação do condutor é coluna, filtro e alerta.
 *
 * Toda ação é antecipada com `avaliarAcaoMulta` (a mesma regra do servidor).
 */

import { useState, type FormEvent } from 'react';
import { api, ErroApi, type MultaLista } from '../api.js';
import {
  Aviso,
  Esqueleto,
  ErroCampo,
  EtiquetaGravidade,
  EtiquetaMulta,
  Icone,
  Modal,
  Vazio,
  mensagemDeErro,
  useCarregar,
  useToast
} from '../componentes.js';
import { brl, data, dataHora, deInputData, deInputDataHora, diasRestantesTexto, paraInputData } from '../formato.js';
import { GRAVIDADES_MULTA, ROTULO_GRAVIDADE, diasAte, sugerirPrazoIndicacao, type EstadoMulta } from '../../shared/dominio.js';
import { avaliarAcaoMulta, type AcaoMulta } from '../../shared/multas.js';
import { lerNumero } from '../../shared/numeros.js';

const AGUARDANDO = new Set<EstadoMulta>(['NOVA', 'NOTIFICADA']);

const FILTROS: Array<{ id: string; rotulo: string; teste: (m: MultaLista) => boolean }> = [
  { id: 'sem-condutor', rotulo: 'Sem condutor', teste: m => AGUARDANDO.has(m.estado) },
  { id: 'pendentes', rotulo: 'Pendentes', teste: m => !['PAGA', 'ARQUIVADA', 'PRAZO_PERDIDO'].includes(m.estado) },
  { id: 'prazo-perdido', rotulo: 'Prazo perdido', teste: m => m.estado === 'PRAZO_PERDIDO' },
  { id: 'encerradas', rotulo: 'Pagas e arquivadas', teste: m => m.estado === 'PAGA' || m.estado === 'ARQUIVADA' },
  { id: 'todas', rotulo: 'Todas', teste: () => true }
];

export function Multas() {
  const { dados: multas, erro, recarregar } = useCarregar(() => api.multas());
  const [filtro, setFiltro] = useState('sem-condutor');
  const [aberta, setAberta] = useState<number | null>(null);
  const [cadastrando, setCadastrando] = useState(false);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!multas) return <Esqueleto forma="tabela" />;

  const hoje = new Date();
  const teste = FILTROS.find(f => f.id === filtro)!.teste;
  const lista = multas.filter(teste);
  const selecionada = multas.find(m => m.id === aberta) ?? null;

  return (
    <>
      <div className="linha barra-acoes">
        <div className="filtros" role="group" aria-label="Filtrar multas">
          {FILTROS.map(f => (
            <button
              type="button"
              key={f.id}
              className={`filtro${filtro === f.id ? ' ativo' : ''}`}
              aria-pressed={filtro === f.id}
              onClick={() => setFiltro(f.id)}
            >
              {f.rotulo} <span className="filtro__total">{multas.filter(f.teste).length}</span>
            </button>
          ))}
        </div>
        <span className="espaco" />
        <button type="button" className="botao botao--primario" onClick={() => setCadastrando(true)}>
          <Icone nome="mais" /> Lançar multa
        </button>
      </div>

      {lista.length === 0 ? (
        <Vazio>Nenhuma multa neste filtro.</Vazio>
      ) : (
        <div className="tabela-caixa">
          <table>
            <thead>
              <tr>
                <th>AIT</th>
                <th>Veículo</th>
                <th>Gravidade</th>
                <th>Valor</th>
                <th>Infração</th>
                <th>Prazo de indicação</th>
                <th>Condutor</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {lista.map(m => {
                const dias = diasAte(hoje, new Date(m.prazoIndicacao));
                const correndo = AGUARDANDO.has(m.estado);
                return (
                  <tr key={m.id} className="clicavel" onClick={() => setAberta(m.id)}>
                    <td>
                      <button type="button" className="link-tabela mono" onClick={() => setAberta(m.id)}>
                        {m.ait}
                      </button>
                    </td>
                    <td className="placa">{m.veiculo.placa}</td>
                    <td>
                      <EtiquetaGravidade gravidade={m.gravidade} />
                    </td>
                    <td className="mono">{brl(m.valor)}</td>
                    <td className="mono">{data(m.cometidaEm)}</td>
                    <td>
                      <span className="mono">{data(m.prazoIndicacao)}</span>
                      {correndo && (
                        <span className={`etiqueta ${dias <= 3 ? 'et-vermelha' : dias <= 7 ? 'et-amarela' : 'et-cinza'}`} style={{ marginLeft: '.4rem' }}>
                          {diasRestantesTexto(dias)}
                        </span>
                      )}
                    </td>
                    <td>{m.motorista?.usuario.nome ?? <span className="kpi__nota">—</span>}</td>
                    <td>
                      <EtiquetaMulta estado={m.estado} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal titulo={selecionada ? `Multa ${selecionada.ait}` : ''} aberto={!!selecionada} aoFechar={() => setAberta(null)} largo>
        {selecionada && <DetalheMulta multa={selecionada} aoMudar={recarregar} />}
      </Modal>

      <Modal titulo="Lançar multa" aberto={cadastrando} aoFechar={() => setCadastrando(false)}>
        <LancarMulta
          aoSalvar={() => {
            setCadastrando(false);
            recarregar();
          }}
        />
      </Modal>
    </>
  );
}

/* --------------------------------------------------------------- detalhe */

function DetalheMulta({ multa, aoMudar }: { multa: MultaLista; aoMudar: () => void }) {
  const toast = useToast();
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const hoje = new Date();
  const pura = { estado: multa.estado, motoristaId: multa.motoristaId, prazoIndicacao: new Date(multa.prazoIndicacao) };
  const pode = (acao: AcaoMulta) => avaliarAcaoMulta(pura, acao, hoje);

  async function executar(fazer: () => Promise<unknown>, mensagem: string) {
    setEnviando(true);
    setErro(null);
    try {
      await fazer();
      toast(mensagem);
      aoMudar();
    } catch (e) {
      setErro(mensagemDeErro(e));
      // Prazo vencido descoberto agora: o servidor já gravou PRAZO_PERDIDO.
      if (e instanceof ErroApi && e.status === 409) aoMudar();
    } finally {
      setEnviando(false);
    }
  }

  const dias = diasAte(hoje, pura.prazoIndicacao);
  const botoes: Array<{ acao: AcaoMulta; rotulo: string; fazer: () => Promise<unknown>; ok: string; perigo?: boolean }> = [
    { acao: { tipo: 'EMITIR_BOLETO' }, rotulo: 'Emitir boleto', fazer: () => api.emitirBoleto(multa.id), ok: 'Boleto emitido.' },
    { acao: { tipo: 'REGISTRAR_PAGAMENTO' }, rotulo: 'Registrar pagamento', fazer: () => api.registrarPagamento(multa.id), ok: 'Pagamento registrado.' },
    { acao: { tipo: 'RECORRER' }, rotulo: 'Entrar com recurso', fazer: () => api.recurso(multa.id), ok: 'Recurso registrado.' },
    { acao: { tipo: 'RECURSO_DEFERIDO' }, rotulo: 'Recurso deferido', fazer: () => api.recurso(multa.id, 'DEFERIDO'), ok: 'Multa arquivada.' },
    { acao: { tipo: 'RECURSO_INDEFERIDO' }, rotulo: 'Recurso indeferido', fazer: () => api.recurso(multa.id, 'INDEFERIDO'), ok: 'Recurso indeferido: boleto reaberto.', perigo: true }
  ];

  return (
    <>
      <div className="linha" style={{ flexWrap: 'wrap' }}>
        <EtiquetaMulta estado={multa.estado} />
        <EtiquetaGravidade gravidade={multa.gravidade} />
        <span className="etiqueta et-cinza">{multa.responsavel === 'MOTORISTA' ? 'Motorista arca' : 'Empresa arca'}</span>
      </div>

      <div className="grade grade--resumo" style={{ margin: '1rem 0' }}>
        <div>
          <div className="rotulo">Veículo</div>
          <span className="placa">{multa.veiculo.placa}</span> <span className="kpi__nota">{multa.veiculo.modelo}</span>
        </div>
        <div>
          <div className="rotulo">Valor</div>
          <span className="mono">{brl(multa.valor)}</span>
        </div>
        <div>
          <div className="rotulo">Infração</div>
          {dataHora(multa.cometidaEm)}
          <div className="kpi__nota">{multa.local}</div>
        </div>
        <div>
          <div className="rotulo">Prazo de indicação</div>
          <span className="mono">{data(multa.prazoIndicacao)}</span>
          {AGUARDANDO.has(multa.estado) && <div className="kpi__nota">{diasRestantesTexto(dias)}</div>}
        </div>
      </div>

      {multa.estado === 'PRAZO_PERDIDO' && (
        <Aviso tipo="erro">Prazo de indicação perdido: a pontuação ficou com a empresa e o valor costuma dobrar.</Aviso>
      )}

      {AGUARDANDO.has(multa.estado) && <IndicarCondutor multa={multa} aoMudar={aoMudar} />}

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <h3 className="subtitulo">Ações</h3>
      <div className="linha" style={{ flexWrap: 'wrap', gap: '.5rem' }}>
        {botoes.map(b => {
          const r = pode(b.acao);
          return (
            <button
              type="button"
              key={b.acao.tipo}
              className={`botao ${b.perigo ? 'botao--perigo' : 'botao--pastel'}`}
              disabled={!r.ok || enviando}
              title={r.ok ? undefined : r.motivo}
              onClick={() => executar(b.fazer, b.ok)}
            >
              {b.rotulo}
            </button>
          );
        })}
      </div>
      {(() => {
        const motivo = botoes.map(b => pode(b.acao)).find(r => !r.ok && 'marcarPrazoPerdido' in r && r.marcarPrazoPerdido);
        return motivo && !motivo.ok ? <p className="kpi__nota">{motivo.motivo}</p> : null;
      })()}

      <h3 className="subtitulo">Quem arca com o valor</h3>
      <div className="linha" style={{ gap: '.5rem' }}>
        {(['EMPRESA', 'MOTORISTA'] as const).map(resp => {
          const r = pode({ tipo: 'DEFINIR_RESPONSAVEL', responsavel: resp });
          return (
            <button
              type="button"
              key={resp}
              className={`botao ${multa.responsavel === resp ? 'botao--primario' : 'botao--secundario'}`}
              aria-pressed={multa.responsavel === resp}
              disabled={!r.ok || enviando || multa.responsavel === resp}
              title={r.ok ? undefined : r.motivo}
              onClick={() => executar(() => api.definirResponsavel(multa.id, resp), 'Responsável atualizado.')}
            >
              {resp === 'EMPRESA' ? 'Empresa' : 'Motorista'}
            </button>
          );
        })}
      </div>
    </>
  );
}

function IndicarCondutor({ multa, aoMudar }: { multa: MultaLista; aoMudar: () => void }) {
  const toast = useToast();
  const { dados: sugestao } = useCarregar(() => api.condutorProvavel(multa.id), [multa.id]);
  const { dados: motoristas } = useCarregar(api.motoristas);
  const [escolhido, setEscolhido] = useState<number | ''>('');
  const [justificativa, setJustificativa] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const sugerido = sugestao?.motorista?.id;
  const motoristaId = escolhido === '' ? (sugerido ?? '') : escolhido;

  async function indicar(e: FormEvent) {
    e.preventDefault();
    if (motoristaId === '') return;
    setEnviando(true);
    setErro(null);
    try {
      await api.indicarCondutor(multa.id, motoristaId, justificativa || undefined);
      toast('Condutor indicado.');
      aoMudar();
    } catch (err) {
      setErro(mensagemDeErro(err));
      aoMudar();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="cartao cartao--interno formulario" onSubmit={indicar}>
      <div className="rotulo">Indicar condutor</div>
      {!sugestao && <Esqueleto linhas={2} texto="Procurando quem estava com o veículo…" />}
      {sugestao?.motorista && (
        <Aviso tipo="info">
          Condutor provável: <strong>{sugestao.motorista.usuario.nome}</strong>, com a posse do veículo desde{' '}
          {dataHora(sugestao.inicioEm)}
          {sugestao.fimEm ? ` até ${dataHora(sugestao.fimEm)}` : ' (ainda com ele)'}. É uma sugestão: confira antes de indicar.
        </Aviso>
      )}
      {sugestao && !sugestao.motorista && <Aviso tipo="atencao">{sugestao.aviso}</Aviso>}
      <div className="campo-grupo">
        <label htmlFor="i-mot">Motorista</label>
        <select
          id="i-mot"
          className="campo"
          value={motoristaId}
          onChange={e => setEscolhido(e.target.value ? Number(e.target.value) : '')}
        >
          <option value="">Escolha o motorista…</option>
          {motoristas?.map(m => (
            <option key={m.id} value={m.id}>
              {m.usuario.nome}
              {m.id === sugerido ? ' (sugerido)' : ''}
            </option>
          ))}
        </select>
      </div>
      <div className="campo-grupo">
        <label htmlFor="i-just">Justificativa (opcional)</label>
        <input id="i-just" className="campo" value={justificativa} onChange={e => setJustificativa(e.target.value)} maxLength={500} />
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="linha formulario__acoes">
        <span className="espaco" />
        <button type="submit" className="botao botao--primario" disabled={motoristaId === '' || enviando}>
          {enviando ? 'Indicando…' : 'Indicar condutor'}
        </button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------ cadastro */

function LancarMulta({ aoSalvar }: { aoSalvar: () => void }) {
  const toast = useToast();
  const { dados: veiculos } = useCarregar(api.veiculos);
  const hoje = paraInputData();
  const [recebidaEm, setRecebidaEm] = useState(hoje);
  const [prazo, setPrazo] = useState(paraInputData(sugerirPrazoIndicacao(new Date(`${hoje}T12:00:00`))));
  const [prazoTocado, setPrazoTocado] = useState(false);
  const [campos, setCampos] = useState<Record<string, string[]>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  function mudarRecebimento(valor: string) {
    setRecebidaEm(valor);
    // Sugestão de 30 dias só enquanto o gestor não digitou o prazo da notificação.
    if (!prazoTocado && valor) setPrazo(paraInputData(sugerirPrazoIndicacao(new Date(`${valor}T12:00:00`))));
  }

  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const dia = String(f.get('diaInfracao') ?? '');
    const hora = String(f.get('horaInfracao') ?? '');
    setEnviando(true);
    setErro(null);
    setCampos({});
    try {
      await api.registrarMulta({
        ait: String(f.get('ait') ?? ''),
        veiculoId: Number(f.get('veiculoId')),
        gravidade: f.get('gravidade'),
        valor: lerNumero(String(f.get('valor') ?? '')),
        local: String(f.get('local') ?? ''),
        cometidaEm: dia && hora ? deInputDataHora(dia, hora) : undefined,
        recebidaEm: recebidaEm ? deInputData(recebidaEm) : undefined,
        prazoIndicacao: prazo ? deInputData(prazo) : undefined
      });
      toast('Multa lançada.');
      aoSalvar();
    } catch (err) {
      if (err instanceof ErroApi) setCampos(err.campos);
      setErro(mensagemDeErro(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="formulario" onSubmit={salvar} noValidate>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="grade grade--form">
        <div className="campo-grupo">
          <label htmlFor="m-ait">AIT</label>
          <input id="m-ait" name="ait" className="campo mono" required autoComplete="off" />
          <ErroCampo erros={campos.ait} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="m-veic">Veículo</label>
          <select id="m-veic" name="veiculoId" className="campo" required defaultValue="">
            <option value="" disabled>
              Escolha…
            </option>
            {veiculos?.map(v => (
              <option key={v.id} value={v.id}>
                {v.placa} — {v.modelo}
              </option>
            ))}
          </select>
          <ErroCampo erros={campos.veiculoId} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="m-grav">Gravidade</label>
          <select id="m-grav" name="gravidade" className="campo" defaultValue="MEDIA">
            {GRAVIDADES_MULTA.map(g => (
              <option key={g} value={g}>
                {ROTULO_GRAVIDADE[g]}
              </option>
            ))}
          </select>
        </div>
        <div className="campo-grupo">
          <label htmlFor="m-valor">Valor (R$)</label>
          <input id="m-valor" name="valor" className="campo mono" inputMode="decimal" required />
          <ErroCampo erros={campos.valor} />
        </div>
        <div className="campo-grupo campo-grupo--largo">
          <label htmlFor="m-local">Local</label>
          <input id="m-local" name="local" className="campo" required />
          <ErroCampo erros={campos.local} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="m-com">Data da infração</label>
          <input id="m-com" name="diaInfracao" type="date" className="campo" max={hoje} required />
          <ErroCampo erros={campos.cometidaEm} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="m-hora">Hora da infração</label>
          <input id="m-hora" name="horaInfracao" type="time" className="campo" required />
          <span className="kpi__nota">Impressa na notificação: é ela que indica quem estava com o veículo.</span>
        </div>
        <div className="campo-grupo">
          <label htmlFor="m-rec">Recebimento da notificação</label>
          <input id="m-rec" type="date" className="campo" value={recebidaEm} onChange={e => mudarRecebimento(e.target.value)} required />
          <ErroCampo erros={campos.recebidaEm} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="m-prazo">Prazo de indicação</label>
          <input
            id="m-prazo"
            type="date"
            className="campo"
            value={prazo}
            onChange={e => {
              setPrazo(e.target.value);
              setPrazoTocado(true);
            }}
            required
          />
          <span className="kpi__nota">
            {prazoTocado
              ? 'Prazo informado a partir da notificação.'
              : 'Sugestão de 30 dias após o recebimento: confira com a data impressa, que varia por órgão autuador.'}
          </span>
          <ErroCampo erros={campos.prazoIndicacao} />
        </div>
      </div>
      <div className="linha formulario__acoes">
        <span className="espaco" />
        <button type="submit" className="botao botao--primario" disabled={enviando}>
          {enviando ? 'Lançando…' : 'Lançar multa'}
        </button>
      </div>
    </form>
  );
}
