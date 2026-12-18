/** Peças reutilizadas pelas vistas. Todo estilo vem de app.css. */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from 'react';
import { createPortal } from 'react-dom';
import {
  ESTEIRA_OS,
  ROTULO_ESTADO_MULTA,
  ROTULO_ESTADO_OS,
  ROTULO_GRAVIDADE,
  type EstadoMulta,
  type EstadoOS,
  type GravidadeMulta,
  type StatusVeiculo
} from '../shared/dominio.js';
import { ErroApi } from './api.js';

/* ----------------------------------------------------------------- ícones */

const CAMINHOS = {
  painel: 'M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z',
  frota: 'M5 17h14M5 17a2 2 0 1 0 4 0M15 17a2 2 0 1 0 4 0M3 17V9l2-4h11l3 5h2v7',
  os: 'M9 4h6M9 4a2 2 0 0 0-2 2H5v15h14V6h-2a2 2 0 0 0-2-2M9 12h6M9 16h4',
  checklist: 'M9 4h6M9 4a2 2 0 0 0-2 2H5v15h14V6h-2a2 2 0 0 0-2-2M9 14l2 2 4-4',
  multas: 'M12 3l9 16H3zM12 10v4M12 17v.01',
  fornecedores: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z',
  motoristas: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  fechar: 'M18 6 6 18M6 6l12 12',
  alerta: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0',
  info: 'M12 16v-4M12 8h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20',
  mais: 'M12 5v14M5 12h14',
  sair: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  copiar: 'M9 9h11v11H9zM5 15H4V4h11v1',
  folha: 'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10zM2 21c0-3 1.9-5.4 5.1-6',
  email: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3 7l9 6 9-6',
  cadeado: 'M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zM8 11V7a4 4 0 0 1 8 0v4',
  olho: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  olhoFechado: 'M9.9 4.2A9 9 0 0 1 12 4c6.5 0 10 8 10 8a18 18 0 0 1-2.2 3.2M6.6 6.6A17 17 0 0 0 2 12s3.5 8 10 8a9 9 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20',
  usuario: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  chave: 'M15.5 7.5 19 4M21 2l-2 2 3 3-3.5 3.5-3-3M11.4 12.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8z'
} as const;

export type NomeIcone = keyof typeof CAMINHOS;

/**
 * Logo TRAK (arquivos em src/web/public). `clara`: versão branca, para fundo
 * verde ou escuro — o PNG é verde institucional com fundo transparente, e o
 * filtro só o pinta de branco.
 */
export function Marca({ variante = 'completa', clara = false, className = '' }: { variante?: 'completa' | 'simbolo'; clara?: boolean; className?: string }) {
  return (
    <img
      className={`marca marca--${variante}${clara ? ' marca--clara' : ''}${className ? ` ${className}` : ''}`}
      src={variante === 'completa' ? '/trak-logo.png' : '/trak-simbolo.png'}
      alt="TRAK"
      draggable={false}
    />
  );
}

export function Icone({ nome }: { nome: NomeIcone }) {
  return (
    <svg className="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={CAMINHOS[nome]} />
    </svg>
  );
}

/* -------------------------------------------------------------- etiquetas */

const COR_ESTADO_OS: Record<EstadoOS, string> = {
  SOLICITADA: 'et-cinza',
  EM_AVALIACAO: 'et-azul',
  DIRECIONADA: 'et-azul',
  AGUARDANDO_APROVACAO: 'et-amarela',
  AUTORIZADA: 'et-verde',
  EM_EXECUCAO: 'et-laranja',
  CONCLUIDA: 'et-verde',
  ENCERRADA: 'et-escura',
  REPROVADA: 'et-vermelha',
  CANCELADA: 'et-cinza'
};

export function EtiquetaOS({ estado }: { estado: EstadoOS }) {
  return <span className={`etiqueta ${COR_ESTADO_OS[estado]}`}>{ROTULO_ESTADO_OS[estado]}</span>;
}

const COR_ESTADO_MULTA: Record<EstadoMulta, string> = {
  NOVA: 'et-amarela',
  NOTIFICADA: 'et-amarela',
  INDICADA: 'et-azul',
  BOLETO_EMITIDO: 'et-laranja',
  PAGA: 'et-verde',
  PRAZO_PERDIDO: 'et-vermelha',
  EM_RECURSO: 'et-azul',
  ARQUIVADA: 'et-cinza'
};

export function EtiquetaMulta({ estado }: { estado: EstadoMulta }) {
  return <span className={`etiqueta ${COR_ESTADO_MULTA[estado]}`}>{ROTULO_ESTADO_MULTA[estado]}</span>;
}

const COR_GRAVIDADE: Record<GravidadeMulta, string> = {
  LEVE: 'et-cinza',
  MEDIA: 'et-amarela',
  GRAVE: 'et-laranja',
  GRAVISSIMA: 'et-vermelha'
};

