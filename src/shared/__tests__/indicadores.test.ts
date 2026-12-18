import { describe, expect, it } from 'vitest';
import { acoesDeHoje, calcularIndicadoresFrota, calcularIndicadoresMultas, custoPorMes } from '../indicadores.js';
import { situacaoPreventiva } from '../dominio.js';
import type { EstadoOS, Multa, OrdemServico, TipoManutencao, Veiculo } from '../dominio.js';

let seq = 0;
const ordem = (
  tipo: TipoManutencao,
  estado: EstadoOS,
  valorRealizado: number | null,
  concluidaEm: string | null = null,
  valorOrcado: number | null = valorRealizado
): OrdemServico => ({
  id: ++seq,
  numero: 100 + seq,
  veiculoId: 1,
  fornecedorId: 1,
  tipo,
  estado,
  descricao: 'teste',
  origem: 'teste',
  valorOrcado,
  valorRealizado,
  notaFiscal: valorRealizado ? 'NF 1' : null,
  abertaEm: new Date('2026-01-10'),
  concluidaEm: concluidaEm ? new Date(concluidaEm) : null,
  encerradaEm: null
});

const HOJE = new Date('2026-12-17T12:00:00');

const veiculo = (
  id: number,
  km: number,
  kmInicioAno: number,
  status: Veiculo['status'],
  ultima = 0,
  intervalo = 10000,
  tempo: { ultimaPreventivaEm: Date | null; intervaloMeses: number | null } = {
    ultimaPreventivaEm: null,
    intervaloMeses: null
  }
): Veiculo => ({
  id,
  placa: `ABC-${id}D23`,
  tipo: 'CARRO',
  modelo: 'Teste',
  ano: 2022,
  km,
  kmInicioAno,
  status,
  ultimaPreventivaKm: ultima,
  intervaloKm: intervalo,
  ...tempo
});

describe('indicadores da frota', () => {
  const ordens = [
    ordem('PREVENTIVA', 'ENCERRADA', 800, '2026-03-10'),
    ordem('PREVENTIVA', 'ENCERRADA', 1200, '2026-07-02'),
    ordem('CORRETIVA', 'ENCERRADA', 1000, '2026-07-20'),
    ordem('CORRETIVA', 'AGUARDANDO_APROVACAO', null, null, 1760),
    ordem('PREVENTIVA', 'AUTORIZADA', null, null, 500)
  ];
  const veiculos = [
    veiculo(1, 20000, 10000, 'DISPONIVEL', 15000),
    veiculo(2, 30000, 20000, 'MANUTENCAO', 25000),
    veiculo(3, 40000, 35000, 'DISPONIVEL', 39000),
    veiculo(4, 50000, 45000, 'BLOQUEADO', 20000)
  ];
  const i = calcularIndicadoresFrota(ordens, veiculos, HOJE);

  it('soma apenas custo realizado de OS encerrada', () => {
    expect(i.custoTotal).toBe(3000);
    expect(i.quantidadeEncerradas).toBe(3);
  });

  it('ignora orçamento de OS não encerrada', () => {
    const soOrcada = calcularIndicadoresFrota([ordem('CORRETIVA', 'AUTORIZADA', null, null, 5000)], veiculos, HOJE);
    expect(soOrcada.custoTotal).toBe(0);
  });

  it('separa preventiva e corretiva', () => {
    expect(i.custoPreventiva).toBe(2000);
    expect(i.custoCorretiva).toBe(1000);
    expect(i.percentualPreventiva).toBeCloseTo(66.67, 1);
  });

  it('calcula ticket médio e custo por km', () => {
    expect(i.ticketMedio).toBe(1000);
    expect(i.kmRodados).toBe(10000 + 10000 + 5000 + 5000);
    expect(i.custoPorKm).toBeCloseTo(0.1, 4);
  });

  it('calcula disponibilidade', () => {
    expect(i.veiculosDisponiveis).toBe(2);
    expect(i.percentualDisponivel).toBe(50);
  });

  it('lista veículos perto da preventiva, do mais urgente ao menos', () => {
    // veículo 3: 39000 + 10000 - 40000 = 9000 km restantes, fora da janela
    // veículo 1: 15000 + 10000 - 20000 = 5000, fora
    // veículo 2: 25000 + 10000 - 30000 = 5000, fora
    // veículo 4: 20000 + 10000 - 50000 = -20000, vencida
    expect(i.veiculosPertoDaPreventiva.map(x => x.veiculo.id)).toEqual([4]);
    expect(i.veiculosPertoDaPreventiva[0]?.kmRestantes).toBe(0);
  });

  it('conta e soma OS aguardando aprovação', () => {
    expect(i.osAguardandoAprovacao).toBe(1);
    expect(i.valorAguardandoAprovacao).toBe(1760);
  });

  it('não divide por zero com frota vazia', () => {
    const vazio = calcularIndicadoresFrota([], [], HOJE);
    expect(vazio.custoPorKm).toBe(0);
    expect(vazio.percentualDisponivel).toBe(0);
    expect(vazio.ticketMedio).toBe(0);
  });

  it('agrupa custo por mês do ano pedido', () => {
    const meses = custoPorMes(ordens, 2026);
    expect(meses).toHaveLength(12);
    expect(meses[2]?.preventiva).toBe(800);
    expect(meses[6]?.preventiva).toBe(1200);
    expect(meses[6]?.corretiva).toBe(1000);
    expect(custoPorMes(ordens, 2025).every(m => m.preventiva === 0 && m.corretiva === 0)).toBe(true);
  });
});

