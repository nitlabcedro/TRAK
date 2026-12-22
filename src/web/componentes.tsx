/** Peças reutilizadas pelas vistas. Todo estilo vem de app.css. */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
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
  chave: 'M15.5 7.5 19 4M21 2l-2 2 3 3-3.5 3.5-3-3M11.4 12.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8z',
  lapis: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  enviar: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
  mensagem: 'M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 21l2-5.4A8.4 8.4 0 1 1 21 11.5z'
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

/** Traços das faixas: curva, tom, espessura, ritmo de deriva e de brilho (app.css). */
const TRACOS_FAIXAS = [
  { d: 'M-40 835 C 500 750, 990 915, 1640 700', tom: 'suave', peso: 'grosso', deriva: 'a', brilho: 'a' },
  { d: 'M-40 645 C 390 560, 830 765, 1640 505', tom: 'principal', peso: '', deriva: 'b', brilho: 'b' },
  { d: 'M-40 700 C 430 610, 870 805, 1640 565', tom: 'claro', peso: 'fino', deriva: 'c', brilho: 'c' },
  // Eco no canto de cima, à direita.
  { d: 'M760 -20 C 1030 120, 1270 25, 1640 165', tom: 'suave', peso: 'fino', deriva: 'c', brilho: 'd' },
  { d: 'M880 -40 C 1120 85, 1330 0, 1640 112', tom: 'principal', peso: 'fino', deriva: 'a', brilho: 'e' }
] as const;

/**
 * Faixas onduladas do fundo: tons de verde que correm na horizontal, como
 * rastros de movimento. Ficam no terço de baixo e num traço fino no canto de
 * cima, para não encher a tela. Tudo se mexe devagar: as fitas ondulam, os traços
 * derivam e cada um tem um brilho que corre por ele em ritmo próprio (tudo parado
 * com "reduzir movimento"). Cores só por token, via CSS (app.css).
 */
