import { describe, expect, it } from 'vitest';
import {
  avaliarAtivacaoFornecedor,
  indicadoresFornecedor,
  linkEnvioFornecedor,
  mensagemEnvioLink,
  telefoneWhatsApp,
  type OSDoFornecedor
} from '../fornecedores.js';
import type { EstadoOS } from '../dominio.js';
import { fornecedorSchema } from '../validacao.js';

describe('telefone para o WhatsApp', () => {
  it('põe o 55 no número com DDD, aceitando máscara', () => {
    expect(telefoneWhatsApp('(98) 99000-2208')).toBe('5598990002208');
    expect(telefoneWhatsApp('98 3221-0000')).toBe('559832210000');
  });

  it('mantém quem já veio com o 55 e tira o zero do DDD', () => {
    expect(telefoneWhatsApp('+55 98 99000-2208')).toBe('5598990002208');
    expect(telefoneWhatsApp('0 98 99000-2208')).toBe('5598990002208');
  });

  it('recusa número sem DDD ou estranho', () => {
    expect(telefoneWhatsApp('99000-2208')).toBeNull();
    expect(telefoneWhatsApp('123')).toBeNull();
  });
});

describe('envio do link da OS', () => {
  const mensagem = mensagemEnvioLink({
    fornecedor: 'Moto Center Anil',
    numeroOS: 42,
    placa: 'KPD-5F71',
    modelo: 'Honda Biz 125',
    descricao: 'Troca da pastilha de freio',
    link: 'https://trak.exemplo/fornecedor/abc',
    expiraEm: new Date('2026-12-28T15:00:00Z')
  });

  it('a mensagem leva OS, veículo, link e validade', () => {
    expect(mensagem.assunto).toBe('OS 42 · KPD-5F71 — Setor Transportes Cedro');
    expect(mensagem.texto).toContain('Olá, Moto Center Anil!');
    expect(mensagem.texto).toContain('Honda Biz 125 (KPD-5F71) — Troca da pastilha de freio');
    expect(mensagem.texto).toContain('https://trak.exemplo/fornecedor/abc');
    expect(mensagem.texto).toContain('28/12/2026');
  });

  it('WhatsApp abre a conversa com o texto pronto', () => {
    const url = linkEnvioFornecedor('WHATSAPP', '(98) 98000-4471', mensagem);
    expect(url).toMatch(/^https:\/\/wa\.me\/5598980004471\?text=/);
    expect(decodeURIComponent(url!.split('text=')[1]!)).toBe(mensagem.texto);
  });

  it('e-mail abre o rascunho com assunto e corpo', () => {
    const url = linkEnvioFornecedor('EMAIL', ' os@saocristovao.com.br ', mensagem)!;
    expect(url.startsWith('mailto:os@saocristovao.com.br?subject=')).toBe(true);
    const params = new URLSearchParams(url.split('?')[1]);
    expect(params.get('subject')).toBe(mensagem.assunto);
    expect(params.get('body')).toBe(mensagem.texto);
  });

  it('contato que não serve para o canal não gera link', () => {
    expect(linkEnvioFornecedor('WHATSAPP', '4471', mensagem)).toBeNull();
    expect(linkEnvioFornecedor('EMAIL', 'oficina sem arroba', mensagem)).toBeNull();
  });
});

describe('desempenho do fornecedor', () => {
  const os = (
    estado: EstadoOS,
    valorOrcado: number | null,
    valorRealizado: number | null,
    direcionadaEm: string | null = null,
    concluidaEm: string | null = null
  ): OSDoFornecedor => ({
    estado,
    valorOrcado,
    valorRealizado,
    direcionadaEm: direcionadaEm ? new Date(direcionadaEm) : null,
    concluidaEm: concluidaEm ? new Date(concluidaEm) : null
  });

  it('sem OS, tudo zerado ou vazio', () => {
    expect(indicadoresFornecedor([])).toEqual({
      total: 0,
      emAndamento: 0,
      encerradas: 0,
      custoRealizado: 0,
      ticketMedio: null,
      diasMediosAteConclusao: null,
      orcadoVsRealizado: null
    });
  });

  it('custo só de OS encerrada com valor realizado; orçado nunca entra', () => {
    const r = indicadoresFornecedor([
      os('ENCERRADA', 500, 480),
      os('ENCERRADA', 1000, 1100),
      os('CONCLUIDA', 900, 900),
      os('AUTORIZADA', 2000, null),
      os('CANCELADA', 300, null)
    ]);
    expect(r.total).toBe(5);
    expect(r.encerradas).toBe(2);
    expect(r.custoRealizado).toBe(1580);
    expect(r.ticketMedio).toBe(790);
  });

  it('em andamento é o que está com a oficina, da direcionada à concluída', () => {
    const r = indicadoresFornecedor([
      os('DIRECIONADA', null, null),
      os('AGUARDANDO_APROVACAO', 100, null),
      os('EM_EXECUCAO', 100, null),
      os('CONCLUIDA', 100, 100),
      os('ENCERRADA', 100, 100),
      os('REPROVADA', 100, null),
      os('SOLICITADA', null, null)
    ]);
    expect(r.emAndamento).toBe(4);
  });

  it('prazo médio vai do direcionamento à conclusão', () => {
    const r = indicadoresFornecedor([
      os('ENCERRADA', 100, 100, '2026-03-01T10:00:00Z', '2026-03-04T10:00:00Z'),
      os('CONCLUIDA', 100, 100, '2026-04-01T10:00:00Z', '2026-04-03T22:00:00Z'),
      os('EM_EXECUCAO', 100, null, '2026-05-01T10:00:00Z', null)
    ]);
    expect(r.diasMediosAteConclusao).toBe(2.8);
  });

  it('orçado × realizado compara só encerradas com os dois valores', () => {
    const r = indicadoresFornecedor([
      os('ENCERRADA', 1000, 1100),
      os('ENCERRADA', 1000, 1000),
      os('ENCERRADA', null, 700),
      os('CONCLUIDA', 5000, 5000)
    ]);
    expect(r.orcadoVsRealizado).toEqual({ orcado: 2000, realizado: 2100, diferenca: 100, percentual: 5 });
    expect(r.custoRealizado).toBe(2800);
  });
});

describe('ativar e desativar fornecedor', () => {
  it('desativa quando não há OS em andamento', () => {
    expect(avaliarAtivacaoFornecedor(false, 0)).toEqual({ ok: true });
  });

  it('não desativa oficina com OS em andamento', () => {
    const r = avaliarAtivacaoFornecedor(false, 2);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.motivo).toContain('2 OS em andamento');
    expect(avaliarAtivacaoFornecedor(false, 1)).toMatchObject({ ok: false, motivo: expect.stringContaining('1 OS em andamento') });
  });

  it('reativar é sempre livre', () => {
    expect(avaliarAtivacaoFornecedor(true, 3)).toEqual({ ok: true });
  });
});

describe('cadastro e edição do fornecedor', () => {
  it('WhatsApp precisa de DDD; e-mail precisa ser e-mail', () => {
    expect(fornecedorSchema.safeParse({ nome: 'Oficina', especialidade: 'Motos', canal: 'WHATSAPP', contato: '98000-4471' }).success).toBe(false);
    expect(fornecedorSchema.safeParse({ nome: 'Oficina', especialidade: 'Motos', canal: 'WHATSAPP', contato: '(98) 98000-4471' }).success).toBe(true);
    expect(fornecedorSchema.safeParse({ nome: 'Oficina', especialidade: 'Motos', canal: 'EMAIL', contato: 'oficina.com' }).success).toBe(false);
  });
});
