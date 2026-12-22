# Transporte Cedro — contexto do projeto

Plataforma de gestão de frota do Setor Transportes do Laboratório Cedro:
manutenção, ordens de serviço e multas. Nasceu da apresentação interna do
setor, que definiu os fluxos e os indicadores.

Stack: TypeScript em tudo. Node 22 + Fastify, React + Vite, Prisma sobre
PostgreSQL, Zod, Vitest.

## A regra de ouro deste repositório

**Regra de negócio mora em `src/shared/`, em função pura.** Sem I/O, sem
Prisma, sem `fetch`. O servidor valida com ela, o front antecipa com ela, o
teste roda só ela.

Nenhuma rota muda `estado` de OS escrevendo direto no banco: toda transição
passa por `avaliarTransicao` de `src/shared/os-maquina.ts`. Se precisar de uma
regra nova, ela nasce em `shared/` com teste, e só então é chamada.

## Identidade visual (padrão Cedro, herdado da plataforma Vector)

Não improvisar cores. Tokens no `:root` de `src/web/app.css`.

| Eixo | Regra |
|---|---|
| Verde | `#075618` institucional · hover `#064a15` · profundidade `#032f16` · destaque `#65a630` |
| Fundo | Cinza-claro `#eceeec` (`--cor-fundo`, decisão de 21/12/2026) com faixas onduladas verdes (`FaixasFundo`). Nunca branco puro na área de aplicação; cartões brancos sobre o cinza |
| Tipografia | **Foco Trial** nos títulos, **Lato** no corpo. Micro-rótulos em CAIXA ALTA, 0,625 rem, peso 900, `letter-spacing` 0,1 em |
| Cantos | Nada quadrado: 0,75 rem em controles, 1,25–1,5 rem em cartões e modais, 999 px em pílulas |
| Sombras | Sempre esverdeadas — `rgb(7 86 24 / α)`, nunca preto neutro |
| Movimento | 180 ms nas interações, 260 ms nos painéis, `cubic-bezier(.22,1,.36,1)`. Sem bounce |

Valor literal de cor no código é desvio: use o token.

Decisões de layout da área do gestor (22/12/2026): as páginas **não têm título nem
descrição visíveis** no topo (o `h1` fica só para leitor de tela; a barra lateral diz
onde se está); a barra lateral é verde profundo, com a logo branca; os indicadores do
painel ficam numa superfície só (`.kpis`), separados por fios. O painel mostra
todos os dados (não cortar para "limpar"), em quatro seções: ação hoje, com uma coluna
por tipo de pendência, indicadores, custos e multas.

## Máquina de estados da OS

```
SOLICITADA → EM_AVALIACAO → DIRECIONADA → AGUARDANDO_APROVACAO
  → AUTORIZADA → EM_EXECUCAO → CONCLUIDA → ENCERRADA
            ↘ REPROVADA / CANCELADA
```

Guardas já implementadas e testadas em `os-maquina.ts`:

- não direciona sem fornecedor;
- não vai para aprovação sem orçamento maior que zero;
- não conclui sem valor realizado **e** nota fiscal;
- não encerra sem a quilometragem da devolução, nem com ela menor que o
  hodômetro atual (`kmAtualVeiculo`, lido do banco pelo servidor);
- todo destino tem dono explícito em `ATORES_PERMITIDOS`: funcionário não move
  OS em etapa nenhuma; fornecedor só manda orçamento, inicia e conclui;
- acima de `LIMITE_ALCADA_SETOR` (R$ 1.500) a transição devolve alerta de alçada.

O status do veículo depois de uma transição sai de `statusVeiculoApos`: o
bloqueio por item crítico só cai quando a OS do bloqueio é **encerrada** —
cancelar ou reprovar não libera. Se ela foi cancelada ou reprovada, só libera o
encerramento de uma corretiva aberta depois dela (preventiva ou OS mais antiga não). Toda escrita de
status passa por `server/servicos/status-veiculo.ts`, que grava o histórico.

As ações sobre multa (indicar, boleto, pagamento, recurso, quem arca) passam
por `avaliarAcaoMulta` em `src/shared/multas.ts`, do mesmo jeito.

## Regras que não podem se perder

1. **Hodômetro só entra pelo check-list** (e na devolução de OS). É a única
   hora em que alguém está com o veículo na mão. Sem ele não há custo por km
   nem alerta de preventiva.
