/**
 * Infrações de trânsito.
 *
 * O prazo de indicação do condutor é o gargalo do processo. Ele é digitado da
 * notificação no cadastro, e toda mudança de estado passa por
 * `avaliarAcaoMulta`, de src/shared/multas.ts — nenhuma rota escreve `estado`
 * sem ela.
 */

import type { FastifyInstance, FastifyReply } from 'fastify';
import { prisma } from '../prisma.js';
import { paraMulta } from '../mapeadores.js';
import { exigirGestor } from '../sessao.js';
import {
  definirResponsavelSchema,
  indicarCondutorSchema,
  registrarMultaSchema
} from '../../shared/validacao.js';
import { sugerirPrazoIndicacao } from '../../shared/dominio.js';
import { type AcaoMulta, avaliarAcaoMulta, sugerirCondutor } from '../../shared/multas.js';
import { varrerPrazos } from '../servicos/prazos.js';

const INCLUDE = {
  veiculo: { select: { placa: true, modelo: true } },
  motorista: { include: { usuario: { select: { nome: true } } } }
} as const;

/** Data em que cada ação fica registrada na multa. */
const CARIMBO: Partial<Record<AcaoMulta['tipo'], 'indicadaEm' | 'boletoEm' | 'pagaEm' | 'recursoEm'>> = {
  INDICAR: 'indicadaEm',
  EMITIR_BOLETO: 'boletoEm',
  RECURSO_INDEFERIDO: 'boletoEm',
  REGISTRAR_PAGAMENTO: 'pagaEm',
  RECORRER: 'recursoEm'
};

async function aplicarAcao(
  id: number,
  acao: AcaoMulta,
  reply: FastifyReply,
  extra: { observacao?: string } = {}
) {
  const linha = await prisma.multa.findUnique({ where: { id } });
  if (!linha) return reply.code(404).send({ erro: 'Multa não encontrada.' });

  const hoje = new Date();
  const veredito = avaliarAcaoMulta(paraMulta(linha), acao, hoje);

  if (!veredito.ok) {
    if (veredito.marcarPrazoPerdido) {
      await prisma.multa.update({ where: { id }, data: { estado: 'PRAZO_PERDIDO', responsavel: 'EMPRESA' } });
    }
    return reply.code(409).send({ erro: veredito.motivo });
  }

  const carimbo = CARIMBO[acao.tipo];
  return prisma.multa.update({
    where: { id },
    data: {
      estado: veredito.estado,
      ...(veredito.responsavel ? { responsavel: veredito.responsavel } : {}),
      ...(acao.tipo === 'INDICAR' ? { motoristaId: acao.motoristaId } : {}),
      ...(carimbo ? { [carimbo]: hoje } : {}),
      ...(extra.observacao ? { observacao: extra.observacao } : {})
    },
    include: INCLUDE
  });
}

