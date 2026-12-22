/**
 * Check-lists: conferência do Setor de Transporte.
 *
 * Cada check-list enviado pelo motorista aparece aqui com o que o formulário
 * em papel tinha (itens C/NC, combustível, avarias no desenho, observações) e
 * recebe o visto do setor, que é o campo do rodapé do FOR.TRA.0001/0004.
 */

import { useState, type ReactElement } from 'react';
import { api, type ChecklistDetalhe } from '../api.js';
import { Aviso, Esqueleto, EtiquetaOS, Modal, Vazio, mensagemDeErro, useCarregar, useToast } from '../componentes.js';
import { dataHora, km } from '../formato.js';
import { MapaAvarias } from '../MapaAvarias.js';
import { avaliarVisto } from '../../shared/checklist.js';
import { ROTULO_COMBUSTIVEL } from '../../shared/dominio.js';

type Filtro = 'SEM_VISTO' | 'IMPEDIDAS' | 'TODOS';
const FILTROS: Array<[Filtro, string]> = [
  ['SEM_VISTO', 'Sem visto'],
  ['IMPEDIDAS', 'Saída impedida'],
  ['TODOS', 'Todos']
];

const passa = (c: ChecklistDetalhe, filtro: Filtro) =>
  filtro === 'TODOS' ? true : filtro === 'SEM_VISTO' ? !c.vistoEm : c.saidaImpedida;

