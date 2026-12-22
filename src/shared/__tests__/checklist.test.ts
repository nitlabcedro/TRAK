import { describe, expect, it } from 'vitest';
import { abrePosse, avaliarChecklist, avaliarPosseNaSaida, avaliarVisto, type EntradaChecklist } from '../checklist.js';
import type { AvariaChecklist, ItemModeloChecklist, RespostaChecklist } from '../dominio.js';

const ITENS: ItemModeloChecklist[] = [
  { id: 1, ordem: 1, nome: 'Funcionamento dos freios', critico: true, tipo: 'VEICULO' },
  { id: 2, ordem: 2, nome: 'Calibragem dos pneus', critico: true, tipo: 'VEICULO' },
  { id: 3, ordem: 3, nome: 'Buzina', critico: false, tipo: 'VEICULO' },
  { id: 4, ordem: 4, nome: 'Calotas', critico: false, tipo: 'VEICULO' },
  { id: 5, ordem: 5, nome: 'CNH e documento do veículo', critico: false, tipo: 'PORTE_OBRIGATORIO' }
];

const todosOk = (): RespostaChecklist[] => ITENS.map(i => ({ itemId: i.id, resposta: 'OK' }));

const avaliar = (respostas: RespostaChecklist[], km: number | null = 84300, extra: Partial<EntradaChecklist> = {}) =>
  avaliarChecklist({
    veiculoKmAtual: 84210,
    kmInformado: km,
    momento: 'SAIDA',
    tipoVeiculo: 'CARRO',
    nivelCombustivel: 'METADE',
    itens: ITENS,
    respostas,
    ...extra
  });

const comAvarias = (avarias: AvariaChecklist[], extra: Partial<EntradaChecklist> = {}) =>
  avaliar(todosOk(), 84300, { avarias, ...extra });

describe('abrePosse', () => {
  it('abre na saída de um veículo liberado', () => {
    expect(abrePosse('SAIDA', false, 'DISPONIVEL')).toBe(true);
  });
  it('não abre quando o check-list retém o veículo ou o motorista', () => {
    expect(abrePosse('SAIDA', true, 'DISPONIVEL')).toBe(false);
  });
  it('não abre para veículo que já estava bloqueado', () => {
    expect(abrePosse('SAIDA', false, 'BLOQUEADO')).toBe(false);
  });
  it('nunca abre no retorno', () => {
    expect(abrePosse('RETORNO', false, 'DISPONIVEL')).toBe(false);
  });
});

describe('avaliarPosseNaSaida', () => {
  it('libera a saída de veículo sem posse aberta', () => {
    expect(avaliarPosseNaSaida(null, 1)).toEqual({ ok: true, encerraAnterior: false });
  });
  it('nova saída do mesmo motorista encerra a posse anterior', () => {
    expect(avaliarPosseNaSaida({ motoristaId: 1 }, 1)).toEqual({ ok: true, encerraAnterior: true });
  });
  it('recusa quando o veículo está com outro motorista', () => {
    expect(avaliarPosseNaSaida({ motoristaId: 2 }, 1).ok).toBe(false);
  });
});

describe('hodômetro', () => {
  it('recusa envio sem leitura', () => {
    const r = avaliar(todosOk(), null);
    expect(r.valido).toBe(false);
    expect(r.erros.join(' ')).toMatch(/hodômetro/i);
  });

  it('recusa leitura menor que a anterior', () => {
    const r = avaliar(todosOk(), 84000);
    expect(r.valido).toBe(false);
    expect(r.erros.join(' ')).toMatch(/menor que a última leitura/i);
  });

  it('aceita leitura igual à anterior', () => {
    expect(avaliar(todosOk(), 84210).valido).toBe(true);
  });

  it('calcula o rodado desde a última leitura', () => {
    expect(avaliar(todosOk(), 84310).kmRodadoDesdeUltimaLeitura).toBe(100);
  });
});

describe('combustível', () => {
  it('exige o nível marcado', () => {
    const r = avaliar(todosOk(), 84300, { nivelCombustivel: null });
    expect(r.valido).toBe(false);
    expect(r.erros.join(' ')).toMatch(/combustível/);
  });
});

describe('respostas', () => {
  it('recusa item sem resposta', () => {
    const r = avaliar(todosOk().slice(0, 3));
    expect(r.valido).toBe(false);
    expect(r.erros.join(' ')).toMatch(/Calotas/);
  });

  it('exige observação em não conformidade', () => {
    const respostas = todosOk();
    respostas[2] = { itemId: 3, resposta: 'NAO_CONFORME' };
    const r = avaliar(respostas);
    expect(r.valido).toBe(false);
    expect(r.erros.join(' ')).toMatch(/Descreva o que foi encontrado/);
  });

  it('aceita "não se aplica" sem observação', () => {
    const respostas = todosOk();
    respostas[3] = { itemId: 4, resposta: 'NAO_APLICA' };
    expect(avaliar(respostas).valido).toBe(true);
  });

  it('recusa resposta de item que não é do modelo', () => {
    const respostas = [...todosOk(), { itemId: 99, resposta: 'OK' } as RespostaChecklist];
    expect(avaliar(respostas).valido).toBe(false);
  });
});