describe('preventiva por quilometragem ou por tempo', () => {
  const porTempo = (ultimaEm: string, meses = 6) =>
    veiculo(9, 20000, 10000, 'DISPONIVEL', 19000, 10000, {
      ultimaPreventivaEm: new Date(`${ultimaEm}T12:00:00`),
      intervaloMeses: meses
    });

  it('sem plano por tempo, só a quilometragem conta', () => {
    const s = situacaoPreventiva(veiculo(1, 20000, 0, 'DISPONIVEL', 19000), HOJE);
    expect(s.diasRestantes).toBeNull();
    expect(s.perto).toBe(false);
  });

  it('alerta pelo tempo mesmo com quilometragem folgada', () => {
    // 6 meses depois de 01/07 = 01/01/2027: faltam 15 dias.
    const s = situacaoPreventiva(porTempo('2026-07-01'), HOJE);
    expect(s.kmRestantes).toBe(9000);
    expect(s.diasRestantes).toBe(15);
    expect(s.motivo).toBe('TEMPO');
    expect(s.perto).toBe(true);
    expect(s.vencida).toBe(false);
  });

  it('marca como vencida quando o prazo por tempo passou', () => {
    const s = situacaoPreventiva(porTempo('2026-05-01'), HOJE);
    expect(s.vencida).toBe(true);
    expect(s.diasRestantes).toBeLessThan(0);
  });

  it('não alerta pelo tempo fora da janela', () => {
    expect(situacaoPreventiva(porTempo('2026-12-01'), HOJE).perto).toBe(false);
  });

  it('o painel lista o veículo vencido por tempo antes do que só está perto por km', () => {
    const pertoKm = veiculo(1, 20000, 10000, 'DISPONIVEL', 11000); // faltam 1000 km
    const vencidoTempo = porTempo('2026-05-01');
    const r = calcularIndicadoresFrota([], [pertoKm, vencidoTempo], HOJE);
    expect(r.veiculosPertoDaPreventiva.map(x => x.veiculo.id)).toEqual([9, 1]);
  });
});

