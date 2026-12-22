/**
 * Schemas Zod — o mesmo objeto valida o formulário no navegador e o corpo da
 * requisição no servidor. Mudou aqui, mudou nos dois lados.
 */

import { z } from 'zod';
import { ESTADOS_OS, GRAVIDADES_MULTA, NIVEIS_COMBUSTIVEL, TIPOS_AVARIA, diasAte } from './dominio.js';
import { TAMANHO_MAXIMO_SENHA, cpfValido, normalizarCpf, problemaNaSenha } from './identificacao.js';
import { telefoneWhatsApp } from './fornecedores.js';

export const placaSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}-?\d[A-Z0-9]\d{2}$/, 'Placa inválida (use o formato ABC-1D23 ou ABC-1234).');

export const tipoVeiculoSchema = z.enum(['CARRO', 'MOTO']);
export const estadoOSSchema = z.enum(ESTADOS_OS);
export const gravidadeSchema = z.enum(GRAVIDADES_MULTA);

export const veiculoSchema = z.object({
  placa: placaSchema,
  tipo: tipoVeiculoSchema,
  modelo: z.string().trim().min(2),
  ano: z.number().int().min(1990).max(new Date().getFullYear() + 1),
  km: z.number().int().min(0),
  ultimaPreventivaKm: z.number().int().min(0),
  intervaloKm: z.number().int().min(1000),
  ultimaPreventivaEm: z.coerce.date().optional().nullable(),
  /** Preventiva por tempo; vazio quando o plano é só por quilometragem. */
  intervaloMeses: z.number().int().min(1).max(36).optional().nullable()
});

export const respostaChecklistSchema = z.object({
  itemId: z.number().int().positive(),
  resposta: z.enum(['OK', 'NAO_CONFORME', 'NAO_APLICA']),
  observacao: z.string().trim().max(500).optional().nullable(),
  fotoUrl: z.string().url().optional().nullable()
});

export const enviarChecklistSchema = z.object({
  veiculoId: z.number().int().positive(),
  modeloId: z.number().int().positive(),
  momento: z.enum(['SAIDA', 'RETORNO']),
  km: z.number().int().min(0, 'O hodômetro é obrigatório.'),
  nivelCombustivel: z.enum(NIVEIS_COMBUSTIVEL, { errorMap: () => ({ message: 'Marque o nível de combustível.' }) }),
  respostas: z.array(respostaChecklistSchema).min(1),
  /** Regiões tocadas no desenho; a região é conferida contra o tipo do veículo em `avaliarChecklist`. */
  avarias: z
    .array(
      z.object({
        regiao: z.string().trim().min(1).max(40),
        tipo: z.enum(TIPOS_AVARIA),
        observacao: z.string().trim().max(300).optional().nullable()
      })
    )
    .max(20)
    .default([]),
  observacoes: z.string().trim().max(1000).optional().nullable()
});
export type EnviarChecklist = z.infer<typeof enviarChecklistSchema>;

export const itemOrcamentoSchema = z.object({
  descricao: z.string().trim().min(2),
  quantidade: z.number().int().positive().default(1),
  valorUnitario: z.number().positive()
});

export const enviarOrcamentoSchema = z.object({
  itens: z.array(itemOrcamentoSchema).min(1, 'Informe ao menos um item.'),
  prazoDias: z.number().int().min(0).max(365).optional(),
  observacao: z.string().trim().max(1000).optional()
});
export type EnviarOrcamento = z.infer<typeof enviarOrcamentoSchema>;

export const transicaoOSSchema = z.object({
  destino: estadoOSSchema,
  fornecedorId: z.number().int().positive().optional().nullable(),
  valorOrcado: z.number().positive().optional().nullable(),
  valorRealizado: z.number().positive().optional().nullable(),
  notaFiscal: z.string().trim().min(1).optional().nullable(),
  kmDevolucao: z.number().int().min(0).optional().nullable(),
  observacao: z.string().trim().max(1000).optional()
});
export type TransicaoOS = z.infer<typeof transicaoOSSchema>;

export const abrirOSSchema = z.object({
  veiculoId: z.number().int().positive(),
  tipo: z.enum(['PREVENTIVA', 'CORRETIVA']),
  descricao: z.string().trim().min(5),
  origem: z.string().trim().min(2).default('Abertura manual')
});

