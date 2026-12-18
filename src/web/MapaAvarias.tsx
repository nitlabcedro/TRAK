/**
 * Desenho do veículo para marcar avarias, como nos formulários FOR.TRA.0001
 * (carro, visto de cima) e FOR.TRA.0004 (moto, de lado).
 *
 * Cada região do desenho é um botão. O motorista toca, escolhe o tipo pela
 * legenda do formulário (X leve, ⊗ grave, * quebrado) e, se quiser, descreve.
 * Sem `aoMudar`, o desenho é só leitura (conferência do gestor).
 *
 * As regiões válidas e os rótulos vêm de REGIOES_AVARIA, em src/shared; aqui
 * fica só a geometria.
 */

import { useState, type KeyboardEvent } from 'react';
import {
  REGIOES_AVARIA,
  ROTULO_AVARIA,
  SIMBOLO_AVARIA,
  TIPOS_AVARIA,
  type TipoAvaria,
  type TipoVeiculo
} from '../shared/dominio.js';
import type { AvariaMarcada } from './api.js';

interface Forma {
  d: string;
  centro: [number, number];
}

// Carro visto de cima, frente para cima: a esquerda do desenho é a esquerda do veículo.
const CARRO: Record<string, Forma> = {
  PARACHOQUE_DIANTEIRO: { d: 'M62 12H138Q166 12 168 40H32Q34 12 62 12Z', centro: [100, 28] },
  CAPO: { d: 'M58 40H142V122H58Z', centro: [100, 82] },
  PARABRISA: { d: 'M58 122H142L134 162H66Z', centro: [100, 143] },
  TETO: { d: 'M66 162H134V288H66Z', centro: [100, 226] },
  TAMPA_TRASEIRA: { d: 'M66 288H134L142 360H58Z', centro: [100, 325] },
  PARACHOQUE_TRASEIRO: { d: 'M32 360H168Q166 388 138 388H62Q34 388 32 360Z', centro: [100, 373] },
  LATERAL_ESQ_DIANTEIRA: { d: 'M32 40H58V122L66 162V200H32Z', centro: [45, 120] },
  LATERAL_ESQ_TRASEIRA: { d: 'M32 200H66V288L58 360H32Z', centro: [45, 280] },
  LATERAL_DIR_DIANTEIRA: { d: 'M142 40H168V200H134V162L142 122Z', centro: [155, 120] },
  LATERAL_DIR_TRASEIRA: { d: 'M134 200H168V360H142L134 288Z', centro: [155, 280] }
};

// Moto de lado, frente para a direita.
const MOTO: Record<string, Forma> = {
  RODA_TRASEIRA: { d: 'M43 200a52 52 0 1 0 104 0a52 52 0 1 0-104 0Z', centro: [95, 200] },
  RODA_DIANTEIRA: { d: 'M263 200a52 52 0 1 0 104 0a52 52 0 1 0-104 0Z', centro: [315, 200] },
  BAU: { d: 'M38 40H126Q134 40 134 48V104Q134 112 126 112H38Q30 112 30 104V48Q30 40 38 40Z', centro: [82, 76] },
  LANTERNA_PLACA: { d: 'M26 116H70V146H26Z', centro: [48, 131] },
  BANCO: { d: 'M90 116H196Q208 116 206 126L202 136H90Q80 136 80 126Q80 116 90 116Z', centro: [143, 126] },
  TANQUE: { d: 'M208 108Q240 86 276 98L280 132L208 136Z', centro: [244, 116] },
  GUIDAO_RETROVISORES: { d: 'M266 32H326Q334 32 334 40V72Q334 80 326 80H266Q258 80 258 72V40Q258 32 266 32Z', centro: [296, 56] },
  FAROL_PAINEL: { d: 'M284 86L346 98L354 142L290 138Z', centro: [319, 116] },
  MOTOR_ESCAPAMENTO: { d: 'M152 144L270 140L262 188L152 194Z', centro: [210, 167] }
};

const GEOMETRIA: Record<TipoVeiculo, { formas: Record<string, Forma>; viewBox: string }> = {
  CARRO: { formas: CARRO, viewBox: '0 -18 200 428' },
  MOTO: { formas: MOTO, viewBox: '0 0 400 262' }
};

