/**
 * Raiz do front. Três portas de entrada:
 *
 * - `/fornecedor/:token` — portal do fornecedor, sem conta (link enviado por OS);
 * - `/motorista` — celular do motorista: nome + 3 primeiros dígitos do CPF, veículo e check-list;
 * - o resto — aplicação do gestor (e-mail + senha), com navegação por hash (#/painel, #/os…).
 *
 * Sem sessão, gestor e motorista caem na mesma tela de entrada (`Entrada.tsx`),
 * cada um no seu perfil. A API recusa o que não é da área de quem entrou
 * (`avaliarAcesso`, src/shared/acesso.ts).
 */

import { useEffect, useState } from 'react';
import { api, EVENTO_SESSAO_ENCERRADA, type PainelResposta, type Sessao } from './api.js';
import { Carregando, Icone, Marca, ProvedorToast, type NomeIcone } from './componentes.js';
import { Entrada } from './Entrada.js';
import { Painel } from './vistas/Painel.js';
import { Frota } from './vistas/Frota.js';
import { Ordens } from './vistas/Ordens.js';
import { Multas } from './vistas/Multas.js';
import { Checklists } from './vistas/Checklists.js';
import { Fornecedores, Motoristas } from './vistas/Cadastros.js';
import { AppMotorista } from './motorista/Motorista.js';
import { PortalFornecedorVista } from './fornecedor/Portal.js';

export type Rota = 'painel' | 'frota' | 'checklists' | 'os' | 'multas' | 'fornecedores' | 'motoristas';

const VISTAS: Record<Rota, { titulo: string; subtitulo: string; icone: NomeIcone; rotulo: string }> = {
  painel: { titulo: 'Painel de gestão à vista', subtitulo: 'Custo, disponibilidade e o que exige ação hoje', icone: 'painel', rotulo: 'Painel' },
  frota: { titulo: 'Frota', subtitulo: 'Veículos, status e plano de preventiva', icone: 'frota', rotulo: 'Frota' },
  checklists: { titulo: 'Check-lists', subtitulo: 'Conferência e visto do Setor de Transporte (FOR.TRA.0001 e 0004)', icone: 'checklist', rotulo: 'Check-lists' },
  os: { titulo: 'Ordens de serviço', subtitulo: 'Da solicitação ao recebimento do veículo', icone: 'os', rotulo: 'Ordens (OS)' },
  multas: { titulo: 'Multas', subtitulo: 'O gargalo é o prazo de indicação do condutor', icone: 'multas', rotulo: 'Multas' },
  fornecedores: { titulo: 'Fornecedores', subtitulo: 'Oficinas que recebem OS por link', icone: 'fornecedores', rotulo: 'Fornecedores' },
  motoristas: { titulo: 'Motoristas', subtitulo: 'Cadastro, CNH e acesso pelo CPF', icone: 'motoristas', rotulo: 'Motoristas' }
};

