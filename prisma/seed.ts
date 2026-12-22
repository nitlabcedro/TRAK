/**
 * Dados de demonstração — os mesmos do protótipo, para o painel abrir com
 * números reais já no primeiro `npm run db:seed`.
 */

import { PrismaClient } from '@prisma/client';
import { sugerirPrazoIndicacao } from '../src/shared/dominio.js';
import { SENHA_PADRAO_USUARIOS, gerarHashSenha } from '../src/server/servicos/senha.js';

const prisma = new PrismaClient();

/** CPFs fictícios (dígitos verificadores válidos). Só para desenvolvimento. */
const CPFS_DEMONSTRACAO = ['12345678909', '28417503617', '35790241832', '41268359033', '56921487300', '63184025780'];

/** Senha inicial do gestor. Só para desenvolvimento: defina SENHA_GESTOR_INICIAL fora dele. */
const EMAIL_GESTOR = 'transportes@labcedro.com.br';
const SENHA_GESTOR = process.env.SENHA_GESTOR_INICIAL ?? 'cedro2026';

type ItemSeed = [nome: string, critico: boolean, tipo: 'VEICULO' | 'PORTE_OBRIGATORIO'];

/**
 * Itens na ordem e com o texto dos formulários do SGQ. Críticos (bloqueiam o
 * veículo): freios, pneus, luzes e mecânica. CNH, documento e EPI são porte
 * obrigatório: seguram o motorista no pátio, sem abrir OS.
 */
const MODELOS = [
  {
    nome: 'Checklist para avaliação de automóveis',
    tipo: 'CARRO',
    codigo: 'FOR.TRA.0001',
    revisao: 4,
    itens: [
      ['CNH e documento do veículo', false, 'PORTE_OBRIGATORIO'],
      ['Calibragem dos pneus', true, 'VEICULO'],
      ['Água do radiador e limpadores de para-brisa', false, 'VEICULO'],
      ['Estepe, macaco, chave de roda e triângulo', false, 'VEICULO'],
      ['Funcionamento mecânico', true, 'VEICULO'],
      ['Funcionamento de luzes e vidros', true, 'VEICULO'],
      ['Funcionamento dos freios', true, 'VEICULO'],
      ['Buzina', false, 'VEICULO'],
      ['Calotas', false, 'VEICULO']
    ] as ItemSeed[]
  },
  {
    nome: 'Checklist para avaliação de motos',
    tipo: 'MOTO',
    codigo: 'FOR.TRA.0004',
    revisao: 3,
    itens: [
      ['CNH e documento do veículo', false, 'PORTE_OBRIGATORIO'],
      ['Capacete', false, 'PORTE_OBRIGATORIO'],
      ['Cotoveleiras e joelheiras', false, 'PORTE_OBRIGATORIO'],
      ['Capa de chuva e botas', false, 'PORTE_OBRIGATORIO'],
      ['Condições e calibragem dos pneus', true, 'VEICULO'],
      ['Condições mecânicas', true, 'VEICULO'],
      ['Funcionamento dos freios', true, 'VEICULO'],
      ['Funcionamento do painel e luzes', true, 'VEICULO'],
      ['Buzina', false, 'VEICULO'],
      ['Trava de baú', false, 'VEICULO']
    ] as ItemSeed[]
  }
] as const;