export function MapaAvarias({
  tipo,
  avarias,
  aoMudar
}: {
  tipo: TipoVeiculo;
  avarias: readonly AvariaMarcada[];
  aoMudar?: (avarias: AvariaMarcada[]) => void;
}) {
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const { formas, viewBox } = GEOMETRIA[tipo];
  const rotulos = REGIOES_AVARIA[tipo];
  const porRegiao = new Map(avarias.map(a => [a.regiao, a]));
  const editavel = !!aoMudar;

  function marcar(regiao: string, tipoAvaria: TipoAvaria | null) {
    if (!aoMudar) return;
    const resto = avarias.filter(a => a.regiao !== regiao);
    if (!tipoAvaria) {
      aoMudar(resto);
      setSelecionada(null);
      return;
    }
    const atual = porRegiao.get(regiao);
    aoMudar([...resto, { regiao, tipo: tipoAvaria, observacao: atual?.observacao ?? '' }]);
  }

  function descrever(regiao: string, observacao: string) {
    if (!aoMudar) return;
    aoMudar(avarias.map(a => (a.regiao === regiao ? { ...a, observacao } : a)));
  }

  const atual = selecionada ? porRegiao.get(selecionada) : undefined;

  return (
    <div className="mapa-avarias">
      <svg
        viewBox={viewBox}
        className={`mapa-avarias__desenho mapa-avarias__desenho--${tipo.toLowerCase()}`}
        role={editavel ? 'group' : 'img'}
        aria-label={
          editavel
            ? 'Desenho do veículo: toque numa região para marcar avaria'
            : `Avarias marcadas: ${avarias.length === 0 ? 'nenhuma' : avarias.map(a => `${rotulos[a.regiao]} (${ROTULO_AVARIA[a.tipo]})`).join(', ')}`
        }
      >
        {tipo === 'CARRO' ? <DecoracaoCarro /> : <DecoracaoMoto />}
        {Object.entries(formas).map(([regiao, forma]) => {
          const avaria = porRegiao.get(regiao);
          const classe = [
            'mapa__regiao',
            avaria ? `mapa__regiao--${avaria.tipo.toLowerCase()}` : '',
            selecionada === regiao ? 'mapa__regiao--sel' : '',
            editavel ? 'mapa__regiao--toque' : ''
          ].join(' ');
          return (
            <path
              key={regiao}
              d={forma.d}
              className={classe}
              {...(editavel
                ? {
                    role: 'button',
                    tabIndex: 0,
                    'aria-pressed': selecionada === regiao,
                    'aria-label': `${rotulos[regiao]}: ${avaria ? ROTULO_AVARIA[avaria.tipo] : 'sem avaria'}`,
                    onClick: () => setSelecionada(regiao),
                    onKeyDown: (e: KeyboardEvent) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelecionada(regiao);
                      }
                    }
                  }
                : {})}
            >
              <title>{rotulos[regiao]}</title>
            </path>
          );
        })}
        {Object.entries(formas).map(([regiao, forma]) => {
          const avaria = porRegiao.get(regiao);
          return avaria ? (
            <text key={regiao} x={forma.centro[0]} y={forma.centro[1]} className="mapa__simbolo" aria-hidden="true">
              {SIMBOLO_AVARIA[avaria.tipo]}
            </text>
          ) : null;
        })}
      </svg>

      <p className="mapa-avarias__legenda">
        Legenda: <strong>X</strong> leve (riscos) · <strong>⊗</strong> grave (batido) · <strong>*</strong> quebrado
      </p>

      {editavel && selecionada && (
        <div className="mapa-avarias__painel" role="region" aria-label={`Avaria em ${rotulos[selecionada]}`}>
          <div className="linha">
            <strong>{rotulos[selecionada]}</strong>
            <span className="espaco" />
            <button type="button" className="botao botao--secundario botao--pequeno" onClick={() => setSelecionada(null)}>
              Pronto
            </button>
          </div>
          <div className="item-check__opcoes mapa-avarias__tipos">
            {TIPOS_AVARIA.map(t => (
              <button
                type="button"
                key={t}
                className={atual?.tipo === t ? `sel-avaria sel-avaria--${t.toLowerCase()}` : ''}
                aria-pressed={atual?.tipo === t}
                onClick={() => marcar(selecionada, t)}
              >
                <span className="mapa-avarias__simbolo-botao" aria-hidden="true">
                  {SIMBOLO_AVARIA[t]}
                </span>
                {t === 'LEVE' ? 'Leve' : t === 'GRAVE' ? 'Grave' : 'Quebrado'}
              </button>
            ))}
            <button type="button" aria-pressed={!atual} className={!atual ? 'sel-na' : ''} onClick={() => marcar(selecionada, null)}>
              Sem avaria
            </button>
          </div>
          {atual && (
            <>
              <label className="sr" htmlFor={`avaria-obs-${selecionada}`}>
                Descrição da avaria em {rotulos[selecionada]}
              </label>
              <input
                id={`avaria-obs-${selecionada}`}
                className="campo"
                placeholder="Descreva, se quiser (ex.: risco na porta)"
                maxLength={300}
                value={atual.observacao ?? ''}
                onChange={e => descrever(selecionada, e.target.value)}
              />
              {atual.tipo !== 'LEVE' && (
                <p className="kpi__nota">Avaria grave ou item quebrado entra na OS corretiva aberta por este check-list.</p>
              )}
            </>
          )}
        </div>
      )}

      {avarias.length > 0 && (
        <ul className="lista-simples mapa-avarias__lista">
          {avarias.map(a => (
            <li key={a.regiao}>
              <span className={`mapa-avarias__marca mapa-avarias__marca--${a.tipo.toLowerCase()}`} aria-hidden="true">
                {SIMBOLO_AVARIA[a.tipo]}
              </span>{' '}
              <strong>{rotulos[a.regiao] ?? a.regiao}</strong> — {ROTULO_AVARIA[a.tipo]}
              {a.observacao ? <div className="kpi__nota">{a.observacao}</div> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Rodas e retrovisores do carro: só desenho, não recebem toque. */
function DecoracaoCarro() {
  return (
    <g className="mapa__decoracao" aria-hidden="true">
      <rect x="22" y="70" width="10" height="44" rx="4" />
      <rect x="168" y="70" width="10" height="44" rx="4" />
      <rect x="22" y="288" width="10" height="44" rx="4" />
      <rect x="168" y="288" width="10" height="44" rx="4" />
      <rect x="16" y="124" width="16" height="9" rx="4" />
      <rect x="168" y="124" width="16" height="9" rx="4" />
      <text x="100" y="-6" className="mapa__orientacao">FRENTE</text>
      <text x="100" y="406" className="mapa__orientacao">TRASEIRA</text>
    </g>
  );
}

/** Garfo e quadro da moto: só desenho. */
function DecoracaoMoto() {
  return (
    <g className="mapa__decoracao mapa__decoracao--linha" aria-hidden="true">
      <path d="M318 142L315 200M300 80L318 142M95 200L152 170M262 160L315 200" />
      <text x="372" y="22" className="mapa__orientacao">FRENTE →</text>
    </g>
  );
}
