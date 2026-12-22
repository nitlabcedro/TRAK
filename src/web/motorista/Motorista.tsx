/**
 * App do motorista, no celular:
 *
 * 1. identificação: nome na lista + senha, na tela de
 *    entrada comum (`Entrada.tsx`, perfil motorista);
 * 2. escolha do veículo entre os disponíveis (ou o que ele tirou e vai devolver);
 * 3. check-list de saída ou retorno.
 *
 * O check-list é validado com `avaliarChecklist`, a mesma regra do servidor:
 * o motorista vê o que falta antes de enviar.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  api,
  ErroApi,
  EVENTO_SESSAO_ENCERRADA,
  type AvariaMarcada,
  type EnvioChecklistResposta,
  type ModeloChecklist,
  type SituacaoMotorista,
  type VeiculoEscolha
} from '../api.js';
import { MapaAvarias } from '../MapaAvarias.js';
import { Entrada } from '../Entrada.js';
import { Aviso, Esqueleto, EtiquetaOS, EtiquetaStatus, Icone, Marca, mensagemDeErro, useCarregar } from '../componentes.js';
import { data, dataHora, km } from '../formato.js';
import { avaliarChecklist } from '../../shared/checklist.js';
import {
  NIVEIS_COMBUSTIVEL,
  REGIOES_AVARIA,
  ROTULO_AVARIA,
  ROTULO_COMBUSTIVEL,
  type MomentoChecklist,
  type NivelCombustivel,
  type RespostaItem
} from '../../shared/dominio.js';

type EstadoApp = 'verificando' | 'entrar' | 'escolher' | 'dentro';

export function AppMotorista() {
  const [estado, setEstado] = useState<EstadoApp>('verificando');

  useEffect(() => {
    api
      .situacaoMotorista()
      .then(() => setEstado('dentro'))
      // 409: identificado, mas ainda sem veículo escolhido. 401/403 (ninguém, ou sessão de gestor): tela de entrada.
      .catch(e => setEstado(e instanceof ErroApi && e.status === 409 ? 'escolher' : 'entrar'));
  }, []);

  useEffect(() => {
    // Sessão vencida no meio do check-list: volta para a entrada.
    const aoEncerrar = () => setEstado('entrar');
    window.addEventListener(EVENTO_SESSAO_ENCERRADA, aoEncerrar);
    return () => window.removeEventListener(EVENTO_SESSAO_ENCERRADA, aoEncerrar);
  }, []);

  if (estado === 'entrar') {
    return (
      <Entrada
        perfilInicial="motorista"
        aoEntrar={perfil => (perfil === 'motorista' ? setEstado('escolher') : window.location.assign('/'))}
      />
    );
  }

  return (
    <div className="movel">
      <header className="movel__topo">
        <span className="movel__marca">
          <Marca clara className="movel__logo" />
        </span>
        {(estado === 'dentro' || estado === 'escolher') && (
          <button
            type="button"
            className="movel__sair"
            onClick={() => api.sair().finally(() => setEstado('entrar'))}
          >
            <Icone nome="sair" /> Sair
          </button>
        )}
      </header>
      {estado === 'verificando' && <Esqueleto forma="cartoes" />}
      {estado === 'escolher' && <EscolhaVeiculo aoEscolher={() => setEstado('dentro')} aoSair={() => setEstado('entrar')} />}
      {estado === 'dentro' && (
        <Inicio
          aoSair={() => setEstado('entrar')}
          aoTrocarVeiculo={() => api.trocarVeiculo().finally(() => setEstado('escolher'))}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------ escolha do veículo */

