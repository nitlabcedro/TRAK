import { describe, expect, it } from 'vitest';
import {
  BLOQUEIO_MINUTOS,
  MAX_TENTATIVAS,
  TAMANHO_MINIMO_SENHA,
  avaliarRedefinicaoSenha,
  cpfValido,
  identificacaoBloqueada,
  mascararCpf,
  podeEscolherVeiculo,
  problemaNaSenha,
  registrarTentativa,
  veiculosParaMotorista,
  type EstadoTentativas
} from '../identificacao.js';
import {
  cadastrarMotoristaSchema,
  escolherVeiculoSchema,
  identificarMotoristaSchema,
  redefinirSenhaSchema
} from '../validacao.js';

const AGORA = new Date('2026-12-18T10:00:00');
const limpo: EstadoTentativas = { tentativasErradas: 0, bloqueadoAte: null };

describe('CPF', () => {
  it('aceita CPF com dígitos verificadores corretos, com ou sem pontuação', () => {
    expect(cpfValido('12345678909')).toBe(true);
    expect(cpfValido('123.456.789-09')).toBe(true);
  });

  it('recusa verificador errado, tamanho errado e dígitos repetidos', () => {
    for (const ruim of ['12345678900', '1234567890', '11111111111', '']) {
      expect(cpfValido(ruim)).toBe(false);
    }
  });

  it('mascara o meio do CPF nas listagens', () => {
    expect(mascararCpf('12345678909')).toBe('123.***.***-09');
    expect(mascararCpf(null)).toBe('—');
  });
});

describe('senha', () => {
  it('a senha padrão serve', () => {
    expect(problemaNaSenha('labc3dro')).toBeNull();
  });

  it(`exige pelo menos ${TAMANHO_MINIMO_SENHA} caracteres e não aceita só espaços`, () => {
    expect(problemaNaSenha('abc12')).toMatch(/pelo menos 6/);
    expect(problemaNaSenha('abc123')).toBeNull();
    expect(problemaNaSenha('      ')).toBe('Informe a nova senha.');
    expect(problemaNaSenha('')).toBe('Informe a nova senha.');
  });

  it('espaço conta como caractere, sem aparar', () => {
    expect(problemaNaSenha(' abc12')).toBeNull();
  });

  it('recusa senha longa demais', () => {
    expect(problemaNaSenha('x'.repeat(201))).toMatch(/no máximo 200/);
  });
});

describe('redefinição de senha pelo gestor', () => {
  const motorista = { papel: 'FUNCIONARIO' as const, ativo: true };

  it('redefine a senha de um motorista ativo', () => {
    expect(avaliarRedefinicaoSenha(motorista, 'nova-senha')).toEqual({ ok: true });
  });

  it('não redefine a senha do administrador', () => {
    const r = avaliarRedefinicaoSenha({ papel: 'GESTOR', ativo: true }, 'nova-senha');
    expect(r).toEqual({ ok: false, motivo: 'A senha do administrador não é redefinida por aqui.' });
  });

  it('não redefine a de usuário inativo', () => {
    expect(avaliarRedefinicaoSenha({ ...motorista, ativo: false }, 'nova-senha').ok).toBe(false);
  });

  it('recusa senha curta, com o motivo', () => {
    const r = avaliarRedefinicaoSenha(motorista, '123');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/pelo menos 6/);
  });
});

describe('tentativas de identificação', () => {
  it('acerto zera a contagem', () => {
    const r = registrarTentativa({ tentativasErradas: 3, bloqueadoAte: null }, true, AGORA);
    expect(r).toEqual({ ok: true, proximo: limpo });
  });

  it('erro conta a tentativa e diz quantas restam', () => {
    const r = registrarTentativa(limpo, false, AGORA);
    expect(r.ok).toBe(false);
    expect(r.proximo.tentativasErradas).toBe(1);
    if (!r.ok) expect(r.motivo).toBe(`Nome ou senha não conferem. Restam ${MAX_TENTATIVAS - 1} tentativas antes do bloqueio.`);
  });

  it('bloqueia na última tentativa errada', () => {
    const r = registrarTentativa({ tentativasErradas: MAX_TENTATIVAS - 1, bloqueadoAte: null }, false, AGORA);
    expect(r.ok).toBe(false);
    expect(r.proximo.bloqueadoAte?.getTime()).toBe(AGORA.getTime() + BLOQUEIO_MINUTOS * 60_000);
    expect(identificacaoBloqueada(r.proximo, AGORA)).toBe(true);
  });

  it('bloqueado, recusa até os dígitos certos', () => {
    const bloqueado = { tentativasErradas: 5, bloqueadoAte: new Date(AGORA.getTime() + 60_000) };
    const r = registrarTentativa(bloqueado, true, AGORA);
    expect(r.ok).toBe(false);
    expect(r.proximo).toBe(bloqueado);
  });

  it('bloqueio expirado volta a aceitar e recomeça a contagem', () => {
    const expirado = { tentativasErradas: 5, bloqueadoAte: new Date(AGORA.getTime() - 1) };
    expect(identificacaoBloqueada(expirado, AGORA)).toBe(false);
    expect(registrarTentativa(expirado, false, AGORA).proximo.tentativasErradas).toBe(1);
    expect(registrarTentativa(expirado, true, AGORA).ok).toBe(true);
  });
});