export function Checklists({ aoMudar }: { aoMudar?: () => void }) {
  const { dados, erro, recarregar } = useCarregar(() => api.checklists());
  const [filtro, setFiltro] = useState<Filtro>('SEM_VISTO');
  const [abertoId, setAbertoId] = useState<number | null>(null);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!dados) return <Esqueleto forma="tabela" />;

  const lista = dados.filter(c => passa(c, filtro));
  const aberto = dados.find(c => c.id === abertoId) ?? null;

  return (
    <>
      <div className="linha barra-acoes">
        <div className="filtros" role="group" aria-label="Filtrar check-lists">
          {FILTROS.map(([valor, rotulo]) => (
            <button
              type="button"
              key={valor}
              className={`filtro${filtro === valor ? ' ativo' : ''}`}
              aria-pressed={filtro === valor}
              onClick={() => setFiltro(valor)}
            >
              {rotulo} <span className="filtro__total">{dados.filter(c => passa(c, valor)).length}</span>
            </button>
          ))}
        </div>
      </div>

      {lista.length === 0 ? (
        <Vazio>{filtro === 'SEM_VISTO' ? 'Todos os check-lists já têm o visto do setor.' : 'Nenhum check-list neste filtro.'}</Vazio>
      ) : (
        <div className="tabela-caixa">
          <table>
            <thead>
              <tr>
                <th>Quando</th>
                <th>Placa</th>
                <th>Motorista</th>
                <th>Momento</th>
                <th>Hodômetro</th>
                <th>Resultado</th>
                <th>Visto</th>
              </tr>
            </thead>
            <tbody>
              {lista.map(c => (
                <tr key={c.id} className="clicavel" onClick={() => setAbertoId(c.id)}>
                  <td>
                    <button type="button" className="link-tabela" onClick={() => setAbertoId(c.id)}>
                      {dataHora(c.criadoEm)}
                    </button>
                  </td>
                  <td className="placa">{c.veiculo.placa}</td>
                  <td>{c.motorista.usuario.nome}</td>
                  <td>{c.momento === 'SAIDA' ? 'Saída' : 'Chegada'}</td>
                  <td className="mono">{km(c.km)}</td>
                  <td>
                    <Resultado checklist={c} />
                  </td>
                  <td>
                    {c.vistoEm ? (
                      <span className="etiqueta et-verde">Conferido</span>
                    ) : (
                      <span className="etiqueta et-amarela">Pendente</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        titulo={aberto ? `Check-list de ${aberto.momento === 'SAIDA' ? 'saída' : 'chegada'} · ${aberto.veiculo.placa}` : ''}
        aberto={!!aberto}
        aoFechar={() => setAbertoId(null)}
        largo
      >
        {aberto && (
          <Detalhe
            checklist={aberto}
            aoVistar={() => {
              recarregar();
              aoMudar?.();
            }}
          />
        )}
      </Modal>
    </>
  );
}

function Resultado({ checklist: c }: { checklist: ChecklistDetalhe }) {
  const nc = c.respostas.filter(r => r.resposta === 'NAO_CONFORME');
  const criticos = nc.filter(r => r.item.critico && r.item.tipo === 'VEICULO');
  const marcas: ReactElement[] = [];
  if (c.saidaImpedida) marcas.push(<span key="s" className="etiqueta et-vermelha">Saída impedida</span>);
  if (criticos.length > 0) marcas.push(<span key="b" className="etiqueta et-vermelha">Bloqueou o veículo</span>);
  if (c.ordemGerada) marcas.push(<span key="o" className="etiqueta et-laranja">OS #{c.ordemGerada.numero}</span>);
  if (c.avarias.length > 0) {
    marcas.push(
      <span key="a" className="etiqueta et-cinza">
        {c.avarias.length} {c.avarias.length === 1 ? 'avaria' : 'avarias'}
      </span>
    );
  }
  if (marcas.length === 0) return <span className="etiqueta et-verde">Conforme</span>;
  return <span className="linha" style={{ gap: '.3rem', flexWrap: 'wrap' }}>{marcas}</span>;
}

function Detalhe({ checklist: c, aoVistar }: { checklist: ChecklistDetalhe; aoVistar: () => void }) {
  const toast = useToast();
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const veredito = avaliarVisto({ vistoEm: c.vistoEm ? new Date(c.vistoEm) : null });

  async function vistar() {
    setEnviando(true);
    setErro(null);
    try {
      await api.darVisto(c.id);
      toast('Visto registrado.');
      aoVistar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="detalhe-checklist">
      <p className="kpi__nota">
        {c.modelo.codigo ? `${c.modelo.codigo} · revisão ${c.modelo.revisao} · ` : ''}
        {c.modelo.nome}
      </p>

      <div className="grade grade--resumo">
        <div>
          <div className="rotulo">Veículo</div>
          <strong className="placa">{c.veiculo.placa}</strong> <span className="kpi__nota">{c.veiculo.modelo}</span>
        </div>
        <div>
          <div className="rotulo">Motorista</div>
          {c.motorista.usuario.nome}
        </div>
        <div>
          <div className="rotulo">Data e horário</div>
          {dataHora(c.criadoEm)}
        </div>
        <div>
          <div className="rotulo">Hodômetro</div>
          <span className="mono">{km(c.km)}</span>
        </div>
        <div>
          <div className="rotulo">Combustível</div>
          {c.nivelCombustivel ? ROTULO_COMBUSTIVEL[c.nivelCombustivel] : '—'}
        </div>
      </div>

      {c.saidaImpedida && (
        <Aviso tipo="erro">O motorista não saiu: faltou documento ou equipamento obrigatório (itens em NC abaixo).</Aviso>
      )}
      {c.ordemGerada && (
        <p className="kpi__nota">
          Abriu a OS corretiva #{c.ordemGerada.numero} <EtiquetaOS estado={c.ordemGerada.estado} />
        </p>
      )}

      <div className="detalhe-checklist__colunas">
        <section>
          <h3 className="subtitulo">Itens</h3>
          <ul className="lista-simples lista-itens-checklist">
            {c.respostas.map(r => (
              <li key={r.id}>
                <span className={`marca-resposta marca-resposta--${r.resposta.toLowerCase()}`}>
                  {r.resposta === 'OK' ? 'C' : r.resposta === 'NAO_CONFORME' ? 'NC' : 'N/A'}
                </span>{' '}
                {r.item.nome}
                {r.item.critico && <span className="critico">CRÍTICO</span>}
                {r.item.tipo === 'PORTE_OBRIGATORIO' && <span className="porte">OBRIGATÓRIO PARA SAIR</span>}
                {r.observacao && <div className="kpi__nota">{r.observacao}</div>}
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3 className="subtitulo">Avarias</h3>
          {c.avarias.length === 0 && <p className="kpi__nota">Nenhuma avaria marcada.</p>}
          <MapaAvarias tipo={c.veiculo.tipo} avarias={c.avarias} />
        </section>
      </div>

      <div>
        <h3 className="subtitulo">Observações</h3>
        <p>{c.observacoes || <span className="kpi__nota">Sem observações.</span>}</p>
      </div>

      <div className="detalhe-checklist__visto">
        <div>
          <div className="rotulo">Visto do Setor de Transporte</div>
          {c.vistoEm ? (
            <span>
              {c.vistoPor?.nome ?? 'Setor de Transporte'} · {dataHora(c.vistoEm)}
            </span>
          ) : (
            <span className="kpi__nota">Ainda não conferido.</span>
          )}
        </div>
        <span className="espaco" />
        {veredito.ok && (
          <button type="button" className="botao botao--primario" disabled={enviando} onClick={vistar}>
            {enviando ? 'Registrando…' : 'Dar visto'}
          </button>
        )}
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </div>
  );
}
