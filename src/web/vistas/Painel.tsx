/** Painel de gestão à vista: a faixa "exige ação hoje" e os indicadores. */

import { useState } from 'react';
import { api, type PainelResposta } from '../api.js';
import { Aviso, Carregando, Icone, useCarregar } from '../componentes.js';
import { MESES, brl, dataHora, diasRestantesTexto, km, num, plural } from '../formato.js';
import { ROTULO_GRAVIDADE, GRAVIDADES_MULTA } from '../../shared/dominio.js';
import type { Rota } from '../App.js';

export function Painel({ irPara }: { irPara: (rota: Rota) => void }) {
  const { dados: painel, erro } = useCarregar(api.painel);
  const { dados: motoristas } = useCarregar(api.motoristas);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!painel) return <Carregando texto="Carregando indicadores…" />;

  const nomeMotorista = (id: number) =>
    motoristas?.find(m => m.id === id)?.usuario.nome ?? `Motorista ${id}`;

  return (
    <>
      <AcoesDeHoje painel={painel} irPara={irPara} />
      <Kpis painel={painel} />

      <div className="grade grade--2" style={{ marginTop: '1rem' }}>
        <CustoMensalGrafico custo={painel.custoMensal} exercicio={painel.exercicio} />
        <PreventivaCorretiva painel={painel} />
      </div>

      <div className="grade grade--2" style={{ marginTop: '1rem' }}>
        <MultasResumo painel={painel} />
        <div className="cartao">
          <div className="rotulo">Ranking de motoristas com multas</div>
          {painel.multas.rankingMotoristas.length === 0 ? (
            <p className="kpi__nota">Nenhuma multa com condutor indicado no exercício.</p>
          ) : (
            <ol className="ranking">
              {painel.multas.rankingMotoristas.slice(0, 6).map((r, i) => (
                <li key={r.motoristaId}>
                  <span className="ranking__pos">{i + 1}</span>
                  <span>{nomeMotorista(r.motoristaId)}</span>
                  <span className="espaco" />
                  <span className="mono">{plural(r.quantidade, 'multa', 'multas')}</span>
                  <span className="mono ranking__valor">{brl(r.valor)}</span>
                </li>
              ))}
            </ol>
          )}
          <p className="kpi__nota" style={{ marginTop: '.75rem' }}>
            O vínculo vem da posse do veículo registrada nos check-lists de saída e retorno.
          </p>
        </div>
      </div>
    </>
  );
}

/* --------------------------------------------------------- exige ação hoje */

