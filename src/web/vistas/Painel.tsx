/** Painel de gestão à vista: a faixa "exige ação hoje" e os indicadores. */

import { useState, type ReactNode } from 'react';
import { api, type PainelResposta } from '../api.js';
import { Aviso, Esqueleto, Icone, useCarregar, type NomeIcone } from '../componentes.js';
import { MESES, brl, dataHora, diasRestantesTexto, km, num, plural } from '../formato.js';
import { ROTULO_GRAVIDADE, GRAVIDADES_MULTA } from '../../shared/dominio.js';
import type { Rota } from '../App.js';

export function Painel({ irPara }: { irPara: (rota: Rota) => void }) {
  const { dados: painel, erro } = useCarregar(api.painel);
  const { dados: motoristas } = useCarregar(api.motoristas);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!painel) return <Esqueleto forma="painel" texto="Carregando indicadores…" />;

  const nomeMotorista = (id: number) =>
    motoristas?.find(m => m.id === id)?.usuario.nome ?? `Motorista ${id}`;

  return (
    <>
      <AcoesDeHoje painel={painel} irPara={irPara} />

      <Secao titulo="Indicadores">
        <Kpis painel={painel} />
      </Secao>

      <Secao titulo="Custos">
        <div className="grade grade--painel">
          <CustoMensalGrafico custo={painel.custoMensal} exercicio={painel.exercicio} />
          <PreventivaCorretiva painel={painel} />
        </div>
      </Secao>

      <Secao titulo="Multas">
        <div className="grade grade--painel">
          <MultasResumo painel={painel} />
          <RankingMotoristas painel={painel} nomeMotorista={nomeMotorista} />
        </div>
      </Secao>
    </>
  );
}

/** Bloco do painel: um assunto, um título, e o que é dele logo abaixo. */
function Secao({ titulo, total, children }: { titulo: string; total?: number; children: ReactNode }) {
  return (
    <section className="secao" aria-label={titulo}>
      <h2 className="secao__titulo">
        {titulo}
        {total != null && <span className="etiqueta et-laranja">{total}</span>}
      </h2>
      {children}
    </section>
  );
}

/* --------------------------------------------------------- exige ação hoje */

type Acao = PainelResposta['acoesDeHoje'][number];
type AcaoPreventiva = Extract<Acao, { tipo: 'PREVENTIVA' }>;

function detalhePreventiva({ situacao: s }: AcaoPreventiva): string {
  if (s.motivo === 'TEMPO' && s.diasRestantes != null)
    return s.vencida ? 'Vencida pelo tempo' : `Em ${plural(s.diasRestantes, 'dia', 'dias')}`;
  return s.vencida ? 'Vencida pela quilometragem' : `Em ${km(s.kmRestantes)}`;
}