2. **Não conformidade crítica bloqueia o veículo** na hora. Qualquer não
   conformidade **do veículo** abre OS corretiva automaticamente, na mesma
   transação. Itens de porte obrigatório (CNH, documento, EPI da moto) não
   são caso de oficina: reprovados na saída, o motorista não sai, nenhuma OS
   é aberta, e o aviso vai para a faixa "exige ação hoje" até o visto do setor.
   Avaria grave ou quebrada no desenho entra na OS; avaria leve só fica
   registrada.
3. **Custo realizado só existe no fechamento**, com NF. Orçado nunca entra em
   indicador de custo — `indicadores.ts` filtra por `ENCERRADA` + `valorRealizado`.
4. **Alçada:** acima de R$ 1.500 a aprovação sobe para a diretoria.
5. **O gargalo das multas é o prazo de indicação do condutor**, não o boleto.
   Perdido o prazo, a pontuação fica com a empresa e o valor costuma dobrar.
   O servidor varre os prazos sozinho de hora em hora (`servicos/prazos.ts`);
   `POST /api/multas/varrer-prazos` força na hora. Se a API rodar em mais de
   uma instância, a varredura roda em todas — é idempotente, não faz mal.
6. **Ranking de motoristas depende de `PosseVeiculo`**, preenchida pelo
   check-list de saída e fechada no de retorno. É o que permite sugerir o
   condutor provável de uma multa.

## Estado atual

Pronto e testado (173 testes em `npm test`):

- `src/shared/` inteiro — domínio, máquina de estados, check-list, multas,
  identificação por CPF, separação de acesso gestor × motorista (`acesso.ts`), indicadores (com a faixa "exige ação hoje") e Zod;
- preventiva por quilometragem **ou** por tempo (`situacaoPreventiva`), o que vencer primeiro;
- `prisma/schema.prisma` com todas as entidades, histórico de status do veículo e o seed;
- rotas de painel, OS, check-list, multas, identificação e portal do fornecedor;
- token do fornecedor com HMAC, expiração, revogação e registro de acessos;
- fornecedores (`shared/fornecedores.ts`): ficha com desempenho (custo realizado, ticket,
  prazo médio do direcionamento à conclusão, orçado × realizado), edição e desativação
  (`avaliarAtivacaoFornecedor`: não desativa com OS em andamento; inativo some da lista de
  direcionar, `GET /api/fornecedores?todos=1` traz todos). Ao direcionar a OS, o botão
  "Enviar pelo WhatsApp/e-mail" abre a mensagem pronta (`linkEnvioFornecedor`); o envio
  ainda é feito pelo gestor, não pelo servidor;
- motorista entra com nome + senha (`rotas/identificacao.ts`) e depois escolhe o
  veículo em `veiculosParaMotorista` (os que estão com ele e os disponíveis sem
  posse aberta). Todo motorista começa com a senha padrão `labc3dro`
  (`SENHA_PADRAO_USUARIOS` em `servicos/senha.ts`; o cadastro e o seed a gravam),
  sem troca obrigatória. O gestor digita a nova senha de alguém em
  `POST /api/usuarios/:id/senha` (botão "Redefinir senha" em `#/motoristas`); a regra
  é `avaliarRedefinicaoSenha` (mínimo de 6 caracteres; a do administrador, papel
  GESTOR, não se redefine por ali) e redefinir também desfaz o bloqueio. Cookie
  assinado de 12 h, bloqueio de 15 min após 5 erros; o gestor desbloqueia em
  `POST /api/usuarios/:id/desbloquear`.
- gestor entra com e-mail + senha (`rotas/autenticacao.ts`, scrypt em
  `servicos/senha.ts`, mesmo bloqueio de 5 erros). Seed: `transportes@labcedro.com.br`,
  senha `cedro2026` (ou `SENHA_GESTOR_INICIAL`). Os dois usam a tela `Entrada.tsx`
  (layout das telas de autenticação Cedro) e o mesmo cookie; `avaliarAcesso` decide,
  em toda requisição, o que cada papel alcança — o motorista só chega a
  `/api/motorista/*` e ao envio do check-list. Não há mais gestor padrão nem `x-usuario-id`.

