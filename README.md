# Transporte Cedro

Plataforma de gestão de frota do Setor Transportes — Laboratório Cedro.
Manutenção, ordens de serviço e infrações de trânsito.

TypeScript em tudo: Node + Fastify na API, React + Vite no front, Prisma sobre
PostgreSQL, Zod na validação e Vitest nas regras.

## Começando

Precisa de **Node 22+** e um **PostgreSQL** acessível.

```bash
npm install
cp .env.example .env          # ajuste DATABASE_URL e TOKEN_SECRET
npm run db:generate           # gera o client tipado do Prisma
npm run db:push               # cria as tabelas (ou: npm run db:migrate)
npm run db:seed               # popula com os dados de demonstração
npm run dev                   # API em :3333 e front em :5180
```

O `db:generate` tem de rodar antes de `npm run check`: sem o client gerado, o
TypeScript não conhece os tipos do Prisma e acusa erro nas rotas.

Sem PostgreSQL à mão, `npm test` já roda — os testes cobrem o núcleo
compartilhado, que não toca no banco.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | API e front juntos, com recarga |
| `npm run dev:api` / `dev:web` | um de cada vez |
| `npm test` | Vitest sobre `src/shared` |
| `npm run check` | `tsc --noEmit` no projeto inteiro |
| `npm run build` | compila API para `dist/server` e front para `dist/web` |
| `npm run db:studio` | abre o Prisma Studio |

## Estrutura

```
src/
  shared/      núcleo puro — tipos, regras, cálculos. Sem I/O, sem Prisma
    dominio.ts        entidades, enums e constantes de regra
    os-maquina.ts     transições válidas da OS e suas guardas
    checklist.ts      validação do check-list e suas consequências
    indicadores.ts    todo o cálculo do painel
    validacao.ts      schemas Zod usados nos dois lados
  server/      Fastify + Prisma
    rotas/            painel, os, checklists, multas, fornecedor
    servicos/token.ts link do fornecedor, guardado como HMAC
    mapeadores.ts     linha do Prisma → tipo puro
  web/         React + Vite
prisma/
  schema.prisma
  seed.ts
```

`shared/` é o ponto central do desenho: as regras de negócio moram ali, em
funções puras. O servidor valida com elas, o front antecipa com elas e o teste
roda só elas. Nenhuma rota muda o estado de uma OS sem passar por
`avaliarTransicao`.

## Decisões em aberto

- **SSO.** `src/server/index.ts` tem autenticação provisória por cabeçalho
  `x-usuario-id`, que só funciona fora de produção. Vira SSO quando estiver
  decidido se os motoristas têm conta corporativa.
- **Origem das multas.** Hoje por cadastro manual. A integração com
  DETRAN/SENATRAN entra como mais uma rota de entrada, sem mudar o modelo.
- **Fornecedor.** Implementado por link com token, sem conta. Portal com login
  é evolução, não reescrita.

## Rotinas que precisam de agendamento

`POST /api/multas/varrer-prazos` marca como prazo perdido o que passou da data
sem condutor indicado. Precisa rodar diariamente — sem isso o indicador de
prazo mente.