describe('indicadores de multas', () => {
  const hoje = new Date('2026-12-17');
  const multa = (
    id: number,
    estado: Multa['estado'],
    motoristaId: number | null,
    prazo: string,
    gravidade: Multa['gravidade'] = 'MEDIA',
    valor = 130.16
  ): Multa => ({
    id,
    ait: `MA-${id}`,
    veiculoId: 1,
    motoristaId,
    gravidade,
    valor,
    cometidaEm: new Date('2026-11-01'),
    recebidaEm: new Date('2026-11-10'),
    prazoIndicacao: new Date(prazo),
    estado
  });

  const multas = [
    multa(1, 'PAGA', 1, '2026-10-10', 'LEVE', 88.38),
    multa(2, 'INDICADA', 1, '2026-11-30', 'GRAVE', 195.23),
    multa(3, 'NOTIFICADA', null, '2026-12-21'),
    multa(4, 'NOVA', null, '2026-12-24', 'GRAVISSIMA', 293.47),
    multa(5, 'NOVA', null, '2027-01-20'),
    multa(6, 'PRAZO_PERDIDO', null, '2026-09-01', 'GRAVE', 195.23)
  ];
  const im = calcularIndicadoresMultas(multas, hoje);

  it('conta indicadas e não indicadas', () => {
    expect(im.indicadas).toBe(2);
    expect(im.naoIndicadas).toBe(3);
  });

  it('não conta prazo perdido como pendente de indicação', () => {
    expect(im.prazoPerdido).toBe(1);
  });

  it('alerta só as que estão dentro da janela de prazo', () => {
    expect(im.prazoVencendo.map(x => x.multa.id)).toEqual([3, 4]);
    expect(im.prazoVencendo[0]?.diasRestantes).toBe(4);
  });

  it('agrupa por gravidade', () => {
    expect(im.porGravidade).toEqual({ LEVE: 1, MEDIA: 2, GRAVE: 2, GRAVISSIMA: 1 });
  });

  it('monta o ranking de motoristas pelo vínculo', () => {
    expect(im.rankingMotoristas).toEqual([{ motoristaId: 1, quantidade: 2, valor: 283.61 }]);
  });

  it('soma o valor total', () => {
    expect(im.valorTotal).toBeCloseTo(1032.63, 2);
  });

  it('a faixa "exige ação hoje" põe bloqueado, depois prazo de multa, depois preventiva', () => {
    const bloqueado = veiculo(1, 20000, 0, 'BLOQUEADO', 0); // preventiva vencida, mas já aparece como bloqueado
    const preventiva = veiculo(2, 20000, 0, 'DISPONIVEL', 11000);
    const folgado = veiculo(3, 20000, 0, 'DISPONIVEL', 19000);
    const faixa = acoesDeHoje([preventiva, bloqueado, folgado], multas, hoje);

    expect(faixa.map(a => a.tipo)).toEqual(['VEICULO_BLOQUEADO', 'PRAZO_MULTA', 'PRAZO_MULTA', 'PREVENTIVA']);
    const ultima = faixa.at(-1);
    expect(ultima?.tipo === 'PREVENTIVA' && ultima.veiculo.id).toBe(2);
  });

  it('motorista retido no pátio vem logo depois do veículo bloqueado e sai da faixa com o visto', () => {
    const saida = (checklistId: number, vistoEm: Date | null) => ({
      checklistId,
      placa: 'QRT-7G88',
      motorista: 'Jonas Ribeiro',
      itens: ['Capacete'],
      em: HOJE,
      vistoEm
    });
    const bloqueado = veiculo(1, 5000, 0, 'BLOQUEADO');
    const faixa = acoesDeHoje([bloqueado], [], HOJE, 7, [saida(10, null), saida(11, HOJE)]);

    expect(faixa.map(a => a.tipo)).toEqual(['VEICULO_BLOQUEADO', 'SAIDA_IMPEDIDA']);
    const retido = faixa[1];
    expect(retido?.tipo === 'SAIDA_IMPEDIDA' && retido.saida.checklistId).toBe(10);
  });
});