function rotaDoHash(): Rota {
  const r = window.location.hash.replace(/^#\/?/, '') as Rota;
  return r in VISTAS ? r : 'painel';
}

export function App() {
  const caminho = window.location.pathname;
  const token = caminho.match(/^\/fornecedor\/([^/]+)\/?$/)?.[1];

  return (
    <ProvedorToast>
      <div className="fundo" aria-hidden="true">
        <div className="fundo__grade" />
        <div className="fundo__forma fundo__forma--v" />
        <div className="fundo__forma fundo__forma--l" />
        <div className="fundo__forma fundo__forma--a" />
      </div>
      {token ? (
        <PortalFornecedorVista token={decodeURIComponent(token)} />
      ) : caminho.startsWith('/motorista') ? (
        <AppMotorista />
      ) : (
        <AppGestor />
      )}
    </ProvedorToast>
  );
}

function AppGestor() {
  const [rota, setRota] = useState<Rota>(rotaDoHash);
  const [contagem, setContagem] = useState<PainelResposta | null>(null);
  const [sessao, setSessao] = useState<'verificando' | 'entrar' | Sessao['usuario']>('verificando');
  const logado = typeof sessao === 'object';

  useEffect(() => {
    const aoMudar = () => setRota(rotaDoHash());
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);

  const verificarSessao = () => {
    // Sessão de motorista neste navegador não abre a área do gestor: pede o login dele.
    api
      .sessao()
      .then(s => setSessao(s.usuario.papel === 'GESTOR' ? s.usuario : 'entrar'))
      .catch(() => setSessao('entrar'));
  };

  useEffect(verificarSessao, []);

  useEffect(() => {
    // Uma chamada voltou 401 no meio do uso: a sessão venceu (12 h) ou foi encerrada.
    const aoEncerrar = () => setSessao('entrar');
    window.addEventListener(EVENTO_SESSAO_ENCERRADA, aoEncerrar);
    return () => window.removeEventListener(EVENTO_SESSAO_ENCERRADA, aoEncerrar);
  }, []);

  const [versaoSelos, setVersaoSelos] = useState(0);
  useEffect(() => {
    // Selos da barra lateral; recarrega a cada troca de vista e quando uma vista avisa que mudou algo.
    if (!logado) return;
    api.painel().then(setContagem).catch(() => {});
  }, [rota, versaoSelos, logado]);

  useEffect(() => {
    if (logado) document.title = `${VISTAS[rota].titulo} · Transporte Cedro`;
  }, [rota, logado]);

  const irPara = (r: Rota) => {
    window.location.hash = `/${r}`;
  };

  if (sessao === 'verificando') return <Carregando />;
  if (sessao === 'entrar') {
    return (
      <Entrada
        perfilInicial="gestor"
        aoEntrar={perfil => (perfil === 'gestor' ? verificarSessao() : window.location.assign('/motorista'))}
      />
    );
  }

  const sair = () => {
    api.sairDaPlataforma().finally(() => setSessao('entrar'));
  };

  const selos: Partial<Record<Rota, number>> = {
    painel: contagem?.acoesDeHoje.length ?? 0,
    checklists: contagem?.checklistsSemVisto ?? 0,
    os: contagem?.frota.osAguardandoAprovacao ?? 0,
    multas: contagem?.multas.prazoVencendo.length ?? 0
  };

  const vista = VISTAS[rota];

  return (
    <>
      <nav className="lateral" aria-label="Navegação principal">
        <div className="lateral__marca">
          <Marca variante="simbolo" className="lateral__marca-simbolo" />
          <Marca className="lateral__marca-logo" />
        </div>
        <div className="lateral__nav">
          {(Object.keys(VISTAS) as Rota[]).map(r => (
            <a
              key={r}
              href={`#/${r}`}
              className={`lateral__item${rota === r ? ' ativo' : ''}`}
              aria-current={rota === r ? 'page' : undefined}
              title={VISTAS[r].rotulo}
            >
              <span className="lateral__icone">
                <Icone nome={VISTAS[r].icone} />
              </span>
              <span className="lateral__texto">{VISTAS[r].rotulo}</span>
              {!!selos[r] && (
                <span className="lateral__sino" aria-label={`${selos[r]} pendências`}>
                  {selos[r]}
                </span>
              )}
            </a>
          ))}
        </div>
        <div className="lateral__rodape">
          <span className="lateral__usuario" title={sessao.nome}>
            {sessao.nome}
          </span>
          <button type="button" className="lateral__item lateral__sair" onClick={sair} title="Sair">
            <span className="lateral__icone">
              <Icone nome="sair" />
            </span>
            <span className="lateral__texto">Sair</span>
          </button>
        </div>
      </nav>

      <main className="conteudo" key={rota}>
        <header className="cabecalho">
          <div>
            <h1>{vista.titulo}</h1>
            <p>
              {vista.subtitulo}
              {rota === 'painel' && contagem ? ` · exercício de ${contagem.exercicio}` : ''}
            </p>
          </div>
        </header>
        <div className="vista ativa">
          {rota === 'painel' && <Painel irPara={irPara} />}
          {rota === 'frota' && <Frota />}
          {rota === 'checklists' && <Checklists aoMudar={() => setVersaoSelos(v => v + 1)} />}
          {rota === 'os' && <Ordens />}
          {rota === 'multas' && <Multas />}
          {rota === 'fornecedores' && <Fornecedores />}
          {rota === 'motoristas' && <Motoristas />}
        </div>
      </main>
    </>
  );
}
