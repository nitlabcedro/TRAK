import { describe, expect, it } from 'vitest';
import { avaliarTransicao, efeitoNoVeiculo, estadoFinal, proximosEstados, statusVeiculoApos } from '../os-maquina.js';
import type { EstadoOS } from '../dominio.js';

const os = (estado: EstadoOS, extra: { fornecedorId?: number | null; valorOrcado?: number | null } = {}) => ({
  estado,
  fornecedorId: extra.fornecedorId ?? null,
  valorOrcado: extra.valorOrcado ?? null
});

describe('transições válidas', () => {
  it('segue a esteira feliz do começo ao fim', () => {
    expect(avaliarTransicao(os('SOLICITADA'), 'EM_AVALIACAO').ok).toBe(true);
    expect(avaliarTransicao(os('EM_AVALIACAO'), 'DIRECIONADA', { fornecedorId: 2 }).ok).toBe(true);
    expect(avaliarTransicao(os('DIRECIONADA', { fornecedorId: 2 }), 'AGUARDANDO_APROVACAO', { valorOrcado: 430 }).ok).toBe(true);
    expect(avaliarTransicao(os('AGUARDANDO_APROVACAO', { valorOrcado: 430 }), 'AUTORIZADA').ok).toBe(true);
    expect(avaliarTransicao(os('AUTORIZADA', { valorOrcado: 430 }), 'EM_EXECUCAO').ok).toBe(true);
    expect(
      avaliarTransicao(os('EM_EXECUCAO'), 'CONCLUIDA', { valorRealizado: 430, notaFiscal: 'NF 20125' }).ok
    ).toBe(true);
    expect(avaliarTransicao(os('CONCLUIDA'), 'ENCERRADA', { kmDevolucao: 62500, kmAtualVeiculo: 62480 }).ok).toBe(true);
  });

  it('recusa salto de etapa', () => {
    const r = avaliarTransicao(os('SOLICITADA'), 'AUTORIZADA');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toContain('não pode ir para');
  });

  it('não deixa sair de um estado final', () => {
    for (const final of ['ENCERRADA', 'REPROVADA', 'CANCELADA'] as const) {
      expect(estadoFinal(final)).toBe(true);
      expect(proximosEstados(final)).toHaveLength(0);
    }
  });
});