- front em `src/web/`: área do gestor (`#/painel`, `#/frota`, `#/ordens`,
  `#/multas`, `#/fornecedores`, `#/motoristas`), app do motorista mobile-first
  em `/motorista` (identificação → check-list → resultado) e portal do
  fornecedor em `/fornecedor/:token`. Não há protótipo anterior: a
  especificação é este arquivo mais as regras de `src/shared/`;
- PWA: dois apps instaláveis na mesma página — **TRAK** (gestor, `manifest-gestor`,
  ícone creme) e **TRAK Motorista** (`manifest-motorista`, início e escopo em
  `/motorista`, ícone verde). O `index.html` escolhe o manifesto pelo caminho; o
  portal do fornecedor não instala. `public/sw.js` só mostra `offline.html` sem
  rede: API e dados nunca vão para cache. Instalar exige HTTPS (ou localhost);
- a posse só abre no check-list de saída de veículo liberado (`abrePosse`):
  veículo bloqueado não sai, então não ganha condutor;
- barra lateral fixa: aberta com rótulos a partir de 75 rem, só ícones abaixo
  disso, nunca sobre o conteúdo. Séries do gráfico de custo usam os tokens
  `--cor-serie-preventiva` e `--cor-serie-corretiva` (paleta validada para
  daltonismo; o verde institucional puro não passa).

A terminar:

- Troca de senha do administrador (o gestor do seed): não há tela nem rota. Hoje
  a senha sai do seed; "Esqueci minha senha" só orienta a procurar o Setor. O
  motorista também não troca a própria senha: quem troca é o gestor.
- Documentação do veículo com vencimento e anexos de OS (orçamento, NF, fotos)
  estão na especificação e ainda não têm modelo nem rota.
- A contagem de tentativas de identificação não é
  atômica: duas tentativas simultâneas podem contar como uma.

## Decisões tomadas (17/12/2026)

- **Identificação do motorista:** sem SSO e sem QR Code — os motoristas não
  têm e-mail corporativo. O motorista escolhe o nome numa lista e confirma com
  a **senha** (decisão de 21/12/2026, substituiu os 3 primeiros dígitos do CPF,
  que já tinham substituído o PIN); em seguida escolhe o veículo numa lista dos
  disponíveis. Todos começam com a senha padrão, sem troca obrigatória, e o
  gestor redefine a de cada um digitando a nova. Como a senha padrão é conhecida
  de todos, a defesa é o bloqueio após 5 erros, que o gestor desfaz.
- **Check-list de saída e de retorno.** A posse abre na saída e fecha no retorno.
- **O check-list digital reproduz os formulários do SGQ** FOR.TRA.0001 rev. 4
  (carros) e FOR.TRA.0004 rev. 3 (motos): mesmos itens, na mesma ordem, com
  código e revisão no `ModeloChecklist`. Mudou o formulário em papel, muda o
  seed. Críticos: freios, pneus, luzes e mecânica. Além dos itens: nível de
  combustível (obrigatório), avarias tocadas no desenho (`MapaAvarias.tsx`,
  regiões em `REGIOES_AVARIA`), observações e o visto do Setor de Transporte
  (`#/checklists`, uma vez só, por `avaliarVisto`).
- **Prazo de indicação digitado da notificação.** O gestor informa a data
  impressa; `PRAZO_INDICACAO_DIAS` (30) é só a sugestão de preenchimento.
- **A multa é lançada com data e hora da infração** (22/12/2026): a hora impressa na
  notificação é o que permite sugerir o condutor certo quando o carro troca de mão no dia.
- **Multas por lançamento manual** na v1. Importação ou DETRAN/SENATRAN entram
  depois como mais uma rota de entrada, sem mudar o modelo.

## Convenções

- Código e comentários em português; nomes de enum em MAIÚSCULA_COM_SUBLINHADO,
  iguais nos dois lados (`src/shared/dominio.ts` e `schema.prisma`).
- Dinheiro é `Decimal(12,2)` no banco e `number` no núcleo — converta com
  `numero()` de `src/server/prisma.ts`.
- Toda escrita que toca mais de uma tabela vai dentro de `prisma.$transaction`.
- Teste novo acompanha regra nova. Rotas não são testadas por HTTP; a lógica
  que vale testar está em `shared/`.

## Fora do escopo da v1

Abastecimento e combustível (o marcador do check-list é só registro, não
controle de consumo), telemetria, pneus, sinistros e seguro, reserva de
veículos.