describe('escolha do veículo', () => {
  const veiculos = [
    { id: 1, status: 'DISPONIVEL' as const },
    { id: 2, status: 'DISPONIVEL' as const },
    { id: 3, status: 'BLOQUEADO' as const },
    { id: 4, status: 'MANUTENCAO' as const },
    { id: 5, status: 'DISPONIVEL' as const }
  ];

  it('lista só os disponíveis que ninguém tirou', () => {
    const r = veiculosParaMotorista(veiculos, [{ veiculoId: 2, motoristaId: 99 }], 7);
    expect(r.disponiveis.map(v => v.id)).toEqual([1, 5]);
    expect(r.emPosse).toEqual([]);
  });

  it('o veículo que o próprio motorista tirou vem à parte, para devolver', () => {
    const r = veiculosParaMotorista(veiculos, [{ veiculoId: 5, motoristaId: 7 }], 7);
    expect(r.emPosse.map(v => v.id)).toEqual([5]);
    expect(r.disponiveis.map(v => v.id)).toEqual([1, 2]);
  });

  it('em posse aparece mesmo se ficou bloqueado na rua', () => {
    const r = veiculosParaMotorista(veiculos, [{ veiculoId: 3, motoristaId: 7 }], 7);
    expect(r.emPosse.map(v => v.id)).toEqual([3]);
  });

  it('não deixa escolher veículo fora das duas listas', () => {
    const opcoes = veiculosParaMotorista(veiculos, [{ veiculoId: 2, motoristaId: 99 }], 7);
    expect(podeEscolherVeiculo(1, opcoes)).toBe(true);
    expect(podeEscolherVeiculo(2, opcoes)).toBe(false); // na rua com outro
    expect(podeEscolherVeiculo(3, opcoes)).toBe(false); // bloqueado
  });
});

describe('formulários', () => {
  it('a identificação pede usuário e senha, sem veículo', () => {
    expect(identificarMotoristaSchema.safeParse({ usuarioId: 2, senha: 'labc3dro' }).success).toBe(true);
    expect(identificarMotoristaSchema.safeParse({ usuarioId: 2, senha: '' }).success).toBe(false);
    expect(identificarMotoristaSchema.safeParse({ usuarioId: 2, cpfInicio: '123' }).success).toBe(false);
  });

  it('a redefinição usa a mesma regra de senha, com a mensagem dela', () => {
    expect(redefinirSenhaSchema.safeParse({ senha: 'nova-senha' }).success).toBe(true);
    const curta = redefinirSenhaSchema.safeParse({ senha: '123' });
    expect(curta.success).toBe(false);
    if (!curta.success) expect(curta.error.issues[0]?.message).toMatch(/pelo menos 6/);
  });

  it('a escolha do veículo é um passo à parte', () => {
    expect(escolherVeiculoSchema.safeParse({ veiculoId: 4 }).success).toBe(true);
    expect(escolherVeiculoSchema.safeParse({}).success).toBe(false);
  });

  it('o cadastro exige CPF válido e o guarda só com dígitos', () => {
    const base = { nome: 'Ana Souza', matricula: '2001', cnh: '01234567890', cnhValidade: '2028-01-01', setor: 'Logística' };
    const ok = cadastrarMotoristaSchema.safeParse({ ...base, cpf: '123.456.789-09' });
    expect(ok.success && ok.data.cpf).toBe('12345678909');
    expect(cadastrarMotoristaSchema.safeParse({ ...base, cpf: '123.456.789-00' }).success).toBe(false);
  });
});