export function FaixasFundo({ className = '' }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  const tons = ['principal', 'claro', 'suave'] as const;
  const rastro = (tom: (typeof tons)[number]) => `url(#faixas-${tom}-${id})`;
  return (
    <svg
      className={`faixas${className ? ` ${className}` : ''}`}
      viewBox="0 0 1600 900"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {/* Rastro: nasce transparente, ganha cor e se dissolve — a sensação de passagem.
            A cor de cada tom vem de `color` no gradiente (app.css); as paradas usam currentColor. */}
        {tons.map(tom => (
          <linearGradient key={tom} id={`faixas-${tom}-${id}`} className={`faixas__tom--${tom}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="currentColor" stopOpacity="0" />
            <stop offset=".5" stopColor="currentColor" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        ))}
      </defs>

      {/* Duas fitas largas e pálidas: dão corpo sem pesar, e ondulam devagar. */}
      <path className="faixas__fita faixas__fita--pastel" d="M0 690 C 420 600, 820 800, 1600 560 L1600 650 C 830 870, 430 700, 0 790 Z" />
      <path className="faixas__fita faixas__fita--suave" d="M0 770 C 460 690, 920 870, 1600 660 L1600 705 C 930 910, 470 750, 0 815 Z" />

      {/* Traços finos em tons diferentes, quase paralelos: a velocidade. Cada um deriva
          no seu ritmo e tem um brilho próprio, com tempo e atraso diferentes. */}
      {TRACOS_FAIXAS.map(t => (
        <g key={t.d} className={`faixas__deriva faixas__deriva--${t.deriva}`}>
          <path className={`faixas__traco${t.peso ? ` faixas__traco--${t.peso}` : ''}`} stroke={rastro(t.tom)} d={t.d} />
          <path className={`faixas__brilho faixas__brilho--${t.brilho}`} d={t.d} />
        </g>
      ))}
    </svg>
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

/**
 * Esqueleto de carregamento: a página aparece já com a forma que vai ter,
 * em blocos que pulsam, no lugar de um "Carregando…" solto. O texto fica só
 * para leitor de tela.
 */
export type FormaEsqueleto = 'linhas' | 'tabela' | 'painel' | 'detalhe' | 'cartoes' | 'formulario' | 'tela';

/** Larguras fixas para as linhas não parecerem uma grade perfeita. */
const LARGURAS = ['92%', '74%', '84%', '58%', '88%', '66%', '80%'];

function Osso({ largura, altura, className = '' }: { largura?: string; altura?: string; className?: string }) {
  return <span className={`osso ${className}`} style={{ width: largura, height: altura }} />;
}

function OssosLinhas({ quantidade }: { quantidade: number }) {
  return (
    <div className="esqueleto__linhas">
      {Array.from({ length: quantidade }, (_, i) => (
        <Osso key={i} largura={LARGURAS[i % LARGURAS.length]} />
      ))}
    </div>
  );
}

function OssoCartao({ children }: { children: ReactNode }) {
  return <div className="cartao esqueleto__cartao">{children}</div>;
}

function OssosTabela() {
  return (
    <>
      <div className="linha barra-acoes">
        {[4.5, 6, 5.5, 5].map((l, i) => (
          <Osso key={i} className="osso--pilula" largura={`${l}rem`} />
        ))}
        <span className="espaco" />
        <Osso className="osso--botao" largura="9rem" />
      </div>
      <div className="tabela-caixa esqueleto__tabela">
        <div className="esqueleto__tabela-cabeca">
          {[40, 70, 55, 45, 50].map((l, i) => (
            <Osso key={i} largura={`${l}%`} altura=".55rem" />
          ))}
        </div>
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="esqueleto__tabela-linha">
            {[60, 85, 70, 50, 40].map((l, j) => (
              <Osso key={j} largura={`${Math.max(30, l - ((i * 7 + j * 11) % 25))}%`} />
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

function OssosPainel() {
  return (
    <>
      <div className="pendencias">
        {[2, 2, 4].map((linhas, i) => (
          <div key={i} className="pendencia esqueleto__cartao">
            <Osso largura="60%" altura="1rem" />
            <OssosLinhas quantidade={linhas} />
          </div>
        ))}
      </div>
      <Osso largura="7rem" altura=".9rem" className="esqueleto__secao" />
      <div className="kpis">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="kpis__item esqueleto__cartao">
            <Osso largura="62%" altura=".55rem" />
            <Osso largura="70%" altura="1.5rem" className="osso--valor" />
            <Osso largura="80%" altura=".5rem" />
          </div>
        ))}
      </div>
      <Osso largura="5rem" altura=".9rem" className="esqueleto__secao" />
      <div className="grade grade--painel">
        <OssoCartao>
          <Osso largura="35%" altura=".8rem" />
          <Osso largura="100%" altura="16rem" className="osso--area" />
        </OssoCartao>
        <OssoCartao>
          <Osso largura="35%" altura=".8rem" />
          <OssosLinhas quantidade={6} />
        </OssoCartao>
      </div>
    </>
  );
}

function OssosDetalhe() {
  return (
    <div className="esqueleto__detalhe">
      <div className="linha">
        <Osso largura="7rem" altura="1.1rem" />
        <Osso className="osso--pilula" largura="6rem" />
      </div>
      <div className="grade grade--resumo">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="esqueleto__linhas">
            <Osso largura="60%" altura=".5rem" />
            <Osso largura="80%" altura="1rem" />
          </div>
        ))}
      </div>
      <OssosLinhas quantidade={4} />
      <Osso largura="100%" altura="5rem" className="osso--area" />
    </div>
  );
}

function OssosCartoes() {
  return (
    <div className="movel__corpo">
      <Osso largura="55%" altura="1.5rem" />
      <Osso largura="85%" altura=".6rem" />
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="esqueleto__opcao">
          <Osso largura="6rem" altura="1.1rem" />
          <Osso largura="70%" />
          <Osso largura="40%" altura=".5rem" />
        </div>
      ))}
    </div>
  );
}

function OssosFormulario() {
  return (
    <div className="movel__corpo">
      <Osso largura="60%" altura="1.5rem" />
      <Osso largura="100%" altura="var(--alvo-toque)" className="osso--botao" />
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="esqueleto__item">
          <Osso largura={LARGURAS[i % LARGURAS.length]} />
          <div className="linha">
            <Osso className="osso--botao" largura="50%" />
            <Osso className="osso--botao" largura="50%" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** A casca inteira da área do gestor, enquanto a sessão é conferida. */
function OssosTela() {
  return (
    <>
      <div className="esqueleto__lateral">
        <Osso largura="2.75rem" altura="2.75rem" className="osso--redondo" />
        {Array.from({ length: 7 }, (_, i) => (
          <Osso key={i} largura="2.5rem" altura="2.5rem" className="osso--icone" />
        ))}
      </div>
      <main className="conteudo">
        <OssosPainel />
      </main>
    </>
  );
}

export function Esqueleto({
  forma = 'linhas',
  linhas = 3,
  texto = 'Carregando…'
}: {
  forma?: FormaEsqueleto;
  linhas?: number;
  texto?: string;
}) {
  const corpo = {
    linhas: <OssosLinhas quantidade={linhas} />,
    tabela: <OssosTabela />,
    painel: <OssosPainel />,
    detalhe: <OssosDetalhe />,
    cartoes: <OssosCartoes />,
    formulario: <OssosFormulario />,
    tela: <OssosTela />
  }[forma];

  return (
    <div className={`esqueleto esqueleto--${forma}`} role="status" aria-busy="true">
      <span className="oculto-leitor">{texto}</span>
      <div aria-hidden="true">{corpo}</div>
    </div>
  );
}

/** Erro de campo do Zod logo abaixo do campo. */
export function ErroCampo({ erros }: { erros?: string[] }) {
  if (!erros?.length) return null;
  return <span className="campo-erro">{erros[0]}</span>;
}

export function Vazio({ children }: { children: ReactNode }) {
  return <div className="vazio">{children}</div>;
}