function AcoesDeHoje({ painel, irPara }: { painel: PainelResposta; irPara: (rota: Rota) => void }) {
  const acoes = painel.acoesDeHoje;
  if (acoes.length === 0) {
    return (
      <div className="faixa-hoje faixa-hoje--tranquila">
        <Aviso tipo="info">Nada exige ação hoje: nenhum veículo bloqueado, prazo de multa ou preventiva chegando.</Aviso>
      </div>
    );
  }

  return (
    <section className="faixa-hoje" aria-labelledby="faixa-hoje-titulo">
      <div className="linha" style={{ marginBottom: '.7rem' }}>
        <h2 id="faixa-hoje-titulo" className="rotulo">
          Exige ação hoje
        </h2>
        <span className="etiqueta et-laranja">{acoes.length}</span>
      </div>
      <div className="grade grade--3">
        {acoes.map(acao => {
          if (acao.tipo === 'VEICULO_BLOQUEADO') {
            return (
              <button type="button" className="acao acao--critica" key={`b${acao.veiculo.id}`} onClick={() => irPara('frota')}>
                <span className="rotulo">Veículo bloqueado</span>
                <strong className="placa">{acao.veiculo.placa}</strong>
                <span>{acao.veiculo.modelo} · item crítico reprovado no check-list</span>
              </button>
            );
          }
          if (acao.tipo === 'SAIDA_IMPEDIDA') {
            return (
              <button
                type="button"
                className="acao acao--critica"
                key={`s${acao.saida.checklistId}`}
                onClick={() => irPara('checklists')}
              >
                <span className="rotulo">Saída impedida</span>
                <strong className="placa">{acao.saida.placa}</strong>
                <span>
                  {acao.saida.motorista} · sem {acao.saida.itens.join(', ').toLowerCase()} · {dataHora(acao.saida.em)}
                </span>
              </button>
            );
          }
          if (acao.tipo === 'PRAZO_MULTA') {
            return (
              <button type="button" className="acao acao--atencao" key={`m${acao.multa.id}`} onClick={() => irPara('multas')}>
                <span className="rotulo">Indicar condutor</span>
                <strong>AIT {acao.multa.ait}</strong>
                <span>{diasRestantesTexto(acao.diasRestantes)} · perdido o prazo, a pontuação fica com a empresa</span>
              </button>
            );
          }
          const s = acao.situacao;
          const detalhe =
            s.motivo === 'TEMPO' && s.diasRestantes != null
              ? s.vencida
                ? 'Preventiva vencida pelo tempo'
                : `Preventiva em ${plural(s.diasRestantes, 'dia', 'dias')}`
              : s.vencida
                ? 'Preventiva vencida pela quilometragem'
                : `Preventiva em ${km(s.kmRestantes)}`;
          return (
            <button type="button" className="acao" key={`p${acao.veiculo.id}`} onClick={() => irPara('frota')}>
              <span className="rotulo">Preventiva chegando</span>
              <strong className="placa">{acao.veiculo.placa}</strong>
              <span>{detalhe}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------- KPIs */

function Kpis({ painel }: { painel: PainelResposta }) {
  const { frota, multas } = painel;
  const cartoes: Array<{ rotulo: string; valor: string; nota: string; pct?: number }> = [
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
      nota: `${frota.veiculosDisponiveis} disponíveis agora`,
      pct: frota.percentualDisponivel
    },
    {
      rotulo: 'OS aguardando aprovação',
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
    <div className="grade grade--kpi">
      {cartoes.map(c => (
        <div className="cartao" key={c.rotulo}>
          <div className="rotulo">{c.rotulo}</div>
          <div className="kpi__valor">{c.valor}</div>
          <div className="kpi__nota">{c.nota}</div>
          {c.pct != null && (
            <div className="kpi__barra" role="presentation">
              <span style={{ width: `${Math.min(100, c.pct)}%` }} />
            </div>
          )}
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
          <div className="rotulo">Evolução mensal do custo</div>
          <p className="kpi__nota" style={{ margin: '.25rem 0 0' }}>
            Custo realizado de OS encerradas, {exercicio}
          </p>
        </div>
        <span className="espaco" />
        <button type="button" className="botao botao--secundario botao--pequeno" onClick={() => setVerTabela(v => !v)}>
          {verTabela ? 'Ver gráfico' : 'Ver tabela'}
        </button>
      </div>

      <div className="legenda" style={{ marginTop: '.75rem' }}>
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
    <div className="cartao">
      <div className="rotulo">Preventiva × corretiva</div>
      <p className="kpi__nota" style={{ margin: '.25rem 0 1rem' }}>
        Corretiva é o custo que a preventiva poderia ter evitado.
      </p>
      {linhas.map(l => (
        <div key={l.nome} style={{ marginBottom: '1.1rem' }}>
          <div className="linha" style={{ fontSize: '.8125rem', fontWeight: 700 }}>
            <span>{l.nome}</span>
            <span className="kpi__nota">{plural(l.qtd, 'OS', 'OS')}</span>
            <span className="espaco" />
            <span className="mono">{brl(l.valor)}</span>
            <span className="kpi__nota mono">{l.pct.toFixed(1)}%</span>
          </div>
          <div className="kpi__barra">
            <span style={{ width: `${l.pct}%`, background: l.cor }} />
          </div>
        </div>
      ))}
      <div className="linha kpi__nota" style={{ marginTop: '1.25rem' }}>
        <Icone nome="info" />
        <span>Orçamentos aprovados ainda não executados não entram aqui: só custo realizado, com nota fiscal.</span>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- multas */

function MultasResumo({ painel }: { painel: PainelResposta }) {
  const m = painel.multas;
  const maior = Math.max(1, ...GRAVIDADES_MULTA.map(g => m.porGravidade[g]));
  return (
    <div className="cartao">
      <div className="rotulo">Multas do exercício</div>
      <div className="grade grade--resumo" style={{ margin: '.75rem 0 1rem' }}>
        {[
          ['Pendentes', m.pendentes],
          ['Indicadas', m.indicadas],
          ['Não indicadas', m.naoIndicadas],
          ['Prazo perdido', m.prazoPerdido]
        ].map(([rotulo, valor]) => (
          <div key={rotulo}>
            <div className="kpi__valor" style={{ fontSize: '1.4rem' }}>{valor}</div>
            <div className="kpi__nota">{rotulo}</div>
          </div>
        ))}
      </div>
      <div className="rotulo" style={{ marginBottom: '.5rem' }}>Por gravidade</div>
      {GRAVIDADES_MULTA.map(g => (
        <div className="linha" key={g} style={{ fontSize: '.75rem', marginBottom: '.4rem' }}>
          <span style={{ width: '5.5rem' }}>{ROTULO_GRAVIDADE[g]}</span>
          <div className="kpi__barra" style={{ flex: 1, marginTop: 0 }}>
            <span style={{ width: `${(m.porGravidade[g] / maior) * 100}%` }} />
          </div>
          <span className="mono" style={{ width: '1.5rem', textAlign: 'right' }}>{m.porGravidade[g]}</span>
        </div>
      ))}
      <p className="kpi__nota" style={{ marginTop: '.75rem' }}>Valor total: {brl(m.valorTotal)}</p>
    </div>
  );
}
