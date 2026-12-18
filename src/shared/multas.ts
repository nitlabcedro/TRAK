/**
 * Regras das infrações de trânsito.
 *
 * O gargalo é o prazo de indicação do condutor, não o boleto: perdido o prazo,
 * a pontuação fica com a empresa e o valor costuma dobrar. Por isso toda ação
 * sobre a multa passa por `avaliarAcaoMulta`, que confere o prazo antes de
 * qualquer outra coisa. Nenhuma rota muda o estado de uma multa sem ela.
 */

import {
  type EstadoMulta,
  type Multa,
  type PosseVeiculo,
  type ResponsavelMulta,
  ROTULO_ESTADO_MULTA,
  diasAte
} from './dominio.js';

/** Estados em que a multa ainda espera a indicação do condutor. */
const AGUARDANDO_INDICACAO: ReadonlySet<EstadoMulta> = new Set(['NOVA', 'NOTIFICADA']);

/** Estados encerrados: nada mais acontece com a multa. */
const FINAIS: ReadonlySet<EstadoMulta> = new Set(['PAGA', 'ARQUIVADA']);

type MultaAvaliada = Pick<Multa, 'estado' | 'motoristaId' | 'prazoIndicacao'>;

/**
 * Venceu o prazo sem condutor indicado. A comparação é por dia: no próprio dia
 * do prazo ainda dá para indicar.
 */
export function prazoIndicacaoVencido(multa: MultaAvaliada, hoje: Date): boolean {
  return (
    multa.motoristaId == null &&
    AGUARDANDO_INDICACAO.has(multa.estado) &&
    diasAte(hoje, multa.prazoIndicacao) < 0
  );
}

/** A rotina diária: quais multas viram PRAZO_PERDIDO hoje. */
export function multasComPrazoPerdido<T extends MultaAvaliada & { id: number }>(
  multas: readonly T[],
  hoje: Date
): number[] {
  return multas.filter(m => prazoIndicacaoVencido(m, hoje)).map(m => m.id);
}

export type AcaoMulta =
  | { tipo: 'INDICAR'; motoristaId: number }
  | { tipo: 'EMITIR_BOLETO' }
  | { tipo: 'REGISTRAR_PAGAMENTO' }
  | { tipo: 'RECORRER' }
  | { tipo: 'RECURSO_DEFERIDO' }
  | { tipo: 'RECURSO_INDEFERIDO' }
  | { tipo: 'DEFINIR_RESPONSAVEL'; responsavel: ResponsavelMulta };

export type ResultadoAcaoMulta =
  | { ok: true; estado: EstadoMulta; responsavel?: ResponsavelMulta }
  | {
      ok: false;
      motivo: string;
      /** A ação esbarrou no prazo vencido: o chamador deve gravar PRAZO_PERDIDO. */
      marcarPrazoPerdido?: boolean;
    };

const recusa = (motivo: string): ResultadoAcaoMulta => ({ ok: false, motivo });

const rotulo = (estado: EstadoMulta) => ROTULO_ESTADO_MULTA[estado].toLowerCase();

/** Diz se a ação pode ser feita na multa e qual o estado resultante. */
export function avaliarAcaoMulta(
  multa: MultaAvaliada,
  acao: AcaoMulta,
  hoje: Date
): ResultadoAcaoMulta {
  if (FINAIS.has(multa.estado)) {
    return recusa(`A multa já está ${rotulo(multa.estado)}: nada mais pode ser feito nela.`);
  }

  switch (acao.tipo) {
    case 'INDICAR': {
      if (multa.estado === 'PRAZO_PERDIDO') {
        return recusa('Prazo de indicação já vencido: a pontuação ficou com a empresa.');
      }
      if (!AGUARDANDO_INDICACAO.has(multa.estado)) {
        return recusa(`Não é possível indicar condutor numa multa ${rotulo(multa.estado)}.`);
      }
      if (prazoIndicacaoVencido(multa, hoje)) {
        return {
          ok: false,
          motivo: 'Prazo de indicação vencido: a pontuação ficou com a empresa.',
          marcarPrazoPerdido: true
        };
      }
      return { ok: true, estado: 'INDICADA', responsavel: 'MOTORISTA' };
    }

    case 'EMITIR_BOLETO': {
      // O boleto vem depois da indicação resolvida. Emiti-lo antes tiraria a
      // multa da fila de indicação e o prazo correria sem ninguém olhar.
      if (AGUARDANDO_INDICACAO.has(multa.estado)) {
        if (prazoIndicacaoVencido(multa, hoje)) {
          return {
            ok: false,
            motivo: 'Prazo de indicação vencido: registre o prazo perdido antes de emitir o boleto.',
            marcarPrazoPerdido: true
          };
        }
        return recusa('Indique o condutor antes de emitir o boleto: o prazo de indicação ainda está correndo.');
      }
      if (multa.estado === 'BOLETO_EMITIDO') return recusa('O boleto desta multa já foi emitido.');
      return { ok: true, estado: 'BOLETO_EMITIDO' };
    }

    case 'REGISTRAR_PAGAMENTO': {
      if (multa.estado !== 'BOLETO_EMITIDO') {
        return recusa('Só é possível registrar o pagamento depois de emitido o boleto.');
      }
      return { ok: true, estado: 'PAGA' };
    }

    case 'RECORRER': {
      if (multa.estado === 'EM_RECURSO') return recusa('A multa já está em recurso.');
      if (AGUARDANDO_INDICACAO.has(multa.estado)) {
        // Recorrer não suspende o prazo de indicação: resolva a indicação primeiro.
        return recusa('Indique o condutor antes de recorrer: o recurso não suspende o prazo de indicação.');
      }
      return { ok: true, estado: 'EM_RECURSO' };
    }

    case 'RECURSO_DEFERIDO': {
      if (multa.estado !== 'EM_RECURSO') return recusa('Não há recurso em andamento nesta multa.');
      return { ok: true, estado: 'ARQUIVADA' };
    }

    case 'RECURSO_INDEFERIDO': {
      if (multa.estado !== 'EM_RECURSO') return recusa('Não há recurso em andamento nesta multa.');
      return { ok: true, estado: 'BOLETO_EMITIDO' };
    }

    case 'DEFINIR_RESPONSAVEL': {
      if (acao.responsavel === 'MOTORISTA' && multa.motoristaId == null) {
        return recusa('Sem condutor indicado, o valor só pode ficar com a empresa.');
      }
      return { ok: true, estado: multa.estado, responsavel: acao.responsavel };
    }
  }
}

/**
 * Condutor provável: quem tinha a posse do veículo no momento da infração.
 * Sugestão para o gestor confirmar — nunca indicação automática.
 */
export function sugerirCondutor(
  posses: readonly PosseVeiculo[],
  cometidaEm: Date
): PosseVeiculo | null {
  const momento = cometidaEm.getTime();
  const candidatas = posses.filter(
    p => p.inicioEm.getTime() <= momento && (p.fimEm == null || p.fimEm.getTime() >= momento)
  );
  // Posses sobrepostas indicam check-list de retorno esquecido: vale a mais recente.
  candidatas.sort((a, b) => b.inicioEm.getTime() - a.inicioEm.getTime());
  return candidatas[0] ?? null;
}