/** Uma coluna por tipo de pendência: o motivo aparece uma vez no topo, e cada linha só traz o que é dela. */
function AcoesDeHoje({ painel, irPara }: { painel: PainelResposta; irPara: (rota: Rota) => void }) {
  const acoes = painel.acoesDeHoje;
  if (acoes.length === 0) {
    return (
      <Aviso tipo="info">Nada exige ação hoje: nenhum veículo bloqueado, prazo de multa ou preventiva chegando.</Aviso>
    );
  }

  const doTipo = <T extends Acao['tipo']>(tipo: T) => acoes.filter((a): a is Extract<Acao, { tipo: T }> => a.tipo === tipo);

  const grupos: Array<{
    titulo: string;
    nota: string;
    icone: NomeIcone;
    tom: string;
    rota: Rota;
    linhas: Array<{ chave: number; nome: string; detalhe: string }>;
  }> = [
    {
      titulo: 'Veículo bloqueado',
      nota: 'Item crítico reprovado no check-list',
      icone: 'cadeado',
      tom: ' pendencia--critica',
      rota: 'frota',
      linhas: doTipo('VEICULO_BLOQUEADO').map(a => ({ chave: a.veiculo.id, nome: a.veiculo.placa, detalhe: a.veiculo.modelo }))
    },
    {
      titulo: 'Saída impedida',
      nota: 'Faltou item obrigatório do motorista',
      icone: 'alerta',
      tom: ' pendencia--critica',
      rota: 'checklists',
      linhas: doTipo('SAIDA_IMPEDIDA').map(a => ({
        chave: a.saida.checklistId,
        nome: a.saida.placa,
        detalhe: `${a.saida.motorista} · sem ${a.saida.itens.join(', ').toLowerCase()} · ${dataHora(a.saida.em)}`
      }))
    },
    {
      titulo: 'Indicar condutor',
      nota: 'Perdido o prazo, a pontuação fica com a empresa',
      icone: 'usuario',
      tom: ' pendencia--atencao',
      rota: 'multas',
      linhas: doTipo('PRAZO_MULTA').map(a => ({
        chave: a.multa.id,
        nome: `AIT ${a.multa.ait}`,
        detalhe: diasRestantesTexto(a.diasRestantes)
      }))
    },
    {
      titulo: 'Preventiva chegando',
      nota: 'Por quilometragem ou por tempo, o que vencer primeiro',
      icone: 'fornecedores',
      tom: '',
      rota: 'frota',
      linhas: doTipo('PREVENTIVA').map(a => ({ chave: a.veiculo.id, nome: a.veiculo.placa, detalhe: detalhePreventiva(a) }))
    }
  ];

  return (
    <Secao titulo="Exige ação hoje" total={acoes.length}>
      <div className="pendencias">
        {grupos
          .filter(g => g.linhas.length > 0)
          .map(g => (
            <div className={`pendencia${g.tom}`} key={g.titulo}>
              <div className="pendencia__topo">
                <span className="pendencia__icone" aria-hidden="true">
                  <Icone nome={g.icone} />
                </span>
                <h3>{g.titulo}</h3>
                <p>{g.nota}</p>
              </div>
              <ul>
                {g.linhas.map(l => (
                  <li key={l.chave}>
                    <button type="button" onClick={() => irPara(g.rota)}>
                      <strong>{l.nome}</strong>
                      <span>{l.detalhe}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </div>
    </Secao>
  );
}

/* ------------------------------------------------------------------- KPIs */

function Kpis({ painel }: { painel: PainelResposta }) {
  const { frota, multas } = painel;
  const indicadores = [
    {
      rotulo: 'Custo total da frota',
      valor: brl(frota.custoTotal),
      nota: `${plural(frota.quantidadeEncerradas, 'OS encerrada', 'OS encerradas')} com nota fiscal`
    },
    { rotulo: 'Ticket médio por OS', valor: brl(frota.ticketMedio), nota: 'Custo realizado ÷ OS encerradas' },
    { rotulo: 'Custo por km', valor: `${brl(frota.custoPorKm)}/km`, nota: `${km(frota.kmRodados)} rodados no ano` },
    {
      rotulo: 'Veículos disponíveis',
      valor: `${frota.percentualDisponivel.toFixed(0)}%`,
      nota: plural(frota.veiculosDisponiveis, 'disponível agora', 'disponíveis agora')
    },
    {
      rotulo: 'OS para aprovar',
      valor: String(frota.osAguardandoAprovacao),
      nota: frota.osAguardandoAprovacao ? `${brl(frota.valorAguardandoAprovacao)} em orçamentos` : 'Nenhuma pendência'
    },
    {
      rotulo: 'Multas sem condutor',
      valor: String(multas.naoIndicadas),
      nota: `${multas.pendentes} pendentes · ${multas.prazoPerdido} com prazo perdido`
    }
  ];

  return (
    <div className="kpis">
      {indicadores.map(c => (
        <div className="kpis__item" key={c.rotulo}>
          <div className="rotulo">{c.rotulo}</div>
          <div className="kpi__valor">{c.valor}</div>
          <div className="kpi__nota">{c.nota}</div>
        </div>
      ))}
    </div>
  );
}

/* --------------------------------------------- evolução mensal do custo */

const SERIES = [
  { chave: 'preventiva', nome: 'Preventiva', cor: 'var(--cor-serie-preventiva)' },
  { chave: 'corretiva', nome: 'Corretiva', cor: 'var(--cor-serie-corretiva)' }
] as const;

function escalaBonita(maximo: number): number[] {
  if (maximo <= 0) return [0];
  const bruto = maximo / 4;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map(m => m * potencia).find(p => p >= bruto) ?? bruto;
  const marcas: number[] = [];
  for (let v = 0; v <= maximo + passo * 0.001; v += passo) marcas.push(v);
  if (marcas[marcas.length - 1]! < maximo) marcas.push(marcas[marcas.length - 1]! + passo);
  return marcas;
}

function CustoMensalGrafico({
  custo,
  exercicio
}: {
  custo: PainelResposta['custoMensal'];
  exercicio: number;
}) {
  const [emFoco, setEmFoco] = useState<number | null>(null);
  const [verTabela, setVerTabela] = useState(false);

  const L = 560;
  const A = 220;
  const margem = { topo: 12, dir: 8, baixo: 22, esq: 52 };
  const largura = L - margem.esq - margem.dir;
  const altura = A - margem.topo - margem.baixo;
  const totais = custo.map(m => m.preventiva + m.corretiva);
  const marcas = escalaBonita(Math.max(...totais, 0));
  const topo = marcas[marcas.length - 1] || 1;
  const y = (v: number) => margem.topo + altura - (v / topo) * altura;
  const faixa = largura / 12;
  const barra = Math.min(26, faixa * 0.56);
  const GAP = 2;

  const mesFoco = emFoco != null ? custo[emFoco] : null;

  return (
    <div className="cartao">
      <div className="linha" style={{ alignItems: 'flex-start' }}>
        <div>
          <h3 className="cartao__titulo">Evolução mensal</h3>
          <p className="kpi__nota" style={{ margin: '.25rem 0 0' }}>
            Custo realizado de OS encerradas, {exercicio}
          </p>
        </div>
        <span className="espaco" />
        <button type="button" className="botao botao--secundario botao--pequeno" onClick={() => setVerTabela(v => !v)}>
          {verTabela ? 'Ver gráfico' : 'Ver tabela'}
        </button>
      </div>

      <div className="legenda" style={{ margin: '1rem 0' }}>
        {SERIES.map(s => (
          <span key={s.chave}>
            <i style={{ background: s.cor }} />
            {s.nome}
          </span>
        ))}
      </div>

      {verTabela ? (
        <div className="tabela-caixa" style={{ marginTop: '.75rem' }}>
          <table>
            <thead>
              <tr>
                <th>Mês</th>
                <th>Preventiva</th>
                <th>Corretiva</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {custo.map((m, i) => (
                <tr key={m.mes}>
                  <td>{MESES[i]}</td>
                  <td className="mono">{brl(m.preventiva)}</td>
                  <td className="mono">{brl(m.corretiva)}</td>
                  <td className="mono">{brl(m.preventiva + m.corretiva)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="graf-caixa">
          <svg
            className="graf"
            viewBox={`0 0 ${L} ${A}`}
            role="img"
            aria-label={`Custo mensal de manutenção em ${exercicio}, preventiva e corretiva. Use "Ver tabela" para os valores.`}
            onMouseLeave={() => setEmFoco(null)}
          >
            {marcas.map(v => (
              <g key={v}>
                <line x1={margem.esq} x2={L - margem.dir} y1={y(v)} y2={y(v)} className="graf__grade" />
                <text x={margem.esq - 8} y={y(v) + 3} textAnchor="end">
                  {v >= 1000 ? `${num(v / 1000)} mil` : num(v)}
                </text>
              </g>
            ))}

            {custo.map((m, i) => {
              const x = margem.esq + faixa * i + (faixa - barra) / 2;
              const hPrev = (m.preventiva / topo) * altura;
              const hCorr = (m.corretiva / topo) * altura;
              const base = margem.topo + altura;
              const temCorr = hCorr > 0;
              const temPrev = hPrev > 0;
              // 2px de fundo entre os segmentos; ponta arredondada só no topo da pilha.
              const yPrev = base - hPrev;
              const yCorr = yPrev - (temPrev && temCorr ? GAP : 0) - hCorr;
              const atenuado = emFoco != null && emFoco !== i;
              return (
                <g key={m.mes} opacity={atenuado ? 0.45 : 1}>
                  {temPrev && (
                    <path
                      d={segmento(x, yPrev, barra, hPrev, !temCorr)}
                      fill="var(--cor-serie-preventiva)"
                    />
                  )}
                  {temCorr && <path d={segmento(x, yCorr, barra, hCorr, true)} fill="var(--cor-serie-corretiva)" />}
                  <text x={x + barra / 2} y={A - 6} textAnchor="middle">
                    {MESES[i]}
                  </text>
                  {/* Alvo de hover maior que a barra: a faixa inteira do mês. */}
                  <rect
                    x={margem.esq + faixa * i}
                    y={margem.topo}
                    width={faixa}
                    height={altura}
                    fill="transparent"
                    onMouseEnter={() => setEmFoco(i)}
                    onFocus={() => setEmFoco(i)}
                    onBlur={() => setEmFoco(null)}
                    tabIndex={0}
                    aria-label={`${MESES[i]}: preventiva ${brl(m.preventiva)}, corretiva ${brl(m.corretiva)}`}
                  />
                </g>
              );
            })}
            <line
              x1={margem.esq}
              x2={L - margem.dir}
              y1={margem.topo + altura}
              y2={margem.topo + altura}
              className="graf__eixo"
            />
          </svg>

          {mesFoco && emFoco != null && (
            <div
              className="graf__dica"
              style={{ left: `${((margem.esq + faixa * (emFoco + 0.5)) / L) * 100}%` }}
              role="status"
            >
              <strong>
                {MESES[emFoco]} {exercicio}
              </strong>
              {SERIES.map(s => (
                <span key={s.chave}>
                  <i style={{ background: s.cor }} />
                  {s.nome} <b className="mono">{brl(mesFoco[s.chave])}</b>
                </span>
              ))}
              <span>
                Total <b className="mono">{brl(mesFoco.preventiva + mesFoco.corretiva)}</b>
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Retângulo com ponta superior arredondada (4px) quando é o topo da pilha. */
function segmento(x: number, y: number, w: number, h: number, pontaArredondada: boolean): string {
  const r = pontaArredondada ? Math.min(4, h, w / 2) : 0;
  return [
    `M${x},${y + h}`,
    `V${y + r}`,
    r ? `Q${x},${y} ${x + r},${y}` : '',
    `H${x + w - r}`,
    r ? `Q${x + w},${y} ${x + w},${y + r}` : '',
    `V${y + h}`,
    'Z'
  ].join(' ');
}

/* ------------------------------------------- preventiva × corretiva */

function PreventivaCorretiva({ painel }: { painel: PainelResposta }) {
  const { frota } = painel;
  const linhas = [
    { nome: 'Preventiva', valor: frota.custoPreventiva, pct: frota.percentualPreventiva, qtd: frota.quantidadePreventivas, cor: 'var(--cor-serie-preventiva)' },
    { nome: 'Corretiva', valor: frota.custoCorretiva, pct: frota.percentualCorretiva, qtd: frota.quantidadeCorretivas, cor: 'var(--cor-serie-corretiva)' }
  ];
  return (
    <div className="cartao cartao--coluna">
      <h3 className="cartao__titulo">Preventiva × corretiva</h3>
      <p className="kpi__nota" style={{ margin: '.25rem 0 0' }}>
        Corretiva é o custo que a preventiva poderia ter evitado.
      </p>
      <div className="proporcao" aria-hidden="true">
        {linhas.map(l => l.pct > 0 && <span key={l.nome} style={{ flexGrow: l.pct, background: l.cor }} />)}
      </div>
      <dl className="proporcao__lista">
        {linhas.map(l => (
          <div key={l.nome}>
            <dt>
              <i style={{ background: l.cor }} />
              {l.nome}
              <span className="kpi__nota">{plural(l.qtd, 'OS', 'OS')}</span>
            </dt>
            <dd>
              <span className="kpi__valor">{brl(l.valor)}</span>
              <span className="proporcao__pct mono">{l.pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="kpi__nota cartao__pe">
        Orçamentos aprovados ainda não executados não entram aqui: só custo realizado, com nota fiscal.
      </p>
    </div>
  );
}

/* --------------------------------------------------------------- multas */

function MultasResumo({ painel }: { painel: PainelResposta }) {
  const m = painel.multas;
  const maior = Math.max(1, ...GRAVIDADES_MULTA.map(g => m.porGravidade[g]));
  return (
    <div className="cartao">
      <h3 className="cartao__titulo">Situação no exercício</h3>
      <p className="kpi__nota" style={{ margin: '.25rem 0 0' }}>
        Valor total: {brl(m.valorTotal)}
      </p>
      <div className="multas-numeros">
        {[
          ['Pendentes', m.pendentes],
          ['Indicadas', m.indicadas],
          ['Não indicadas', m.naoIndicadas],
          ['Prazo perdido', m.prazoPerdido]
        ].map(([rotulo, valor]) => (
          <div key={rotulo}>
            <div className="kpi__valor">{valor}</div>
            <div className="kpi__nota">{rotulo}</div>
          </div>
        ))}
      </div>
      <div className="rotulo">Por gravidade</div>
      <ul className="gravidades">
        {GRAVIDADES_MULTA.map(g => (
          <li key={g}>
            <span>{ROTULO_GRAVIDADE[g]}</span>
            <div className="kpi__barra">
              <span style={{ width: `${(m.porGravidade[g] / maior) * 100}%` }} />
            </div>
            <span className="mono">{m.porGravidade[g]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RankingMotoristas({ painel, nomeMotorista }: { painel: PainelResposta; nomeMotorista: (id: number) => string }) {
  const ranking = painel.multas.rankingMotoristas;
  return (
    <div className="cartao cartao--coluna">
      <h3 className="cartao__titulo">Motoristas com mais multas</h3>
      {ranking.length === 0 ? (
        <p className="kpi__nota">Nenhuma multa com condutor indicado no exercício.</p>
      ) : (
        <ol className="ranking">
          {ranking.slice(0, 6).map((r, i) => (
            <li key={r.motoristaId}>
              <span className="ranking__pos">{i + 1}</span>
              <span>{nomeMotorista(r.motoristaId)}</span>
              <span className="espaco" />
              <span className="mono ranking__qtd">{plural(r.quantidade, 'multa', 'multas')}</span>
              <span className="mono ranking__valor">{brl(r.valor)}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="kpi__nota cartao__pe">
        O vínculo vem da posse do veículo registrada nos check-lists de saída e retorno.
      </p>
    </div>
  );
}
