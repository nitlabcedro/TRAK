import { describe, expect, it } from 'vitest';
import { avaliarAcesso, caminhoDaUrl, normalizarEmail } from '../acesso.js';
import { registrarTentativa } from '../identificacao.js';
import { entrarGestorSchema } from '../validacao.js';

describe('avaliarAcesso', () => {
  it('deixa entrar, sair e o portal do fornecedor sem sessão', () => {
    for (const url of ['/api/entrar', '/api/sair', '/api/sessao', '/api/identificacao', '/api/identificacao/opcoes', '/api/fornecedor/abc.def']) {
      expect(avaliarAcesso(null, 'POST', url)).toBe('LIVRE');
    }
  });

  it('pede login para o resto da API', () => {
    expect(avaliarAcesso(null, 'GET', '/api/painel')).toBe('NAO_AUTENTICADO');
    expect(avaliarAcesso(null, 'GET', '/api/motorista/situacao')).toBe('NAO_AUTENTICADO');
  });

  it('não confunde /api/fornecedores (do gestor) com o portal do fornecedor', () => {
    expect(avaliarAcesso(null, 'GET', '/api/fornecedores')).toBe('NAO_AUTENTICADO');
    expect(avaliarAcesso('FUNCIONARIO', 'GET', '/api/fornecedores')).toBe('PROIBIDO');
  });

  it('gestor alcança toda a API', () => {
    expect(avaliarAcesso('GESTOR', 'GET', '/api/painel')).toBe('LIVRE');
    expect(avaliarAcesso('GESTOR', 'POST', '/api/os/3/transicao')).toBe('LIVRE');
  });

  it('motorista só alcança o celular dele', () => {
    expect(avaliarAcesso('FUNCIONARIO', 'GET', '/api/motorista/situacao')).toBe('LIVRE');
    expect(avaliarAcesso('FUNCIONARIO', 'POST', '/api/motorista/veiculo')).toBe('LIVRE');
    expect(avaliarAcesso('FUNCIONARIO', 'GET', '/api/checklists/modelo/MOTO')).toBe('LIVRE');
    expect(avaliarAcesso('FUNCIONARIO', 'POST', '/api/checklists')).toBe('LIVRE');
  });

  it('motorista não chega à área do gestor', () => {
    for (const [metodo, url] of [
      ['GET', '/api/painel'],
      ['GET', '/api/checklists'],
      ['POST', '/api/checklists/4/visto'],
      ['GET', '/api/os/12'],
      ['GET', '/api/multas'],
      ['GET', '/api/motoristas'],
      ['POST', '/api/usuarios/3/desbloquear']
    ] as const) {
      expect(avaliarAcesso('FUNCIONARIO', metodo, url)).toBe('PROIBIDO');
    }
  });

  it('ignora query string e barra final', () => {
    expect(caminhoDaUrl('/api/checklists/?x=1')).toBe('/api/checklists');
    expect(avaliarAcesso('FUNCIONARIO', 'POST', '/api/checklists/')).toBe('LIVRE');
    expect(avaliarAcesso('FUNCIONARIO', 'GET', '/api/checklists?semVisto=1')).toBe('PROIBIDO');
  });

  it('não se mete com o que não é API', () => {
    expect(avaliarAcesso(null, 'GET', '/motorista')).toBe('LIVRE');
  });
});

describe('entrada do gestor', () => {
  it('normaliza o e-mail', () => {
    expect(normalizarEmail('  Transportes@LabCedro.com.br ')).toBe('transportes@labcedro.com.br');
    expect(entrarGestorSchema.parse({ email: ' A@B.com ', senha: 'x' }).email).toBe('a@b.com');
  });

  it('recusa e-mail inválido e senha vazia', () => {
    expect(entrarGestorSchema.safeParse({ email: 'nao-e-email', senha: 'x' }).success).toBe(false);
    expect(entrarGestorSchema.safeParse({ email: 'a@b.com', senha: '' }).success).toBe(false);
  });

  it('a mensagem de recusa nomeia e-mail e senha', () => {
    const r = registrarTentativa({ tentativasErradas: 0, bloqueadoAte: null }, false, new Date(), 'E-mail ou senha');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/^E-mail ou senha não conferem\. Restam 4/);
  });
});