export const registrarMultaSchema = z
  .object({
    ait: z.string().trim().min(3),
    veiculoId: z.number().int().positive(),
    gravidade: gravidadeSchema,
    valor: z.number().positive(),
    local: z.string().trim().min(2),
    /** Com a hora: é ela que diz quem estava com o veículo. */
    cometidaEm: z.coerce
      .date({ errorMap: () => ({ message: 'Informe a data e a hora da infração.' }) })
      .refine(d => d.getTime() <= Date.now(), 'A infração não pode estar no futuro.'),
    recebidaEm: z.coerce.date(),
    /** Digitado da notificação: o prazo varia por órgão autuador. */
    // coerce transforma ausente em data inválida: a mensagem precisa cobrir os dois casos.
    prazoIndicacao: z.coerce.date({
      errorMap: () => ({ message: 'Informe o prazo de indicação impresso na notificação.' })
    })
  })
  .superRefine((m, ctx) => {
    // Por dia: do recebimento e do prazo só se conhece a data.
    if (diasAte(m.cometidaEm, m.recebidaEm) < 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['recebidaEm'],
        message: 'A notificação não pode ter sido recebida antes da infração.'
      });
    }
    if (diasAte(m.recebidaEm, m.prazoIndicacao) < 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['prazoIndicacao'],
        message: 'O prazo de indicação não pode ser anterior ao recebimento da notificação.'
      });
    }
  });
export type RegistrarMulta = z.infer<typeof registrarMultaSchema>;

export const indicarCondutorSchema = z.object({
  motoristaId: z.number().int().positive(),
  justificativa: z.string().trim().max(500).optional()
});

export const definirResponsavelSchema = z.object({
  responsavel: z.enum(['EMPRESA', 'MOTORISTA'])
});

/* ------------------------------------------------ identificação do motorista */

/** CPF completo no cadastro: guardado só com dígitos. */
export const cpfSchema = z
  .string()
  .trim()
  .transform(normalizarCpf)
  .refine(cpfValido, 'CPF inválido: confira os 11 dígitos.');

/**
 * O motorista não tem e-mail: escolhe o nome numa lista e confirma com a senha
 * (todos começam com a padrão). O veículo é escolhido depois, entre os disponíveis.
 */
export const identificarMotoristaSchema = z.object({
  usuarioId: z.number().int().positive(),
  senha: z.string().min(1, 'Informe a senha.').max(TAMANHO_MAXIMO_SENHA)
});

/** O gestor digita a nova senha de um usuário. Não é aparada: espaço também é caractere. */
export const redefinirSenhaSchema = z.object({
  senha: z.string().superRefine((senha, ctx) => {
    const problema = problemaNaSenha(senha);
    if (problema) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problema });
  })
});
export type IdentificarMotorista = z.infer<typeof identificarMotoristaSchema>;

export const escolherVeiculoSchema = z.object({ veiculoId: z.number().int().positive() });

/** Entrada do gestor. A senha não é aparada: espaço também é caractere. */
export const entrarGestorSchema = z.object({
  email: z.string().trim().toLowerCase().email('Informe um e-mail válido.'),
  senha: z.string().min(1, 'Informe a senha.').max(200)
});

/* ------------------------------------------------------------- cadastros */

export const cadastrarMotoristaSchema = z.object({
  nome: z.string().trim().min(3, 'Informe o nome completo.'),
  matricula: z.string().trim().min(1, 'Informe a matrícula.'),
  cnh: z.string().trim().regex(/^\d{11}$/, 'A CNH tem 11 dígitos.'),
  cnhValidade: z.coerce.date({ errorMap: () => ({ message: 'Informe a validade da CNH.' }) }),
  setor: z.string().trim().min(2, 'Informe o setor.'),
  cpf: cpfSchema
});
export type CadastrarMotorista = z.infer<typeof cadastrarMotoristaSchema>;

export const fornecedorSchema = z
  .object({
    nome: z.string().trim().min(2, 'Informe o nome da oficina.'),
    especialidade: z.string().trim().min(2, 'Informe a especialidade.'),
    /** Oficina pequena costuma trabalhar por WhatsApp, não por e-mail. */
    canal: z.enum(['EMAIL', 'WHATSAPP']),
    contato: z.string().trim().min(5, 'Informe o contato.')
  })
  .superRefine((f, ctx) => {
    const ok =
      f.canal === 'EMAIL'
        ? z.string().email().safeParse(f.contato).success
        : // O mesmo critério que monta o link do WhatsApp: cadastrou, dá para enviar.
          telefoneWhatsApp(f.contato) !== null;
    if (!ok) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['contato'],
        message: f.canal === 'EMAIL' ? 'E-mail inválido.' : 'Telefone com DDD inválido.'
      });
    }
  });
export type CadastrarFornecedor = z.infer<typeof fornecedorSchema>;

/** Ativar ou desativar uma oficina; a regra está em avaliarAtivacaoFornecedor. */
export const ativarFornecedorSchema = z.object({ ativo: z.boolean({ required_error: 'Informe se o fornecedor fica ativo.' }) });

export const concluirOSFornecedorSchema = z.object({
  valorRealizado: z.number().positive('O valor realizado precisa ser maior que zero.'),
  notaFiscal: z.string().trim().min(1, 'Informe o número da nota fiscal.')
});
