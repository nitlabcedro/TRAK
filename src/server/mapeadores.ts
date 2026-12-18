/**
 * Conversão das linhas do Prisma para os tipos puros de src/shared.
 *
 * Existe para que o núcleo compartilhado nunca precise conhecer o Prisma —
 * é o que permite rodar as regras no navegador e no teste.
 */

import type { Multa, OrdemServico, Veiculo } from '../shared/dominio.js';
import { numero } from './prisma.js';

type LinhaVeiculo = {
  id: number;
  placa: string;
  tipo: string;
  modelo: string;
  ano: number;
  km: number;
  kmInicioAno: number;
  status: string;
  ultimaPreventivaKm: number;
  intervaloKm: number;
  ultimaPreventivaEm: Date | null;
  intervaloMeses: number | null;
};

export function paraVeiculo(linha: LinhaVeiculo): Veiculo {
  return {
    id: linha.id,
    placa: linha.placa,
    tipo: linha.tipo as Veiculo['tipo'],
    modelo: linha.modelo,
    ano: linha.ano,
    km: linha.km,
    kmInicioAno: linha.kmInicioAno,
    status: linha.status as Veiculo['status'],
    ultimaPreventivaKm: linha.ultimaPreventivaKm,
    intervaloKm: linha.intervaloKm,
    ultimaPreventivaEm: linha.ultimaPreventivaEm,
    intervaloMeses: linha.intervaloMeses
  };
}

type LinhaOrdem = {
  id: number;
  numero: number;
  veiculoId: number;
  fornecedorId: number | null;
  tipo: string;
  estado: string;
  descricao: string;
  origem: string;
  valorOrcado: unknown;
  valorRealizado: unknown;
  notaFiscal: string | null;
  abertaEm: Date;
  concluidaEm: Date | null;
  encerradaEm: Date | null;
};

export function paraOrdemServico(linha: LinhaOrdem): OrdemServico {
  return {
    id: linha.id,
    numero: linha.numero,
    veiculoId: linha.veiculoId,
    fornecedorId: linha.fornecedorId,
    tipo: linha.tipo as OrdemServico['tipo'],
    estado: linha.estado as OrdemServico['estado'],
    descricao: linha.descricao,
    origem: linha.origem,
    valorOrcado: numero(linha.valorOrcado),
    valorRealizado: numero(linha.valorRealizado),
    notaFiscal: linha.notaFiscal,
    abertaEm: linha.abertaEm,
    concluidaEm: linha.concluidaEm,
    encerradaEm: linha.encerradaEm
  };
}

type LinhaMulta = {
  id: number;
  ait: string;
  veiculoId: number;
  motoristaId: number | null;
  gravidade: string;
  valor: unknown;
  cometidaEm: Date;
  recebidaEm: Date;
  prazoIndicacao: Date;
  estado: string;
};

export function paraMulta(linha: LinhaMulta): Multa {
  return {
    id: linha.id,
    ait: linha.ait,
    veiculoId: linha.veiculoId,
    motoristaId: linha.motoristaId,
    gravidade: linha.gravidade as Multa['gravidade'],
    valor: numero(linha.valor) ?? 0,
    cometidaEm: linha.cometidaEm,
    recebidaEm: linha.recebidaEm,
    prazoIndicacao: linha.prazoIndicacao,
    estado: linha.estado as Multa['estado']
  };
}