describe('consequências', () => {
  it('check-list limpo não gera OS nem bloqueia', () => {
    const r = avaliar(todosOk());
    expect(r.valido).toBe(true);
    expect(r.geraOrdemServico).toBe(false);
    expect(r.bloqueiaVeiculo).toBe(false);
    expect(r.impedeSaida).toBe(false);
    expect(r.descricaoOS).toBeNull();
  });

  it('não conformidade não crítica gera OS sem bloquear o veículo', () => {
    const respostas = todosOk();
    respostas[3] = { itemId: 4, resposta: 'NAO_CONFORME', observacao: 'Calota traseira faltando' };
    const r = avaliar(respostas);
    expect(r.valido).toBe(true);
    expect(r.geraOrdemServico).toBe(true);
    expect(r.bloqueiaVeiculo).toBe(false);
    expect(r.descricaoOS).toContain('Calota traseira faltando');
  });

  it('item crítico bloqueia o veículo', () => {
    const respostas = todosOk();
    respostas[0] = { itemId: 1, resposta: 'NAO_CONFORME', observacao: 'Pedal vai até o fim' };
    const r = avaliar(respostas);
    expect(r.valido).toBe(true);
    expect(r.bloqueiaVeiculo).toBe(true);
    expect(r.criticos).toHaveLength(1);
    expect(r.criticos[0]?.item.nome).toMatch(/freios/);
  });

  it('junta várias não conformidades numa descrição só', () => {
    const respostas = todosOk();
    respostas[0] = { itemId: 1, resposta: 'NAO_CONFORME', observacao: 'Pedal vai até o fim' };
    respostas[1] = { itemId: 2, resposta: 'NAO_CONFORME', observacao: 'Dianteiro murcho' };
    const r = avaliar(respostas);
    expect(r.naoConformes).toHaveLength(2);
    expect(r.descricaoOS).toContain('·');
  });
});

describe('porte obrigatório (CNH, documento, EPI)', () => {
  const semCnh = () => {
    const respostas = todosOk();
    respostas[4] = { itemId: 5, resposta: 'NAO_CONFORME', observacao: 'CNH esquecida em casa' };
    return respostas;
  };

  it('na saída, impede a saída sem abrir OS nem bloquear o veículo', () => {
    const r = avaliar(semCnh());
    expect(r.valido).toBe(true);
    expect(r.impedeSaida).toBe(true);
    expect(r.geraOrdemServico).toBe(false);
    expect(r.bloqueiaVeiculo).toBe(false);
    expect(r.naoConformes).toHaveLength(0);
    expect(r.pendenciasPorte[0]?.observacao).toBe('CNH esquecida em casa');
  });

  it('no retorno, só registra a pendência', () => {
    const r = avaliar(semCnh(), 84300, { momento: 'RETORNO' });
    expect(r.impedeSaida).toBe(false);
    expect(r.pendenciasPorte).toHaveLength(1);
  });

  it('junto com defeito do veículo, a OS leva só o defeito', () => {
    const respostas = semCnh();
    respostas[2] = { itemId: 3, resposta: 'NAO_CONFORME', observacao: 'Buzina muda' };
    const r = avaliar(respostas);
    expect(r.geraOrdemServico).toBe(true);
    expect(r.descricaoOS).toContain('Buzina muda');
    expect(r.descricaoOS).not.toContain('CNH');
  });
});

describe('avarias no desenho', () => {
  it('avaria leve fica só registrada', () => {
    const r = comAvarias([{ regiao: 'TETO', tipo: 'LEVE' }]);
    expect(r.valido).toBe(true);
    expect(r.geraOrdemServico).toBe(false);
  });

  it('avaria grave ou item quebrado abre OS com a região na descrição', () => {
    const r = comAvarias([
      { regiao: 'PARACHOQUE_TRASEIRO', tipo: 'GRAVE', observacao: 'Batida em ré' },
      { regiao: 'LATERAL_ESQ_DIANTEIRA', tipo: 'QUEBRADO' }
    ]);
    expect(r.geraOrdemServico).toBe(true);
    expect(r.bloqueiaVeiculo).toBe(false);
    expect(r.avariasParaOS).toHaveLength(2);
    expect(r.descricaoOS).toContain('Para-choque traseiro e lanternas: Batida em ré');
    expect(r.descricaoOS).toContain('Item quebrado');
  });

  it('recusa região que não existe no desenho deste tipo de veículo', () => {
    const r = comAvarias([{ regiao: 'BAU', tipo: 'LEVE' }]);
    expect(r.valido).toBe(false);
    expect(r.erros.join(' ')).toMatch(/Região de avaria desconhecida/);
  });

  it('aceita a região de moto no check-list de moto', () => {
    expect(comAvarias([{ regiao: 'BAU', tipo: 'LEVE' }], { tipoVeiculo: 'MOTO' }).valido).toBe(true);
  });

  it('recusa a mesma região marcada duas vezes', () => {
    const r = comAvarias([
      { regiao: 'CAPO', tipo: 'LEVE' },
      { regiao: 'CAPO', tipo: 'GRAVE' }
    ]);
    expect(r.valido).toBe(false);
  });
});

describe('visto do Setor de Transporte', () => {
  it('aceita o primeiro visto', () => {
    expect(avaliarVisto({ vistoEm: null }).ok).toBe(true);
  });
  it('não sobrescreve um visto já dado', () => {
    expect(avaliarVisto({ vistoEm: new Date() }).ok).toBe(false);
  });
});