function EscolhaVeiculo({ aoEscolher, aoSair }: { aoEscolher: () => void; aoSair: () => void }) {
  const { dados, erro, recarregar } = useCarregar(api.veiculosDoMotorista);
  const [escolhendo, setEscolhendo] = useState<number | null>(null);
  const [erroEscolha, setErroEscolha] = useState<string | null>(null);

  useEffect(() => {
    if (erro) aoSair();
  }, [erro, aoSair]);

  async function escolher(v: VeiculoEscolha) {
    setEscolhendo(v.id);
    setErroEscolha(null);
    try {
      await api.escolherVeiculo(v.id);
      aoEscolher();
    } catch (e) {
      setErroEscolha(mensagemDeErro(e));
      recarregar();
    } finally {
      setEscolhendo(null);
    }
  }

  if (!dados) return <Esqueleto forma="cartoes" />;

  const cartao = (v: VeiculoEscolha, devolver: boolean) => (
    <li key={v.id}>
      <button
        type="button"
        className={`veiculo-opcao${devolver ? ' veiculo-opcao--devolver' : ''}`}
        disabled={escolhendo != null}
        onClick={() => escolher(v)}
      >
        <span className="veiculo-opcao__placa placa">{v.placa}</span>
        <span className="veiculo-opcao__modelo">
          {v.modelo} · {v.tipo === 'CARRO' ? 'Carro' : 'Moto'}
        </span>
        <span className="kpi__nota">{km(v.km)}</span>
        {devolver && v.status !== 'DISPONIVEL' && <EtiquetaStatus status={v.status} />}
        <span className="veiculo-opcao__acao">{escolhendo === v.id ? 'Abrindo…' : devolver ? 'Devolver' : 'Usar'}</span>
      </button>
    </li>
  );

  return (
    <div className="movel__corpo">
      <h1 className="movel__titulo">Qual veículo?</h1>
      {erroEscolha && <Aviso tipo="erro">{erroEscolha}</Aviso>}

      {dados.emPosse.length > 0 && (
        <section>
          <h2 className="subtitulo">Com você, para devolver</h2>
          <ul className="lista-veiculos">{dados.emPosse.map(v => cartao(v, true))}</ul>
        </section>
      )}

      <section>
        <h2 className="subtitulo">Disponíveis agora</h2>
        {dados.disponiveis.length === 0 ? (
          <Aviso tipo="info">Nenhum veículo disponível agora. Procure o gestor de transportes.</Aviso>
        ) : (
          <ul className="lista-veiculos">{dados.disponiveis.map(v => cartao(v, false))}</ul>
        )}
      </section>

      <button type="button" className="botao botao--secundario botao--bloco" onClick={recarregar}>
        Atualizar lista
      </button>
    </div>
  );
}

/* ---------------------------------------------------------------- início */