export async function rotasMultas(app: FastifyInstance) {
  // Multas são assunto do gestor: o motorista não vê nem trata.
  app.addHook('preHandler', async (req, reply) => {
    if (req.url.startsWith('/api/multas')) return exigirGestor(req, reply);
  });

  app.get('/api/multas', async (req) => {
    const { estado, semCondutor } = req.query as Record<string, string | undefined>;
    return prisma.multa.findMany({
      where: {
        ...(estado ? { estado: estado as never } : {}),
        ...(semCondutor === 'true' ? { motoristaId: null, estado: { in: ['NOVA', 'NOTIFICADA'] } } : {})
      },
      include: INCLUDE,
      orderBy: { prazoIndicacao: 'asc' }
    });
  });

  /** Para preencher o formulário: o gestor confere com o que está impresso na notificação. */
  app.get('/api/multas/prazo-sugerido', async (req, reply) => {
    const { recebidaEm } = req.query as { recebidaEm?: string };
    const data = recebidaEm ? new Date(recebidaEm) : null;
    if (!data || Number.isNaN(data.getTime())) return reply.code(400).send({ erro: 'Informe a data de recebimento.' });
    return { prazoIndicacao: sugerirPrazoIndicacao(data) };
  });

  app.post('/api/multas', async (req, reply) => {
    const corpo = registrarMultaSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({ erro: 'Dados inválidos.', detalhes: corpo.error.flatten() });
    }
    const existente = await prisma.multa.findUnique({ where: { ait: corpo.data.ait } });
    if (existente) return reply.code(409).send({ erro: `O AIT ${corpo.data.ait} já está cadastrado.` });

    const multa = await prisma.multa.create({ data: corpo.data, include: INCLUDE });
    return reply.code(201).send(multa);
  });

  /**
   * Sugere quem estava com o veículo na data e hora da infração, a partir da posse
   * registrada pelo check-list. Sugestão, não decisão: quem confirma é o gestor.
   */
  app.get('/api/multas/:id/condutor-provavel', async (req, reply) => {
    const { id } = req.params as { id: string };
    const multa = await prisma.multa.findUnique({ where: { id: Number(id) } });
    if (!multa) return reply.code(404).send({ erro: 'Multa não encontrada.' });

    // Candidatas: posses do veículo que começaram até a infração. O núcleo decide qual vale.
    const posses = await prisma.posseVeiculo.findMany({
      where: { veiculoId: multa.veiculoId, inicioEm: { lte: multa.cometidaEm } },
      orderBy: { inicioEm: 'desc' },
      take: 50
    });
    const posse = sugerirCondutor(posses, multa.cometidaEm);

    if (!posse) {
      return {
        motorista: null,
        aviso: 'Nenhuma posse registrada para este veículo na data e hora da infração. Indique manualmente.'
      };
    }
    const motorista = await prisma.motorista.findUnique({
      where: { id: posse.motoristaId },
      include: { usuario: { select: { nome: true } } }
    });
    return { motorista, inicioEm: posse.inicioEm, fimEm: posse.fimEm };
  });

  app.post('/api/multas/:id/indicar', async (req, reply) => {
    const { id } = req.params as { id: string };
    const corpo = indicarCondutorSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({ erro: 'Dados inválidos.', detalhes: corpo.error.flatten() });
    }
    const motorista = await prisma.motorista.findUnique({ where: { id: corpo.data.motoristaId } });
    if (!motorista) return reply.code(404).send({ erro: 'Motorista não encontrado.' });

    return aplicarAcao(Number(id), { tipo: 'INDICAR', motoristaId: corpo.data.motoristaId }, reply, {
      ...(corpo.data.justificativa ? { observacao: corpo.data.justificativa } : {})
    });
  });

  app.post('/api/multas/:id/boleto', async (req, reply) => {
    const { id } = req.params as { id: string };
    return aplicarAcao(Number(id), { tipo: 'EMITIR_BOLETO' }, reply);
  });

  app.post('/api/multas/:id/pagamento', async (req, reply) => {
    const { id } = req.params as { id: string };
    return aplicarAcao(Number(id), { tipo: 'REGISTRAR_PAGAMENTO' }, reply);
  });

  app.post('/api/multas/:id/recurso', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { resultado } = (req.body ?? {}) as { resultado?: 'DEFERIDO' | 'INDEFERIDO' };
    const acao: AcaoMulta =
      resultado === 'DEFERIDO'
        ? { tipo: 'RECURSO_DEFERIDO' }
        : resultado === 'INDEFERIDO'
          ? { tipo: 'RECURSO_INDEFERIDO' }
          : { tipo: 'RECORRER' };
    return aplicarAcao(Number(id), acao, reply);
  });

  app.post('/api/multas/:id/responsavel', async (req, reply) => {
    const { id } = req.params as { id: string };
    const corpo = definirResponsavelSchema.safeParse(req.body);
    if (!corpo.success) {
      return reply.code(400).send({ erro: 'Dados inválidos.', detalhes: corpo.error.flatten() });
    }
    return aplicarAcao(Number(id), { tipo: 'DEFINIR_RESPONSAVEL', responsavel: corpo.data.responsavel }, reply);
  });

  /**
   * Força a varredura de prazos na hora. O servidor já roda sozinho de hora em
   * hora (servicos/prazos.ts); esta rota existe para conferência e cron externo.
   */
  app.post('/api/multas/varrer-prazos', async () => ({ marcadas: await varrerPrazos() }));
}