export function EtiquetaGravidade({ gravidade }: { gravidade: GravidadeMulta }) {
  return <span className={`etiqueta ${COR_GRAVIDADE[gravidade]}`}>{ROTULO_GRAVIDADE[gravidade]}</span>;
}

const STATUS_VEICULO: Record<StatusVeiculo, [string, string]> = {
  DISPONIVEL: ['Disponível', 'et-verde'],
  MANUTENCAO: ['Em manutenção', 'et-laranja'],
  BLOQUEADO: ['Bloqueado', 'et-vermelha']
};

export function EtiquetaStatus({ status }: { status: StatusVeiculo }) {
  const [rotulo, cor] = STATUS_VEICULO[status];
  return <span className={`etiqueta ${cor}`}>{rotulo}</span>;
}

/** Progresso da OS na esteira feliz. */
export function Esteira({ estado }: { estado: EstadoOS }) {
  const indice = ESTEIRA_OS.indexOf(estado as (typeof ESTEIRA_OS)[number]);
  return (
    <div className="esteira" aria-label={`Etapa atual: ${ROTULO_ESTADO_OS[estado]}`}>
      {ESTEIRA_OS.map((etapa, i) => (
        <span key={etapa} className={i === indice ? 'atual' : indice > i ? 'feito' : ''}>
          {ROTULO_ESTADO_OS[etapa]}
        </span>
      ))}
      {indice === -1 && <span className="atual">{ROTULO_ESTADO_OS[estado]}</span>}
    </div>
  );
}

/* ------------------------------------------------------------------ modal */

export function Modal({
  titulo,
  aberto,
  aoFechar,
  children,
  largo = false
}: {
  titulo: string;
  aberto: boolean;
  aoFechar: () => void;
  children: ReactNode;
  largo?: boolean;
}) {
  const caixa = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const anterior = document.activeElement as HTMLElement | null;
    caixa.current?.focus();
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar();
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('keydown', tecla);
      anterior?.focus();
    };
  }, [aberto, aoFechar]);

  if (!aberto) return null;
  // Portal no body: dentro de .vista (que anima com transform) o position:fixed ficaria preso à vista.
  return createPortal(
    <div className="modal aberto" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="modal__fundo" onClick={aoFechar} />
      <div className={`modal__caixa${largo ? ' modal__caixa--larga' : ''}`} ref={caixa} tabIndex={-1}>
        <button type="button" className="modal__fechar" onClick={aoFechar} aria-label="Fechar">
          <Icone nome="fechar" />
        </button>
        <h2 className="modal__titulo">{titulo}</h2>
        {children}
      </div>
    </div>,
    document.body
  );
}

/* ------------------------------------------------------------------ toast */

const ContextoToast = createContext<(mensagem: string) => void>(() => {});

export function ProvedorToast({ children }: { children: ReactNode }) {
  const [mensagem, setMensagem] = useState<string | null>(null);
  const timer = useRef<number>(undefined);

  const mostrar = useCallback((texto: string) => {
    setMensagem(texto);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMensagem(null), 3200);
  }, []);

  return (
    <ContextoToast.Provider value={mostrar}>
      {children}
      <div className={`toast${mensagem ? ' visivel' : ''}`} role="status" aria-live="polite">
        {mensagem}
      </div>
    </ContextoToast.Provider>
  );
}

export const useToast = () => useContext(ContextoToast);

/* ---------------------------------------------------- avisos e carregamento */

export function Aviso({
  tipo,
  children
}: {
  tipo: 'atencao' | 'erro' | 'info';
  children: ReactNode;
}) {
  return (
    <div className={`aviso aviso--${tipo}`} role={tipo === 'erro' ? 'alert' : undefined}>
      <Icone nome={tipo === 'info' ? 'info' : 'alerta'} />
      <div>{children}</div>
    </div>
  );
}

export const mensagemDeErro = (e: unknown, padrao = 'Algo deu errado. Tente de novo.') =>
  e instanceof ErroApi ? e.message : padrao;

/** Carrega dados da API com estado de carregamento, erro e recarga. */
export function useCarregar<T>(buscar: () => Promise<T>, dependencias: readonly unknown[] = []) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    let vivo = true;
    setErro(null);
    buscar()
      .then(d => vivo && setDados(d))
      .catch(e => vivo && setErro(mensagemDeErro(e, 'Não foi possível carregar os dados.')));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versao, ...dependencias]);

  return { dados, erro, recarregar: () => setVersao(v => v + 1) };
}

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return <p className="kpi__nota" role="status">{texto}</p>;
}

/** Erro de campo do Zod logo abaixo do campo. */
export function ErroCampo({ erros }: { erros?: string[] }) {
  if (!erros?.length) return null;
  return <span className="campo-erro">{erros[0]}</span>;
}

export function Vazio({ children }: { children: ReactNode }) {
  return <div className="vazio">{children}</div>;
}
