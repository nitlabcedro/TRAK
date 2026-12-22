import { describe, expect, it } from 'vitest';
import { avaliarAcaoMulta, multasComPrazoPerdido, prazoIndicacaoVencido, sugerirCondutor } from '../multas.js';
import { sugerirPrazoIndicacao } from '../dominio.js';
import type { EstadoMulta, PosseVeiculo } from '../dominio.js';
import { registrarMultaSchema } from '../validacao.js';

const HOJE = new Date('2026-12-17T10:00:00');

const multa = (estado: EstadoMulta, prazo: string, motoristaId: number | null = null, id = 1) => ({
  id,
  estado,
  motoristaId,
  prazoIndicacao: new Date(`${prazo}T12:00:00`)
});

describe('prazo de indicação do condutor', () => {
  it('ainda dá para indicar no próprio dia do prazo', () => {
    expect(prazoIndicacaoVencido(multa('NOVA', '2026-12-17'), HOJE)).toBe(false);
  });

  it('vence no dia seguinte ao prazo', () => {
    expect(prazoIndicacaoVencido(multa('NOVA', '2026-12-16'), HOJE)).toBe(true);
  });

  it('multa com condutor indicado não perde prazo', () => {
    expect(prazoIndicacaoVencido(multa('INDICADA', '2026-12-01', 3), HOJE)).toBe(false);
  });

  it('a rotina diária só marca as vencidas que ainda esperam indicação', () => {
    const lista = [
      multa('NOVA', '2026-12-10', null, 1),
      multa('NOTIFICADA', '2026-12-16', null, 2),
      multa('NOVA', '2026-12-17', null, 3),
      multa('INDICADA', '2026-12-01', 4, 4),
      multa('PRAZO_PERDIDO', '2026-11-01', null, 5)
    ];
    expect(multasComPrazoPerdido(lista, HOJE)).toEqual([1, 2]);
  });

  it('30 dias é só a sugestão de preenchimento', () => {
    expect(sugerirPrazoIndicacao(new Date('2026-12-01T12:00:00')).getDate()).toBe(31);
  });
});

describe('ações sobre a multa', () => {
  it('indica o condutor dentro do prazo e passa o valor ao motorista', () => {
    const r = avaliarAcaoMulta(multa('NOVA', '2026-12-20'), { tipo: 'INDICAR', motoristaId: 2 }, HOJE);
    expect(r).toEqual({ ok: true, estado: 'INDICADA', responsavel: 'MOTORISTA' });
  });

  it('recusa indicar com prazo vencido e pede para gravar o prazo perdido', () => {
    const r = avaliarAcaoMulta(multa('NOVA', '2026-12-10'), { tipo: 'INDICAR', motoristaId: 2 }, HOJE);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.marcarPrazoPerdido).toBe(true);
      expect(r.motivo).toMatch(/pontuação ficou com a empresa/);
    }
  });

  it('recusa indicar numa multa já marcada como prazo perdido', () => {
    const r = avaliarAcaoMulta(multa('PRAZO_PERDIDO', '2026-12-10'), { tipo: 'INDICAR', motoristaId: 2 }, HOJE);
    expect(r.ok).toBe(false);
  });

  it('não emite boleto com o prazo de indicação ainda correndo', () => {
    const r = avaliarAcaoMulta(multa('NOVA', '2026-12-20'), { tipo: 'EMITIR_BOLETO' }, HOJE);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/Indique o condutor/);
  });

  it('emite boleto depois da indicação ou do prazo perdido', () => {
    expect(avaliarAcaoMulta(multa('INDICADA', '2026-12-20', 2), { tipo: 'EMITIR_BOLETO' }, HOJE)).toEqual({
      ok: true,
      estado: 'BOLETO_EMITIDO'
    });
    expect(avaliarAcaoMulta(multa('PRAZO_PERDIDO', '2026-12-10'), { tipo: 'EMITIR_BOLETO' }, HOJE).ok).toBe(true);
  });

  it('não registra pagamento sem boleto emitido', () => {
    expect(avaliarAcaoMulta(multa('INDICADA', '2026-12-20', 2), { tipo: 'REGISTRAR_PAGAMENTO' }, HOJE).ok).toBe(false);
    expect(avaliarAcaoMulta(multa('BOLETO_EMITIDO', '2026-12-20', 2), { tipo: 'REGISTRAR_PAGAMENTO' }, HOJE)).toEqual({
      ok: true,
      estado: 'PAGA'
    });
  });

  it('nada acontece com multa paga ou arquivada', () => {
    for (const estado of ['PAGA', 'ARQUIVADA'] as const) {
      expect(avaliarAcaoMulta(multa(estado, '2026-12-20', 2), { tipo: 'RECORRER' }, HOJE).ok).toBe(false);
    }
  });

  it('recurso não suspende o prazo de indicação', () => {
    expect(avaliarAcaoMulta(multa('NOVA', '2026-12-20'), { tipo: 'RECORRER' }, HOJE).ok).toBe(false);
    expect(avaliarAcaoMulta(multa('INDICADA', '2026-12-20', 2), { tipo: 'RECORRER' }, HOJE).ok).toBe(true);
  });

  it('recurso deferido arquiva; indeferido volta para o boleto', () => {
    const emRecurso = multa('EM_RECURSO', '2026-12-20', 2);
    expect(avaliarAcaoMulta(emRecurso, { tipo: 'RECURSO_DEFERIDO' }, HOJE)).toEqual({ ok: true, estado: 'ARQUIVADA' });
    expect(avaliarAcaoMulta(emRecurso, { tipo: 'RECURSO_INDEFERIDO' }, HOJE)).toEqual({ ok: true, estado: 'BOLETO_EMITIDO' });
    expect(avaliarAcaoMulta(multa('INDICADA', '2026-12-20', 2), { tipo: 'RECURSO_DEFERIDO' }, HOJE).ok).toBe(false);
  });

  it('sem condutor indicado, o valor só pode ficar com a empresa', () => {
    const semCondutor = multa('PRAZO_PERDIDO', '2026-12-10');
    expect(avaliarAcaoMulta(semCondutor, { tipo: 'DEFINIR_RESPONSAVEL', responsavel: 'MOTORISTA' }, HOJE).ok).toBe(false);
    expect(avaliarAcaoMulta(semCondutor, { tipo: 'DEFINIR_RESPONSAVEL', responsavel: 'EMPRESA' }, HOJE)).toEqual({
      ok: true,
      estado: 'PRAZO_PERDIDO',
      responsavel: 'EMPRESA'
    });
  });
});