function Inicio({ aoSair, aoTrocarVeiculo }: { aoSair: () => void; aoTrocarVeiculo: () => void }) {
  const { dados: situacao, erro, recarregar } = useCarregar(api.situacaoMotorista);
  const [preenchendo, setPreenchendo] = useState<MomentoChecklist | null>(null);
  const [resultado, setResultado] = useState<EnvioChecklistResposta | null>(null);

  useEffect(() => {
    if (erro) aoSair();
  }, [erro, aoSair]);

  if (!situacao) return <Esqueleto forma="cartoes" />;

  if (resultado) {
    return (
      <Resultado
        resultado={resultado}
        aoVoltar={() => {
          setResultado(null);
          recarregar();
        }}
      />
    );
  }

  if (preenchendo) {
    return (
      <Checklist
        situacao={situacao}
        momento={preenchendo}
        aoCancelar={() => setPreenchendo(null)}
        aoEnviar={r => {
          setPreenchendo(null);
          setResultado(r);
        }}
      />
    );
  }

  const { veiculo, momentoSugerido } = situacao;
  return (
    <div className="movel__corpo">
      <p className="kpi__nota">Olá, {situacao.motorista.nome}.</p>
      <div className="cartao">
        <div className="linha">
          <div>
            <div className="placa movel__placa">{veiculo.placa}</div>
            <div className="kpi__nota">{veiculo.modelo}</div>
          </div>
          <span className="espaco" />
          <EtiquetaStatus status={veiculo.status} />
        </div>
        <p className="kpi__nota" style={{ marginTop: '.75rem' }}>Última leitura: {km(veiculo.km)}</p>
        <button type="button" className="botao botao--secundario botao--pequeno" style={{ marginTop: '.75rem' }} onClick={aoTrocarVeiculo}>
          Trocar veículo
        </button>
      </div>

      {veiculo.status === 'BLOQUEADO' && (
        <Aviso tipo="erro">
          Veículo bloqueado por item crítico reprovado. Não saia com ele: procure o gestor de transportes.
        </Aviso>
      )}

      <button type="button" className="botao botao--primario botao--bloco botao--grande" onClick={() => setPreenchendo(momentoSugerido)}>
        {momentoSugerido === 'SAIDA' ? 'Check-list de saída' : 'Check-list de retorno'}
      </button>
      {momentoSugerido === 'RETORNO' && situacao.saidaEm && (
        <p className="kpi__nota">Você saiu com este veículo em {dataHora(situacao.saidaEm)}.</p>
      )}
      <button
        type="button"
        className="botao botao--secundario botao--bloco"
        onClick={() => setPreenchendo(momentoSugerido === 'SAIDA' ? 'RETORNO' : 'SAIDA')}
      >
        {momentoSugerido === 'SAIDA' ? 'É um retorno' : 'É uma nova saída'}
      </button>

      <h2 className="subtitulo">Ordens de serviço deste veículo</h2>
      {situacao.ordens.length === 0 ? (
        <p className="kpi__nota">Nenhuma OS aberta.</p>
      ) : (
        <ul className="lista-simples">
          {situacao.ordens.map(o => (
            <li key={o.id}>
              <div className="linha">
                <strong className="mono">#{o.numero}</strong>
                <span className="espaco" />
                <EtiquetaOS estado={o.estado} />
              </div>
              <div style={{ fontSize: '.8125rem', marginTop: '.25rem' }}>{o.descricao}</div>
              <div className="kpi__nota">Aberta em {data(o.abertaEm)}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ check-list */

type Etapa = 'hodometro' | 'itens' | 'avarias' | 'resumo';
const ETAPAS: Array<[Etapa, string]> = [
  ['hodometro', 'Painel'],
  ['itens', 'Itens'],
  ['avarias', 'Avarias'],
  ['resumo', 'Resumo']
];

function Checklist({
  situacao,
  momento,
  aoCancelar,
  aoEnviar
}: {
  situacao: SituacaoMotorista;
  momento: MomentoChecklist;
  aoCancelar: () => void;
  aoEnviar: (r: EnvioChecklistResposta) => void;
}) {
  const { dados: modelo, erro: erroModelo } = useCarregar(() => api.modeloChecklist(situacao.veiculo.tipo), [situacao.veiculo.tipo]);
  const [etapa, setEtapa] = useState<Etapa>('hodometro');
  const [kmTexto, setKmTexto] = useState('');
  const [combustivel, setCombustivel] = useState<NivelCombustivel | null>(null);
  const [avarias, setAvarias] = useState<AvariaMarcada[]>([]);
  const [observacoes, setObservacoes] = useState('');
  const [respostas, setRespostas] = useState<Record<number, { resposta: RespostaItem; observacao: string }>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [problemas, setProblemas] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);

  const kmInformado = kmTexto.trim() === '' ? null : Number(kmTexto);

  const avaliacao = useMemo(
    () =>
      modelo
        ? avaliarChecklist({
            veiculoKmAtual: situacao.veiculo.km,
            kmInformado,
            momento,
            tipoVeiculo: situacao.veiculo.tipo,
            nivelCombustivel: combustivel,
            avarias,
            itens: modelo.itens,
            respostas: Object.entries(respostas).map(([itemId, r]) => ({
              itemId: Number(itemId),
              resposta: r.resposta,
              observacao: r.observacao
            }))
          })
        : null,
    [modelo, kmInformado, momento, respostas, combustivel, avarias, situacao.veiculo.km, situacao.veiculo.tipo]
  );

  if (erroModelo) return <Aviso tipo="erro">{erroModelo}</Aviso>;
  if (!modelo || !avaliacao) return <Esqueleto forma="formulario" />;

  const erroKm = avaliacao.erros.find(e => /hodômetro/i.test(e));
  const respondidos = modelo.itens.filter(i => respostas[i.id]).length;

  async function enviar() {
    if (!avaliacao?.valido || kmInformado == null || !modelo || !combustivel) return;
    setEnviando(true);
    setErro(null);
    setProblemas([]);
    try {
      const r = await api.enviarChecklist({
        veiculoId: situacao.veiculo.id,
        modeloId: modelo.id,
        momento,
        km: kmInformado,
        respostas: modelo.itens.map(i => ({
          itemId: i.id,
          resposta: respostas[i.id]!.resposta,
          ...(respostas[i.id]!.observacao.trim() ? { observacao: respostas[i.id]!.observacao.trim() } : {})
        })),
        nivelCombustivel: combustivel,
        avarias: avarias.map(a => ({ regiao: a.regiao, tipo: a.tipo, observacao: a.observacao?.trim() || null })),
        ...(observacoes.trim() ? { observacoes: observacoes.trim() } : {})
      });
      aoEnviar(r);
    } catch (e) {
      setErro(mensagemDeErro(e));
      if (e instanceof ErroApi) setProblemas(e.problemas);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="movel__corpo">
      <div className="linha">
        <button type="button" className="botao botao--secundario botao--pequeno" onClick={aoCancelar}>
          Cancelar
        </button>
        <span className="espaco" />
        <span className="etiqueta et-escura">{momento === 'SAIDA' ? 'Saída' : 'Retorno'}</span>
        <span className="placa">{situacao.veiculo.placa}</span>
      </div>

      <ol className="passos" aria-label="Etapas do check-list">
        {ETAPAS.map(([p, rotulo], i) => (
          <li key={p} className={etapa === p ? 'atual' : ETAPAS.findIndex(([e]) => e === etapa) > i ? 'feito' : ''}>
            {rotulo}
          </li>
        ))}
      </ol>

      {etapa === 'hodometro' && (
        <form
          className="formulario"
          onSubmit={e => {
            e.preventDefault();
            if (!erroKm && combustivel) setEtapa('itens');
          }}
        >
          <div className="campo-grupo">
            <label htmlFor="ck-km">Quilometragem no painel</label>
            <input
              id="ck-km"
              className="campo campo--grande mono"
              inputMode="numeric"
              autoFocus
              value={kmTexto}
              onChange={e => setKmTexto(e.target.value.replace(/\D/g, ''))}
              aria-describedby="ck-km-ajuda"
            />
            <span id="ck-km-ajuda" className="kpi__nota">
              Última leitura registrada: {km(situacao.veiculo.km)}. A leitura é obrigatória e não pode ser menor.
            </span>
          </div>
          {kmTexto !== '' && erroKm && <Aviso tipo="atencao">{erroKm}</Aviso>}
          <fieldset className="campo-grupo campo-grupo--sem-borda">
            <legend>Nível de combustível</legend>
            <div className="combustivel">
              {NIVEIS_COMBUSTIVEL.map(n => (
                <button type="button" key={n} aria-pressed={combustivel === n} onClick={() => setCombustivel(n)}>
                  {ROTULO_COMBUSTIVEL[n]}
                </button>
              ))}
            </div>
            <div className="combustivel__barra" aria-hidden="true">
              <span style={{ width: `${combustivel ? (NIVEIS_COMBUSTIVEL.indexOf(combustivel) / 4) * 100 : 0}%` }} />
            </div>
          </fieldset>
          <button type="submit" className="botao botao--primario botao--bloco" disabled={kmTexto === '' || !!erroKm || !combustivel}>
            Continuar
          </button>
        </form>
      )}

      {etapa === 'itens' && (
        <>
          <p className="kpi__nota">
            {respondidos} de {modelo.itens.length} itens. Não conforme exige descrever o que foi encontrado.
          </p>
          <div className="lista-check">
            {modelo.itens.map(item => (
              <ItemCheck
                key={item.id}
                item={item}
                valor={respostas[item.id]}
                aoMudar={v => setRespostas(r => ({ ...r, [item.id]: v }))}
              />
            ))}
          </div>
          <div className="movel__rodape">
            <button type="button" className="botao botao--secundario" onClick={() => setEtapa('hodometro')}>
              Voltar
            </button>
            <button
              type="button"
              className="botao botao--primario"
              style={{ flex: 1 }}
              disabled={!avaliacao.valido}
              onClick={() => setEtapa('avarias')}
            >
              Continuar
            </button>
          </div>
          {!avaliacao.valido && respondidos === modelo.itens.length && (
            <Aviso tipo="atencao">{avaliacao.erros[0]}</Aviso>
          )}
        </>
      )}

      {etapa === 'avarias' && (
        <>
          <p className="kpi__nota">
            Toque no desenho onde houver avaria na lataria. Se não houver nenhuma, é só continuar.
          </p>
          <MapaAvarias tipo={situacao.veiculo.tipo} avarias={avarias} aoMudar={setAvarias} />
          <div className="movel__rodape">
            <button type="button" className="botao botao--secundario" onClick={() => setEtapa('itens')}>
              Voltar
            </button>
            <button
              type="button"
              className="botao botao--primario"
              style={{ flex: 1 }}
              disabled={!avaliacao.valido}
              onClick={() => setEtapa('resumo')}
            >
              {avarias.length === 0 ? 'Sem avarias, ver resumo' : 'Ver resumo'}
            </button>
          </div>
          {!avaliacao.valido && <Aviso tipo="atencao">{avaliacao.erros[0]}</Aviso>}
        </>
      )}

      {etapa === 'resumo' && (
        <>
          <div className="cartao grade grade--resumo">
            <div>
              <div className="rotulo">Hodômetro</div>
              <div className="kpi__valor" style={{ fontSize: '1.4rem' }}>{km(kmInformado ?? 0)}</div>
              <div className="kpi__nota">{km(avaliacao.kmRodadoDesdeUltimaLeitura)} desde a última leitura</div>
            </div>
            <div>
              <div className="rotulo">Combustível</div>
              <div className="kpi__valor" style={{ fontSize: '1.4rem' }}>{combustivel ? ROTULO_COMBUSTIVEL[combustivel] : '—'}</div>
            </div>
          </div>

          {avaliacao.impedeSaida && (
            <Aviso tipo="erro">
              Sem <strong>{avaliacao.pendenciasPorte.map(p => p.item.nome).join(', ')}</strong> você não pode sair. O check-list
              fica registrado e o gestor é avisado. Resolva e faça um novo check-list de saída.
            </Aviso>
          )}
          {!avaliacao.impedeSaida && avaliacao.pendenciasPorte.length > 0 && (
            <Aviso tipo="atencao">
              Pendência registrada para o gestor: {avaliacao.pendenciasPorte.map(p => p.item.nome).join(', ')}.
            </Aviso>
          )}

          {!avaliacao.geraOrdemServico ? (
            avaliacao.pendenciasPorte.length === 0 && <Aviso tipo="info">Veículo conforme. Nenhuma OS será aberta.</Aviso>
          ) : (
            <>
              {avaliacao.bloqueiaVeiculo && (
                <Aviso tipo="erro">
                  Item crítico reprovado: ao enviar, o veículo fica <strong>bloqueado</strong> e o gestor é avisado. Não saia com ele.
                </Aviso>
              )}
              <Aviso tipo="atencao">Ao enviar, uma OS corretiva é aberta automaticamente para:</Aviso>
              <ul className="lista-simples">
                {avaliacao.naoConformes.map(n => (
                  <li key={n.item.id}>
                    <strong>{n.item.nome}</strong> {n.item.critico && <span className="critico">CRÍTICO</span>}
                    <div className="kpi__nota">{n.observacao}</div>
                  </li>
                ))}
                {avaliacao.avariasParaOS.map(a => (
                  <li key={a.regiao}>
                    <strong>{REGIOES_AVARIA[situacao.veiculo.tipo][a.regiao]}</strong> — {ROTULO_AVARIA[a.tipo]}
                    {a.observacao ? <div className="kpi__nota">{a.observacao}</div> : null}
                  </li>
                ))}
              </ul>
            </>
          )}

          {avarias.length > 0 && <MapaAvarias tipo={situacao.veiculo.tipo} avarias={avarias} />}

          <div className="campo-grupo">
            <label htmlFor="ck-obs">Observações (opcional)</label>
            <textarea
              id="ck-obs"
              className="campo"
              maxLength={1000}
              placeholder="Algo mais que o Setor de Transporte precise saber"
              value={observacoes}
              onChange={e => setObservacoes(e.target.value)}
            />
          </div>

          {erro && (
            <Aviso tipo="erro">
              {erro}
              {problemas.length > 0 && (
                <ul>
                  {problemas.map(p => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
            </Aviso>
          )}

          <div className="movel__rodape">
            <button type="button" className="botao botao--secundario" onClick={() => setEtapa('avarias')}>
              Voltar
            </button>
            <button type="button" className="botao botao--primario" style={{ flex: 1 }} disabled={enviando} onClick={enviar}>
              {enviando ? 'Enviando…' : 'Enviar check-list'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

const OPCOES: Array<[RespostaItem, string, string]> = [
  ['OK', 'OK', 'sel-ok'],
  ['NAO_CONFORME', 'Não conforme', 'sel-nc'],
  ['NAO_APLICA', 'N/A', 'sel-na']
];

function ItemCheck({
  item,
  valor,
  aoMudar
}: {
  item: ModeloChecklist['itens'][number];
  valor?: { resposta: RespostaItem; observacao: string };
  aoMudar: (v: { resposta: RespostaItem; observacao: string }) => void;
}) {
  const id = `obs-${item.id}`;
  return (
    <fieldset className="item-check">
      <legend className="item-check__nome">
        {item.nome} {item.critico && <span className="critico">CRÍTICO</span>}
        {item.tipo === 'PORTE_OBRIGATORIO' && <span className="porte">OBRIGATÓRIO PARA SAIR</span>}
      </legend>
      <div className="item-check__opcoes">
        {OPCOES.map(([resposta, rotulo, classe]) => (
          <button
            type="button"
            key={resposta}
            className={valor?.resposta === resposta ? classe : ''}
            aria-pressed={valor?.resposta === resposta}
            onClick={() => aoMudar({ resposta, observacao: valor?.observacao ?? '' })}
          >
            {rotulo}
          </button>
        ))}
      </div>
      {valor?.resposta === 'NAO_CONFORME' && (
        <div className="item-check__obs">
          <label className="sr" htmlFor={id}>
            O que foi encontrado em {item.nome}
          </label>
          <textarea
            id={id}
            className="campo"
            placeholder="Descreva o que foi encontrado (obrigatório)"
            value={valor.observacao}
            maxLength={500}
            onChange={e => aoMudar({ resposta: 'NAO_CONFORME', observacao: e.target.value })}
          />
        </div>
      )}
    </fieldset>
  );
}

/* ------------------------------------------------------------- resultado */

function Resultado({ resultado, aoVoltar }: { resultado: EnvioChecklistResposta; aoVoltar: () => void }) {
  return (
    <div className="movel__corpo">
      <h1 className="movel__titulo">Check-list enviado</h1>
      {resultado.saidaImpedida && (
        <Aviso tipo="erro">
          Saída não liberada: falta <strong>{resultado.pendenciasPorte.join(', ')}</strong>. O gestor foi avisado. Resolva e faça
          um novo check-list de saída.
        </Aviso>
      )}
      {resultado.veiculoBloqueado ? (
        <Aviso tipo="erro">
          Veículo <strong>bloqueado</strong> por item crítico: {resultado.itensCriticos.join(', ')}. O gestor foi avisado. Não
          saia com ele.
        </Aviso>
      ) : (
        !resultado.saidaImpedida && <Aviso tipo="info">Registro feito. Boa viagem!</Aviso>
      )}
      {resultado.ordemGerada && (
        <Aviso tipo="atencao">OS corretiva #{resultado.ordemGerada.numero} aberta para as não conformidades.</Aviso>
      )}
      <p className="kpi__nota">{km(resultado.kmRodado)} rodados desde a última leitura.</p>
      <button type="button" className="botao botao--primario botao--bloco" onClick={aoVoltar}>
        Voltar ao início
      </button>
    </div>
  );
}