describe('guardas que protegem os indicadores', () => {
  it('não direciona sem fornecedor', () => {
    const r = avaliarTransicao(os('EM_AVALIACAO'), 'DIRECIONADA');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/fornecedor/i);
  });

  it('não manda para aprovação sem orçamento', () => {
    expect(avaliarTransicao(os('DIRECIONADA', { fornecedorId: 1 }), 'AGUARDANDO_APROVACAO').ok).toBe(false);
  });

  it('não conclui sem nota fiscal — custo orçado não é custo realizado', () => {
    const r = avaliarTransicao(os('EM_EXECUCAO'), 'CONCLUIDA', { valorRealizado: 430 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/nota fiscal/i);
  });

  it('não encerra sem a quilometragem da devolução', () => {
    const r = avaliarTransicao(os('CONCLUIDA'), 'ENCERRADA', { kmAtualVeiculo: 62480 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/quilometragem/i);
  });

  it('não encerra com hodômetro da devolução menor que a última leitura', () => {
    const r = avaliarTransicao(os('CONCLUIDA'), 'ENCERRADA', { kmDevolucao: 62000, kmAtualVeiculo: 62480 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toContain('62480');
  });

  it('aceita devolução com o mesmo hodômetro da última leitura', () => {
    expect(avaliarTransicao(os('CONCLUIDA'), 'ENCERRADA', { kmDevolucao: 62480, kmAtualVeiculo: 62480 }).ok).toBe(true);
  });

  it('não encerra sem conhecer a leitura atual do veículo', () => {
    expect(avaliarTransicao(os('CONCLUIDA'), 'ENCERRADA', { kmDevolucao: 62500 }).ok).toBe(false);
  });

  it('não encerra com quilometragem fracionada ou negativa', () => {
    expect(avaliarTransicao(os('CONCLUIDA'), 'ENCERRADA', { kmDevolucao: 62500.5, kmAtualVeiculo: 0 }).ok).toBe(false);
    expect(avaliarTransicao(os('CONCLUIDA'), 'ENCERRADA', { kmDevolucao: -1, kmAtualVeiculo: 0 }).ok).toBe(false);
  });

  it('não conclui sem valor realizado, nem com valor zero', () => {
    expect(avaliarTransicao(os('EM_EXECUCAO'), 'CONCLUIDA', { notaFiscal: 'NF 1' }).ok).toBe(false);
    expect(avaliarTransicao(os('EM_EXECUCAO'), 'CONCLUIDA', { valorRealizado: 0, notaFiscal: 'NF 1' }).ok).toBe(false);
  });

  it('não aceita nota fiscal em branco', () => {
    expect(avaliarTransicao(os('EM_EXECUCAO'), 'CONCLUIDA', { valorRealizado: 430, notaFiscal: '   ' }).ok).toBe(false);
  });

  it('avisa quando o orçamento passa da alçada do setor', () => {
    const r = avaliarTransicao(os('DIRECIONADA', { fornecedorId: 1 }), 'AGUARDANDO_APROVACAO', { valorOrcado: 1760 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.alerta).toMatch(/diretoria/i);
  });

  it('não avisa de alçada dentro do limite', () => {
    const r = avaliarTransicao(os('DIRECIONADA', { fornecedorId: 1 }), 'AGUARDANDO_APROVACAO', { valorOrcado: 430 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.alerta).toBeUndefined();
  });
});

describe('quem pode mover a OS', () => {
  it('fornecedor não aprova o próprio orçamento', () => {
    const r = avaliarTransicao(os('AGUARDANDO_APROVACAO', { valorOrcado: 430 }), 'AUTORIZADA', {}, 'FORNECEDOR');
    expect(r.ok).toBe(false);
  });

  it('funcionário não encerra OS', () => {
    expect(
      avaliarTransicao(os('CONCLUIDA'), 'ENCERRADA', { kmDevolucao: 100, kmAtualVeiculo: 0 }, 'FUNCIONARIO').ok
    ).toBe(false);
  });

  it('funcionário não muda estado de OS em nenhuma etapa', () => {
    expect(avaliarTransicao(os('SOLICITADA'), 'EM_AVALIACAO', {}, 'FUNCIONARIO').ok).toBe(false);
    expect(avaliarTransicao(os('SOLICITADA'), 'CANCELADA', {}, 'FUNCIONARIO').ok).toBe(false);
    expect(avaliarTransicao(os('EM_AVALIACAO'), 'DIRECIONADA', { fornecedorId: 1 }, 'FUNCIONARIO').ok).toBe(false);
  });

  it('fornecedor não cancela, não direciona e não reprova', () => {
    expect(avaliarTransicao(os('AUTORIZADA', { valorOrcado: 430 }), 'CANCELADA', {}, 'FORNECEDOR').ok).toBe(false);
    expect(avaliarTransicao(os('EM_AVALIACAO'), 'DIRECIONADA', { fornecedorId: 1 }, 'FORNECEDOR').ok).toBe(false);
    expect(avaliarTransicao(os('AGUARDANDO_APROVACAO', { valorOrcado: 430 }), 'REPROVADA', {}, 'FORNECEDOR').ok).toBe(false);
  });

  it('a recusa por perfil vem em português e diz o destino', () => {
    const r = avaliarTransicao(os('SOLICITADA'), 'CANCELADA', {}, 'FUNCIONARIO');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toBe('Este perfil não pode mover a OS para cancelada.');
  });

  it('fornecedor pode registrar execução e conclusão', () => {
    expect(avaliarTransicao(os('AUTORIZADA', { valorOrcado: 430 }), 'EM_EXECUCAO', {}, 'FORNECEDOR').ok).toBe(true);
    expect(
      avaliarTransicao(os('EM_EXECUCAO'), 'CONCLUIDA', { valorRealizado: 430, notaFiscal: 'NF 1' }, 'FORNECEDOR').ok
    ).toBe(true);
  });
});

describe('efeito no veículo', () => {
  it('põe em manutenção ao iniciar e devolve ao encerrar', () => {
    expect(efeitoNoVeiculo('EM_EXECUCAO')).toBe('MANUTENCAO');
    expect(efeitoNoVeiculo('ENCERRADA')).toBe('DISPONIVEL');
    expect(efeitoNoVeiculo('CANCELADA')).toBe('DISPONIVEL');
    expect(efeitoNoVeiculo('EM_AVALIACAO')).toBeNull();
  });
});

describe('bloqueio do veículo por item crítico', () => {
  const comum = { bloqueia: false, tipo: 'CORRETIVA' as const, numero: 20 };
  const critica = { bloqueia: true, tipo: 'CORRETIVA' as const, numero: 10 };

  it('encerrar a OS do bloqueio libera o veículo', () => {
    expect(statusVeiculoApos('ENCERRADA', critica, [], 'MANUTENCAO')).toBe('DISPONIVEL');
  });

  it('cancelar ou reprovar a OS do bloqueio não libera: o defeito continua', () => {
    expect(statusVeiculoApos('CANCELADA', critica, [], 'BLOQUEADO')).toBeNull();
    expect(statusVeiculoApos('REPROVADA', critica, [], 'BLOQUEADO')).toBeNull();
  });

  it('encerrar outra OS não libera veículo bloqueado por OS crítica aberta', () => {
    const outras = [{ estado: 'EM_AVALIACAO' as const, bloqueia: true, tipo: 'CORRETIVA' as const, numero: 10 }];
    expect(statusVeiculoApos('ENCERRADA', comum, outras, 'BLOQUEADO')).toBeNull();
    expect(statusVeiculoApos('CANCELADA', comum, outras, 'BLOQUEADO')).toBeNull();
  });

  it('com outra OS em execução, o veículo continua em manutenção', () => {
    const outras = [{ estado: 'EM_EXECUCAO' as const, bloqueia: false, tipo: 'CORRETIVA' as const, numero: 10 }];
    expect(statusVeiculoApos('ENCERRADA', comum, outras, 'MANUTENCAO')).toBeNull();
  });

  it('OS crítica já encerrada não segura o bloqueio', () => {
    const outras = [{ estado: 'ENCERRADA' as const, bloqueia: true, tipo: 'CORRETIVA' as const, numero: 10 }];
    expect(statusVeiculoApos('CANCELADA', comum, outras, 'BLOQUEADO')).toBe('DISPONIVEL');
  });

  it('em execução o veículo vai para a oficina, mesmo bloqueado', () => {
    expect(statusVeiculoApos('EM_EXECUCAO', critica, [], 'BLOQUEADO')).toBe('MANUTENCAO');
  });

  describe('OS do bloqueio cancelada ou reprovada', () => {
    const abandonada = (estado: 'CANCELADA' | 'REPROVADA') => [
      { estado, bloqueia: true, tipo: 'CORRETIVA' as const, numero: 10 }
    ];

    it('encerrar uma preventiva depois não libera', () => {
      const preventiva = { bloqueia: false, tipo: 'PREVENTIVA' as const, numero: 20 };
      expect(statusVeiculoApos('ENCERRADA', preventiva, abandonada('CANCELADA'), 'BLOQUEADO')).toBeNull();
      expect(statusVeiculoApos('ENCERRADA', preventiva, abandonada('REPROVADA'), 'MANUTENCAO')).toBe('BLOQUEADO');
    });

    it('encerrar uma corretiva aberta antes do defeito não libera', () => {
      const antiga = { bloqueia: false, tipo: 'CORRETIVA' as const, numero: 5 };
      expect(statusVeiculoApos('ENCERRADA', antiga, abandonada('CANCELADA'), 'BLOQUEADO')).toBeNull();
    });

    it('encerrar uma corretiva aberta depois libera', () => {
      expect(statusVeiculoApos('ENCERRADA', comum, abandonada('CANCELADA'), 'BLOQUEADO')).toBe('DISPONIVEL');
    });

    it('cancelar a corretiva nova não libera', () => {
      expect(statusVeiculoApos('CANCELADA', comum, abandonada('CANCELADA'), 'BLOQUEADO')).toBeNull();
    });
  });

  it('etapas intermediárias não mexem no veículo', () => {
    expect(statusVeiculoApos('AUTORIZADA', critica, [], 'BLOQUEADO')).toBeNull();
  });
});