describe('condutor provável pela posse do veículo', () => {
  const posse = (motoristaId: number, inicio: string, fim: string | null): PosseVeiculo => ({
    motoristaId,
    inicioEm: new Date(inicio),
    fimEm: fim ? new Date(fim) : null
  });
  const posses = [
    posse(1, '2026-11-03T07:00:00', '2026-11-03T18:00:00'),
    posse(2, '2026-11-04T07:30:00', '2026-11-04T17:00:00'),
    posse(3, '2026-11-05T08:00:00', null)
  ];

  it('sugere quem estava com o veículo na hora da infração', () => {
    expect(sugerirCondutor(posses, new Date('2026-11-04T10:15:00'))?.motoristaId).toBe(2);
  });

  it('posse ainda aberta cobre a infração', () => {
    expect(sugerirCondutor(posses, new Date('2026-11-09T09:00:00'))?.motoristaId).toBe(3);
  });

  it('não sugere ninguém fora de qualquer posse', () => {
    expect(sugerirCondutor(posses, new Date('2026-11-03T22:00:00'))).toBeNull();
  });

  it('com posses sobrepostas, vale a mais recente', () => {
    const esquecida = [posse(1, '2026-11-01T07:00:00', null), posse(2, '2026-11-04T07:00:00', null)];
    expect(sugerirCondutor(esquecida, new Date('2026-11-04T12:00:00'))?.motoristaId).toBe(2);
  });
});

describe('cadastro da multa', () => {
  const base = {
    ait: 'SP-1234567',
    veiculoId: 1,
    gravidade: 'MEDIA' as const,
    valor: 130.16,
    local: 'Av. Brasil, 1000',
    cometidaEm: '2026-11-01',
    recebidaEm: '2026-11-10'
  };

  it('exige o prazo digitado da notificação, com mensagem em português', () => {
    const r = registrarMultaSchema.safeParse(base);
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.flatten().fieldErrors.prazoIndicacao).toEqual([
        'Informe o prazo de indicação impresso na notificação.'
      ]);
    }
    expect(registrarMultaSchema.safeParse({ ...base, prazoIndicacao: '2026-12-05' }).success).toBe(true);
  });

  it('recusa prazo anterior ao recebimento', () => {
    const r = registrarMultaSchema.safeParse({ ...base, prazoIndicacao: '2026-11-05' });
    expect(r.success).toBe(false);
  });

  it('recusa recebimento anterior à infração', () => {
    const r = registrarMultaSchema.safeParse({ ...base, recebidaEm: '2026-10-01', prazoIndicacao: '2026-12-05' });
    expect(r.success).toBe(false);
  });

  it('aceita infração à tarde notificada no mesmo dia (o recebimento só tem a data)', () => {
    const r = registrarMultaSchema.safeParse({
      ...base,
      cometidaEm: '2026-11-10T15:40:00',
      recebidaEm: '2026-11-10T12:00:00',
      prazoIndicacao: '2026-12-05T12:00:00'
    });
    expect(r.success).toBe(true);
  });

  it('exige data e hora da infração, e não aceita o futuro', () => {
    const erros = (cometidaEm: unknown) => {
      const r = registrarMultaSchema.safeParse({ ...base, cometidaEm, recebidaEm: '2099-01-10', prazoIndicacao: '2099-02-10' });
      return r.success ? undefined : r.error.flatten().fieldErrors.cometidaEm;
    };
    expect(erros(undefined)).toEqual(['Informe a data e a hora da infração.']);
    expect(erros('2099-01-01T10:00:00')).toEqual(['A infração não pode estar no futuro.']);
  });
});
