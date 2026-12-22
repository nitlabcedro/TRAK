import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import { prisma } from './prisma.js';
import { rotasPainel } from './rotas/painel.js';
import { rotasOS } from './rotas/os.js';
import { rotasChecklists } from './rotas/checklists.js';
import { rotasMultas } from './rotas/multas.js';
import { rotasFornecedor } from './rotas/fornecedor.js';
import { rotasIdentificacao } from './rotas/identificacao.js';
import { rotasCadastros } from './rotas/cadastros.js';
import { rotasAutenticacao } from './rotas/autenticacao.js';
import { avaliarAcesso } from '../shared/acesso.js';
import { lerSessao } from './sessao.js';
import { agendarVarreduraDePrazos } from './servicos/prazos.js';
import type { Ator } from '../shared/os-maquina.js';

declare module 'fastify' {
  interface FastifyRequest {
    usuario?: {
      id: number;
      nome: string;
      papel: 'GESTOR' | 'FUNCIONARIO';
      motoristaId?: number;
      /** Veículo escolhido na identificação do motorista. */
      veiculoId?: number;
    };
    ator?: Ator;
  }
}

const SEGREDO_SESSAO = process.env.SESSAO_SECRET ?? 'desenvolvimento-apenas';
if (process.env.NODE_ENV === 'production' && SEGREDO_SESSAO === 'desenvolvimento-apenas') {
  throw new Error('Defina SESSAO_SECRET antes de subir em produção.');
}

const app = Fastify({ logger: true });

await app.register(cors, { origin: process.env.APP_URL ?? true, credentials: true });
await app.register(cookie, { secret: SEGREDO_SESSAO });

/**
 * Autenticação e separação das áreas.
 *
 * - Gestor: e-mail + senha (`rotas/autenticacao.ts`).
 * - Motorista: nome + senha (`rotas/identificacao.ts`); todos começam com a padrão.
 * - Fornecedor: sem conta; o token na URL abre uma OS (rotas /api/fornecedor/).
 *
 * Gestor e motorista usam o mesmo cookie de sessão; o que cada papel alcança
 * sai de `avaliarAcesso` (src/shared/acesso.ts), aqui, antes de qualquer rota.
 */
app.addHook('onRequest', async (req, reply) => {
  if (!req.url.startsWith('/api/')) return;
  if (req.url.startsWith('/api/fornecedor/')) req.ator = 'FORNECEDOR';

  const sessao = lerSessao(req);
  if (sessao) {
    const usuario = await prisma.usuario.findUnique({ where: { id: sessao.usuarioId }, include: { motorista: true } });
    if (usuario?.ativo) {
      req.usuario = {
        id: usuario.id,
        nome: usuario.nome,
        papel: usuario.papel,
        ...(usuario.motorista ? { motoristaId: usuario.motorista.id } : {}),
        ...(sessao.veiculoId ? { veiculoId: sessao.veiculoId } : {})
      };
      if (!req.ator) req.ator = usuario.papel;
    }
  }

  const acesso = avaliarAcesso(req.usuario?.papel ?? null, req.method, req.url);
  if (acesso === 'NAO_AUTENTICADO') return reply.code(401).send({ erro: 'Entre na plataforma para continuar.' });
  if (acesso === 'PROIBIDO') return reply.code(403).send({ erro: 'Esta área é do gestor de transportes.' });
});

app.get('/api/saude', async () => ({ ok: true, em: new Date().toISOString() }));

await app.register(rotasPainel);
await app.register(rotasOS);
await app.register(rotasChecklists);
await app.register(rotasMultas);
await app.register(rotasFornecedor);
await app.register(rotasIdentificacao);
await app.register(rotasAutenticacao);
await app.register(rotasCadastros);
const porta = Number(process.env.PORT ?? 3333);

try {
  await app.listen({ port: porta, host: '0.0.0.0' });
  agendarVarreduraDePrazos(app.log);
} catch (erro) {
  app.log.error(erro);
  process.exit(1);
}

for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sinal, async () => {
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  });
}
