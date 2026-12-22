/** Frota: veículos, status com histórico e plano de preventiva por km ou tempo. */

import { useState, type FormEvent } from 'react';
import { api, ErroApi, type VeiculoLista } from '../api.js';
import {
  Aviso,
  Esqueleto,
  ErroCampo,
  EtiquetaStatus,
  Icone,
  Modal,
  Vazio,
  mensagemDeErro,
  useCarregar,
  useToast
} from '../componentes.js';
import { data, dataHora, km, plural } from '../formato.js';
import type { StatusVeiculo } from '../../shared/dominio.js';

const FILTROS: Array<[StatusVeiculo | 'TODOS', string]> = [
  ['TODOS', 'Todos'],
  ['DISPONIVEL', 'Disponíveis'],
  ['MANUTENCAO', 'Em manutenção'],
  ['BLOQUEADO', 'Bloqueados']
];

export function Frota() {
  const { dados: veiculos, erro, recarregar } = useCarregar(api.veiculos);
  const [filtro, setFiltro] = useState<StatusVeiculo | 'TODOS'>('TODOS');
  const [detalhe, setDetalhe] = useState<VeiculoLista | null>(null);
  const [cadastrando, setCadastrando] = useState(false);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!veiculos) return <Esqueleto forma="tabela" />;

  const lista = filtro === 'TODOS' ? veiculos : veiculos.filter(v => v.status === filtro);

  return (
    <>
      <div className="linha barra-acoes">
        <div className="filtros" role="group" aria-label="Filtrar por status">
          {FILTROS.map(([valor, rotulo]) => (
            <button
              type="button"
              key={valor}
              className={`filtro${filtro === valor ? ' ativo' : ''}`}
              aria-pressed={filtro === valor}
              onClick={() => setFiltro(valor)}
            >
              {rotulo}{' '}
              <span className="filtro__total">
                {valor === 'TODOS' ? veiculos.length : veiculos.filter(v => v.status === valor).length}
              </span>
            </button>
          ))}
        </div>
        <span className="espaco" />
        <button type="button" className="botao botao--primario" onClick={() => setCadastrando(true)}>
          <Icone nome="mais" /> Novo veículo
        </button>
      </div>

      {lista.length === 0 ? (
        <Vazio>Nenhum veículo neste filtro.</Vazio>
      ) : (
        <div className="tabela-caixa">
          <table>
            <thead>
              <tr>
                <th>Placa</th>
                <th>Veículo</th>
                <th>Status</th>
                <th>Hodômetro</th>
                <th>Próxima preventiva</th>
              </tr>
            </thead>
            <tbody>
              {lista.map(v => (
                <tr key={v.id} className="clicavel" onClick={() => setDetalhe(v)}>
                  <td>
                    <button type="button" className="link-tabela placa" onClick={() => setDetalhe(v)}>
                      {v.placa}
                    </button>
                  </td>
                  <td>
                    {v.modelo} <span className="kpi__nota">· {v.tipo === 'CARRO' ? 'Carro' : 'Moto'} {v.ano}</span>
                  </td>
                  <td>
                    <EtiquetaStatus status={v.status} />
                  </td>
                  <td className="mono">{km(v.km)}</td>
                  <td>
                    <Preventiva veiculo={v} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal titulo={detalhe ? `${detalhe.placa} · ${detalhe.modelo}` : ''} aberto={!!detalhe} aoFechar={() => setDetalhe(null)}>
        {detalhe && <DetalheVeiculo veiculo={detalhe} />}
      </Modal>

      <Modal titulo="Novo veículo" aberto={cadastrando} aoFechar={() => setCadastrando(false)}>
        <CadastroVeiculo
          aoSalvar={() => {
            setCadastrando(false);
            recarregar();
          }}
        />
      </Modal>
    </>
  );
}

function Preventiva({ veiculo }: { veiculo: VeiculoLista }) {
  const s = veiculo.preventiva;
  const porKm = s.kmRestantes <= 0 ? 'vencida' : `em ${km(s.kmRestantes)}`;
  const porTempo =
    s.diasRestantes == null ? null : s.diasRestantes <= 0 ? 'vencida' : `em ${plural(s.diasRestantes, 'dia', 'dias')}`;
  const classe = s.vencida ? 'et-vermelha' : s.perto ? 'et-amarela' : null;
  return (
    <span className="linha" style={{ gap: '.4rem' }}>
      {classe && <span className={`etiqueta ${classe}`}>{s.vencida ? 'Vencida' : 'Perto'}</span>}
      <span className="kpi__nota">
        Km: {porKm}
        {porTempo && ` · Tempo: ${porTempo}`}
      </span>
    </span>
  );
}

function DetalheVeiculo({ veiculo }: { veiculo: VeiculoLista }) {
  const { dados: historico, erro } = useCarregar(() => api.historicoStatus(veiculo.id), [veiculo.id]);
  return (
    <>
      <div className="grade grade--resumo" style={{ marginBottom: '1.25rem' }}>
        <div>
          <div className="rotulo">Status</div>
          <EtiquetaStatus status={veiculo.status} />
        </div>
        <div>
          <div className="rotulo">Hodômetro</div>
          <strong className="mono">{km(veiculo.km)}</strong>
        </div>
        <div>
          <div className="rotulo">Plano por km</div>
          <span className="mono">a cada {km(veiculo.intervaloKm)}</span>
        </div>
        <div>
          <div className="rotulo">Plano por tempo</div>
          <span>{veiculo.intervaloMeses ? `a cada ${plural(veiculo.intervaloMeses, 'mês', 'meses')}` : 'não definido'}</span>
        </div>
      </div>
      <p className="kpi__nota">
        Última preventiva: {km(veiculo.ultimaPreventivaKm)} em {data(veiculo.ultimaPreventivaEm)}. O hodômetro só muda pelo
        check-list ou na devolução de uma OS.
      </p>

      <h3 className="subtitulo">Histórico de status</h3>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!historico && !erro && <Esqueleto linhas={4} />}
      {historico && historico.length === 0 && <p className="kpi__nota">Sem mudanças de status registradas.</p>}
      {historico && historico.length > 0 && (
        <ul className="trilha">
          {historico.map(h => (
            <li key={h.id}>
              <time>{dataHora(h.em)}</time>
              <EtiquetaStatus status={h.de} /> → <EtiquetaStatus status={h.para} />
              <div>{h.motivo}</div>
              {h.autor && <div className="kpi__nota">por {h.autor.nome}</div>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function CadastroVeiculo({ aoSalvar }: { aoSalvar: () => void }) {
  const toast = useToast();
  const [campos, setCampos] = useState<Record<string, string[]>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const n = (k: string) => (f.get(k) ? Number(f.get(k)) : undefined);
    const kmAtual = n('km') ?? 0;
    setEnviando(true);
    setErro(null);
    setCampos({});
    try {
      await api.cadastrarVeiculo({
        placa: String(f.get('placa') ?? ''),
        tipo: f.get('tipo'),
        modelo: String(f.get('modelo') ?? ''),
        ano: n('ano'),
        km: kmAtual,
        ultimaPreventivaKm: n('ultimaPreventivaKm') ?? kmAtual,
        intervaloKm: n('intervaloKm'),
        ultimaPreventivaEm: f.get('ultimaPreventivaEm') || null,
        intervaloMeses: n('intervaloMeses') ?? null
      });
      toast('Veículo cadastrado.');
      aoSalvar();
    } catch (err) {
      if (err instanceof ErroApi) setCampos(err.campos);
      setErro(mensagemDeErro(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={salvar} className="formulario" noValidate>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="grade grade--form">
        <div className="campo-grupo">
          <label htmlFor="v-placa">Placa</label>
          <input id="v-placa" name="placa" className="campo" placeholder="ABC-1D23" required autoComplete="off" />
          <ErroCampo erros={campos.placa} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="v-tipo">Tipo</label>
          <select id="v-tipo" name="tipo" className="campo" defaultValue="CARRO">
            <option value="CARRO">Carro</option>
            <option value="MOTO">Moto</option>
          </select>
        </div>
        <div className="campo-grupo">
          <label htmlFor="v-modelo">Modelo</label>
          <input id="v-modelo" name="modelo" className="campo" required />
          <ErroCampo erros={campos.modelo} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="v-ano">Ano</label>
          <input id="v-ano" name="ano" type="number" inputMode="numeric" className="campo" required />
          <ErroCampo erros={campos.ano} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="v-km">Hodômetro atual (km)</label>
          <input id="v-km" name="km" type="number" inputMode="numeric" min={0} className="campo" required />
          <ErroCampo erros={campos.km} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="v-ukm">Km da última preventiva</label>
          <input id="v-ukm" name="ultimaPreventivaKm" type="number" inputMode="numeric" min={0} className="campo" />
        </div>
        <div className="campo-grupo">
          <label htmlFor="v-int">Preventiva a cada (km)</label>
          <input id="v-int" name="intervaloKm" type="number" inputMode="numeric" defaultValue={10000} className="campo" />
          <ErroCampo erros={campos.intervaloKm} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="v-meses">E a cada (meses)</label>
          <input id="v-meses" name="intervaloMeses" type="number" inputMode="numeric" min={1} max={36} className="campo" placeholder="Só por km" />
          <ErroCampo erros={campos.intervaloMeses} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="v-uem">Data da última preventiva</label>
          <input id="v-uem" name="ultimaPreventivaEm" type="date" className="campo" />
        </div>
      </div>
      <p className="kpi__nota">
        Esta é a primeira leitura do hodômetro. Depois dela, a quilometragem só entra pelo check-list ou pela devolução de OS.
      </p>
      <div className="linha formulario__acoes">
        <span className="espaco" />
        <button type="submit" className="botao botao--primario" disabled={enviando}>
          {enviando ? 'Salvando…' : 'Cadastrar veículo'}
        </button>
      </div>
    </form>
  );
}