async function main() {
  console.log('Limpando dados anteriores...');
  await prisma.$transaction([
    prisma.historicoStatusVeiculo.deleteMany(),
    prisma.acessoToken.deleteMany(),
    prisma.tokenAcessoOS.deleteMany(),
    prisma.historicoOS.deleteMany(),
    prisma.itemOS.deleteMany(),
    prisma.respostaChecklist.deleteMany(),
    prisma.posseVeiculo.deleteMany(),
    prisma.ordemServico.deleteMany(),
    prisma.checklist.deleteMany(),
    prisma.itemModeloChecklist.deleteMany(),
    prisma.modeloChecklist.deleteMany(),
    prisma.leituraHodometro.deleteMany(),
    prisma.multa.deleteMany(),
    prisma.motorista.deleteMany(),
    prisma.usuario.deleteMany(),
    prisma.veiculo.deleteMany(),
    prisma.fornecedor.deleteMany()
  ]);

  console.log('Usuários e motoristas...');
  await prisma.usuario.create({
    data: {
      nome: 'Gestor de Transportes',
      email: EMAIL_GESTOR,
      papel: 'GESTOR',
      matricula: '0001',
      senhaHash: await gerarHashSenha(SENHA_GESTOR)
    }
  });

  const motoristas = [
    ['Carlos Menezes', 'Coleta Externa', '2027-04-18'],
    ['Jonas Ribeiro', 'Coleta Externa', '2026-12-29'],
    ['Patrícia Lemos', 'Logística', '2028-09-02'],
    ['Alan Freitas', 'Coleta Externa', '2027-01-15'],
    ['Rosa Siqueira', 'Administrativo', '2029-06-11'],
    ['Wesley Dantas', 'Logística', '2026-11-30']
  ] as const;

  // Motoristas não têm e-mail corporativo: entram com nome + senha, e todos
  // começam com a senha padrão. Um hash só serve para todos (o sal vai junto).
  const senhaPadraoHash = await gerarHashSenha(SENHA_PADRAO_USUARIOS);
  for (const [i, [nome, setor, validade]] of motoristas.entries()) {
    await prisma.usuario.create({
      data: {
        nome,
        matricula: String(1000 + i),
        papel: 'FUNCIONARIO',
        senhaHash: senhaPadraoHash,
        motorista: { create: { cpf: CPFS_DEMONSTRACAO[i]!, cnh: `0${i}234567890`, cnhValidade: new Date(validade), setor } }
      }
    });
  }

  console.log('Frota...');
  const veiculos = [
    ['PEX-1D23', 'CARRO', 'Fiat Strada', 2022, 84210, 62400, 'DISPONIVEL', 80000, 10000],
    ['QRT-7G88', 'CARRO', 'Renault Kwid', 2023, 41850, 25100, 'DISPONIVEL', 40000, 10000],
    ['NLA-4H10', 'MOTO', 'Honda CG 160', 2021, 62340, 44900, 'MANUTENCAO', 57000, 6000],
    ['MTV-9C02', 'MOTO', 'Yamaha Factor', 2024, 18920, 6300, 'DISPONIVEL', 18000, 6000],
    ['SJA-2B55', 'CARRO', 'VW Saveiro', 2020, 128700, 108200, 'DISPONIVEL', 120000, 10000],
    ['KPD-5F71', 'MOTO', 'Honda Biz 125', 2023, 29480, 15600, 'BLOQUEADO', 24000, 6000],
    ['HGB-8K34', 'CARRO', 'Fiat Fiorino', 2021, 97120, 76800, 'DISPONIVEL', 90000, 10000],
    ['TRC-6M19', 'MOTO', 'Honda CG 160', 2022, 45210, 31700, 'MANUTENCAO', 42000, 6000]
  ] as const;

  // Preventiva por tempo: motos a cada 6 meses, carros a cada 12. A data da
  // última preventiva sai do histórico de OS abaixo; aqui fica só a de partida.
  const ultimaPreventivaEm: Record<string, string> = {
    'PEX-1D23': '2026-09-15',
    'QRT-7G88': '2026-10-28',
    'NLA-4H10': '2026-07-18',
    'MTV-9C02': '2026-06-20', // vence pelo tempo antes do km: aparece na faixa de hoje
    'SJA-2B55': '2026-06-23',
    'KPD-5F71': '2026-10-13',
    'HGB-8K34': '2026-11-24',
    'TRC-6M19': '2026-06-10'
  };

  for (const [placa, tipo, modelo, ano, km, kmInicioAno, status, ultima, intervalo] of veiculos) {
    await prisma.veiculo.create({
      data: {
        placa, tipo, modelo, ano, km, kmInicioAno, status,
        ultimaPreventivaKm: ultima, intervaloKm: intervalo,
        ultimaPreventivaEm: new Date(`${ultimaPreventivaEm[placa]}T12:00:00`),
        intervaloMeses: tipo === 'MOTO' ? 6 : 12
      }
    });
  }

  console.log('Modelos de check-list...');
  for (const { nome, tipo, codigo, revisao, itens } of MODELOS) {
    await prisma.modeloChecklist.create({
      data: {
        nome,
        tipoVeiculo: tipo,
        codigo,
        revisao,
        itens: { create: itens.map(([item, critico, tipoItem], i) => ({ ordem: i + 1, nome: item, critico, tipo: tipoItem })) }
      }
    });
  }

  console.log('Fornecedores...');
  const fornecedores = [
    ['Oficina São Cristóvão', 'Mecânica geral — carros', 'EMAIL', 'os@saocristovao.com.br'],
    ['Moto Center Anil', 'Motos', 'WHATSAPP', '(98) 98000-4471'],
    ['Pneus Maranhão', 'Pneus e alinhamento', 'EMAIL', 'atendimento@pneusma.com.br'],
    ['Eletro Auto Cohama', 'Elétrica e ar-condicionado', 'WHATSAPP', '(98) 99000-2208']
  ] as const;

  for (const [nome, especialidade, canal, contato] of fornecedores) {
    await prisma.fornecedor.create({ data: { nome, especialidade, canal, contato } });
  }

  console.log('Histórico de ordens de serviço...');
  const todosVeiculos = await prisma.veiculo.findMany({ orderBy: { id: 'asc' } });
  const todosFornecedores = await prisma.fornecedor.findMany({ orderBy: { id: 'asc' } });

  const historico: Array<[number, 'PREVENTIVA' | 'CORRETIVA', string, string, number, number]> = [
    [0, 'PREVENTIVA', '2026-02-11', 'Revisão de 70.000 km', 0, 742.9],
    [2, 'PREVENTIVA', '2026-02-24', 'Revisão periódica', 1, 318.5],
    [4, 'CORRETIVA', '2026-03-09', 'Troca de embreagem', 0, 2380.0],
    [1, 'PREVENTIVA', '2026-03-21', 'Revisão de 30.000 km', 0, 689.4],
    [6, 'PREVENTIVA', '2026-04-14', 'Revisão de 80.000 km', 0, 805.2],
    [3, 'PREVENTIVA', '2026-04-27', 'Revisão periódica', 1, 296.8],
    [5, 'CORRETIVA', '2026-05-08', 'Troca de corrente e relação', 1, 410.0],
    [0, 'PREVENTIVA', '2026-05-19', 'Alinhamento e balanceamento', 2, 280.0],
    [7, 'PREVENTIVA', '2026-06-10', 'Revisão periódica', 1, 324.7],
    [4, 'PREVENTIVA', '2026-06-23', 'Revisão de 120.000 km', 0, 918.3],
    [1, 'CORRETIVA', '2026-07-07', 'Reparo no ar-condicionado', 3, 1240.0],
    [2, 'PREVENTIVA', '2026-07-18', 'Revisão periódica', 1, 311.2],
    [6, 'CORRETIVA', '2026-08-05', 'Troca de bateria', 3, 598.0],
    [3, 'PREVENTIVA', '2026-08-26', 'Revisão periódica', 1, 302.4],
    [0, 'PREVENTIVA', '2026-09-15', 'Revisão de 80.000 km', 0, 836.7],
    [4, 'CORRETIVA', '2026-09-29', 'Suspensão dianteira', 0, 1870.5],
    [5, 'PREVENTIVA', '2026-10-13', 'Revisão periódica', 1, 289.9],
    [1, 'PREVENTIVA', '2026-10-28', 'Revisão de 40.000 km', 0, 714.6],
    [7, 'CORRETIVA', '2026-11-11', 'Troca de pneus', 2, 980.0],
    [6, 'PREVENTIVA', '2026-11-24', 'Revisão de 90.000 km', 0, 847.1],
    [2, 'CORRETIVA', '2026-12-02', 'Reparo elétrico — farol', 3, 265.0]
  ];

  // Linha do tempo de cada OS: aberta, direcionada no dia seguinte, concluída na
  // data da tabela (é ela que conta no mês do custo) e encerrada um dia depois.
  // Prazos e desvios do orçado variam por oficina, para a ficha do fornecedor ter o que mostrar.
  const DIA = 86_400_000;
  const PRAZO_BASE = [3, 2, 1, 4]; // dias de serviço por oficina (índice do fornecedor)
  const DESVIO_ORCADO = [1, 1, 0.92, 1, 0.95, 1, 1.06]; // realizado ÷ orçado, em rodízio

  for (const [i, [vi, tipo, data, descricao, fi, valor]] of historico.entries()) {
    const veiculo = todosVeiculos[vi]!;
    const fornecedor = todosFornecedores[fi]!;
    const concluidaEm = new Date(data);
    const prazo = PRAZO_BASE[fi]! + (i % 3);
    const direcionadaEm = new Date(concluidaEm.getTime() - prazo * DIA);
    const abertaEm = new Date(direcionadaEm.getTime() - DIA);
    const encerradaEm = new Date(concluidaEm.getTime() + DIA);
    const valorOrcado = Math.round((valor / DESVIO_ORCADO[i % DESVIO_ORCADO.length]!) * 100) / 100;
    await prisma.ordemServico.create({
      data: {
        veiculoId: veiculo.id,
        fornecedorId: fornecedor.id,
        tipo,
        estado: 'ENCERRADA',
        descricao,
        origem: 'Plano de manutenção',
        valorOrcado,
        valorRealizado: valor,
        notaFiscal: `NF ${10000 + Math.round(valor)}`,
        abertaEm,
        concluidaEm,
        encerradaEm,
        itens: { create: [{ descricao, quantidade: 1, valorUnitario: valor }] },
        historico: {
          create: [
            { estado: 'SOLICITADA', em: abertaEm, autorNome: 'Sistema' },
            { estado: 'DIRECIONADA', em: direcionadaEm, autorNome: 'Gestor de Transportes' },
            { estado: 'CONCLUIDA', em: concluidaEm, autorNome: fornecedor.nome },
            { estado: 'ENCERRADA', em: encerradaEm, autorNome: 'Gestor de Transportes' }
          ]
        }
      }
    });
  }

  console.log('Ordens em aberto...');
  const abertas = [
    [2, 'CORRETIVA', 'AGUARDANDO_APROVACAO', 'Freio traseiro sem resposta — reprovado no check-list', 1, 430.0, '2026-12-09'],
    [7, 'CORRETIVA', 'AGUARDANDO_APROVACAO', 'Vazamento de óleo no motor', 1, 1760.0, '2026-12-13'],
    [4, 'PREVENTIVA', 'DIRECIONADA', 'Revisão de 130.000 km', 0, null, '2026-12-15'],
    [5, 'CORRETIVA', 'EM_AVALIACAO', 'Pneu dianteiro careca — veículo bloqueado', null, null, '2026-12-16'],
    [6, 'CORRETIVA', 'SOLICITADA', 'Barulho na suspensão traseira', null, null, '2026-12-17']
  ] as const;

  for (const [vi, tipo, estado, descricao, fi, valorOrcado, data] of abertas) {
    await prisma.ordemServico.create({
      data: {
        veiculoId: todosVeiculos[vi]!.id,
        fornecedorId: fi == null ? null : todosFornecedores[fi]!.id,
        tipo,
        estado,
        descricao,
        origem: 'Check-list',
        valorOrcado,
        abertaEm: new Date(data),
        historico: {
          create: [
            { estado: 'SOLICITADA', em: new Date(data), autorNome: 'Motorista' },
            ...(fi == null ? [] : [{ estado: 'DIRECIONADA' as const, em: new Date(new Date(data).getTime() + DIA / 2), autorNome: 'Gestor de Transportes' }])
          ]
        }
      }
    });
  }

  console.log('Multas...');
  const todosMotoristas = await prisma.motorista.findMany({ orderBy: { id: 'asc' } });
  const multas = [
    ['MA-2026-004412', 0, '2026-09-28', 'MEDIA', 130.16, 'Av. dos Holandeses', '2026-10-12', 0, 'PAGA'],
    ['MA-2026-004987', 4, '2026-10-03', 'GRAVE', 195.23, 'BR-135, km 12', '2026-10-20', 2, 'PAGA'],
    ['MA-2026-005120', 2, '2026-10-17', 'LEVE', 88.38, 'Rua do Egito', '2026-11-02', 1, 'BOLETO_EMITIDO'],
    ['MA-2026-005433', 0, '2026-10-29', 'GRAVISSIMA', 293.47, 'Av. Guajajaras', '2026-11-14', 0, 'INDICADA'],
    ['MA-2026-005690', 6, '2026-11-05', 'MEDIA', 130.16, 'Av. Daniel de La Touche', '2026-11-21', 3, 'INDICADA'],
    ['MA-2026-005902', 1, '2026-11-12', 'GRAVE', 195.23, 'Av. Jerônimo de Albuquerque', '2026-11-21', null, 'NOTIFICADA'],
    ['MA-2026-006035', 3, '2026-11-19', 'LEVE', 88.38, 'Rua Grande', '2026-11-24', null, 'NOTIFICADA'],
    ['MA-2026-006211', 7, '2026-11-26', 'GRAVISSIMA', 293.47, 'Av. Litorânea', '2026-12-09', null, 'NOVA'],
    ['MA-2026-006388', 4, '2026-12-01', 'MEDIA', 130.16, 'BR-135, km 8', '2026-12-15', null, 'NOVA'],
    ['MA-2026-003877', 5, '2026-08-14', 'GRAVE', 195.23, 'Av. São Luís Rei de França', '2026-08-30', null, 'PRAZO_PERDIDO']
  ] as const;

  for (const [ait, vi, cometida, gravidade, valor, local, recebida, mi, estado] of multas) {
    const recebidaEm = new Date(recebida);
    await prisma.multa.create({
      data: {
        ait,
        veiculoId: todosVeiculos[vi]!.id,
        motoristaId: mi == null ? null : todosMotoristas[mi]!.id,
        gravidade,
        valor,
        local,
        cometidaEm: new Date(cometida),
        recebidaEm,
        // No uso real o gestor digita o prazo impresso na notificação.
        prazoIndicacao: sugerirPrazoIndicacao(recebidaEm),
        estado,
        responsavel: mi == null ? 'EMPRESA' : 'MOTORISTA',
        ...(mi == null ? {} : { indicadaEm: recebidaEm })
      }
    });
  }

  console.log(`Gestor: ${EMAIL_GESTOR} / senha ${SENHA_GESTOR}`);
  console.log(`Pronto. Motoristas entram com o nome e a senha padrão: ${SENHA_PADRAO_USUARIOS}`);
}

main()
  .catch(e => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
