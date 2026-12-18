/**
 * Tela de entrada, comum às duas áreas. Layout adaptado das telas de
 * autenticação do Cedro: foto do laboratório à esquerda, cartão à direita.
 *
 * - Gestor: e-mail + senha → área do gestor (`/`).
 * - Motorista: nome na lista + 3 primeiros dígitos do CPF → celular do motorista (`/motorista`),
 *   que segue para a escolha do veículo.
 *
 * Quem entra pelo perfil da outra área é levado para ela.
 */

import { useEffect, useState, type FormEvent } from 'react';
import { api } from './api.js';
import './entrada.css';
import { Icone, Marca, mensagemDeErro, type NomeIcone } from './componentes.js';
import { DIGITOS_CPF_IDENTIFICACAO } from '../shared/identificacao.js';

export type PerfilEntrada = 'gestor' | 'motorista';

const CHAVE_EMAIL_LEMBRADO = 'transporte-cedro:email-gestor';

const TEXTOS: Record<PerfilEntrada, { titulo: string; descricao: string; icone: NomeIcone }> = {
  gestor: {
    titulo: 'Login',
    descricao: 'Área do gestor de transportes: frota, ordens de serviço, check-lists e multas.',
    icone: 'cadeado'
  },
  motorista: {
    titulo: 'Motorista',
    descricao: 'Escolha seu nome e confirme com os 3 primeiros dígitos do seu CPF. Depois você escolhe o veículo.',
    icone: 'usuario'
  }
};

export function Entrada({ perfilInicial, aoEntrar }: { perfilInicial: PerfilEntrada; aoEntrar: (perfil: PerfilEntrada) => void }) {
  const [perfil, setPerfil] = useState<PerfilEntrada>(perfilInicial);
  const texto = TEXTOS[perfil];

  useEffect(() => {
    document.title = 'Entrar · Transporte Cedro';
  }, []);

  return (
    <div className={`entrada entrada--${perfil}`}>
      <aside className="entrada__visual" aria-hidden="true">
        <div className="entrada__visual-veu" />
        <div className="entrada__marca">
          <Marca clara className="entrada__logo" />
          <span className="entrada__marca-traco" />
          <p className="entrada__slogan">Cada veículo cuidado, cada viagem segura.</p>
        </div>
      </aside>

      <main className="entrada__conteudo">
        <section key={perfil} className="entrada-cartao">
          <header className="entrada-cartao__cabecalho">
            <span className="entrada-cartao__icone" aria-hidden="true">
              <Icone nome={texto.icone} />
            </span>
            <h1 className="entrada-cartao__titulo">{texto.titulo}</h1>
            <p className="entrada-cartao__descricao">{texto.descricao}</p>
          </header>

          <div className="entrada-perfil" role="tablist" aria-label="Como você vai entrar">
            {(['gestor', 'motorista'] as const).map(p => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={perfil === p}
                className={`entrada-perfil__opcao${perfil === p ? ' ativa' : ''}`}
                onClick={() => setPerfil(p)}
              >
                {p === 'gestor' ? 'Gestor' : 'Motorista'}
              </button>
            ))}
          </div>

          {perfil === 'gestor' ? <FormGestor aoEntrar={() => aoEntrar('gestor')} /> : <FormMotorista aoEntrar={() => aoEntrar('motorista')} />}

          <footer className="entrada-cartao__rodape">
            <button
              type="button"
              className="entrada-link"
              onClick={() => setPerfil(perfil === 'gestor' ? 'motorista' : 'gestor')}
            >
              {perfil === 'gestor' ? (
                <>
                  <span>É motorista?</span> Entrar com nome e CPF
                </>
              ) : (
                <>
                  <span>É gestor?</span> Entrar com e-mail e senha
                </>
              )}
            </button>
          </footer>
        </section>
      </main>
    </div>
  );
}

/* ----------------------------------------------------------------- gestor */

function lerEmailLembrado(): string {
  try {
    return localStorage.getItem(CHAVE_EMAIL_LEMBRADO) ?? '';
  } catch {
    return '';
  }
}

function FormGestor({ aoEntrar }: { aoEntrar: () => void }) {
  const [email, setEmail] = useState(lerEmailLembrado);
  const [senha, setSenha] = useState('');
  const [lembrar, setLembrar] = useState(() => lerEmailLembrado() !== '');
  const [verSenha, setVerSenha] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: 'erro' | 'info'; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setMensagem(null);
    try {
      await api.entrarGestor({ email: email.trim(), senha });
      try {
        if (lembrar) localStorage.setItem(CHAVE_EMAIL_LEMBRADO, email.trim());
        else localStorage.removeItem(CHAVE_EMAIL_LEMBRADO);
      } catch {
        // Navegador sem armazenamento local: só não lembra o e-mail.
      }
      aoEntrar();
    } catch (err) {
      setMensagem({ tipo: 'erro', texto: mensagemDeErro(err) });
      setSenha('');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="entrada-form" onSubmit={entrar}>
      <div className="entrada-grupo">
        <label htmlFor="entrada-email" className="entrada-grupo__rotulo">
          E-mail corporativo
        </label>
        <div className="entrada-campo">
          <span className="entrada-campo__icone">
            <Icone nome="email" />
          </span>
          <input
            id="entrada-email"
            type="email"
            className="entrada-campo__input"
            placeholder="seu.nome@labcedro.com.br"
            autoComplete="username"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
        </div>
      </div>

      <div className="entrada-grupo">
        <label htmlFor="entrada-senha" className="entrada-grupo__rotulo">
          Senha
        </label>
        <div className="entrada-campo">
          <span className="entrada-campo__icone">
            <Icone nome="cadeado" />
          </span>
          <input
            id="entrada-senha"
            type={verSenha ? 'text' : 'password'}
            className="entrada-campo__input entrada-campo__input--senha"
            placeholder="Digite sua senha"
            autoComplete="current-password"
            required
            value={senha}
            onChange={e => setSenha(e.target.value)}
          />
          <button
            type="button"
            className="entrada-campo__ver"
            onClick={() => setVerSenha(v => !v)}
            aria-label={verSenha ? 'Ocultar senha' : 'Mostrar senha'}
          >
            <Icone nome={verSenha ? 'olhoFechado' : 'olho'} />
          </button>
        </div>
      </div>

      <div className="entrada-opcoes">
        <label className="entrada-opcoes__lembrar">
          <input type="checkbox" checked={lembrar} onChange={e => setLembrar(e.target.checked)} />
          <span>Lembrar meu e-mail</span>
        </label>
        <button
          type="button"
          className="entrada-link"
          onClick={() =>
            setMensagem({ tipo: 'info', texto: 'A senha é redefinida pelo administrador da plataforma. Procure o Setor de Transportes.' })
          }
        >
          Esqueci minha senha
        </button>
      </div>

      {mensagem && (
        <div className={`entrada-mensagem entrada-mensagem--${mensagem.tipo}`} role={mensagem.tipo === 'erro' ? 'alert' : 'status'}>
          {mensagem.texto}
        </div>
      )}

      <button type="submit" className="entrada-enviar" disabled={enviando || !email || !senha}>
        {enviando ? 'Entrando…' : 'Entrar'}
      </button>
    </form>
  );
}

/* -------------------------------------------------------------- motorista */

function FormMotorista({ aoEntrar }: { aoEntrar: () => void }) {
  const [motoristas, setMotoristas] = useState<Array<{ usuarioId: number; nome: string }> | null>(null);
  const [usuarioId, setUsuarioId] = useState<number | ''>('');
  const [cpfInicio, setCpfInicio] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api
      .opcoesIdentificacao()
      .then(o => setMotoristas(o.motoristas))
      .catch(e => setErro(mensagemDeErro(e)));
  }, []);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    if (usuarioId === '') return;
    setEnviando(true);
    setErro(null);
    try {
      await api.identificar({ usuarioId, cpfInicio });
      aoEntrar();
    } catch (err) {
      setErro(mensagemDeErro(err));
      setCpfInicio('');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="entrada-form" onSubmit={entrar}>
      <div className="entrada-grupo">
        <label htmlFor="entrada-nome" className="entrada-grupo__rotulo">
          Seu nome
        </label>
        <div className="entrada-campo entrada-campo--lista">
          <span className="entrada-campo__icone">
            <Icone nome="usuario" />
          </span>
          <select
            id="entrada-nome"
            className="entrada-campo__input"
            required
            disabled={!motoristas}
            value={usuarioId}
            onChange={e => setUsuarioId(e.target.value ? Number(e.target.value) : '')}
          >
            <option value="">{motoristas ? 'Escolha seu nome…' : 'Carregando…'}</option>
            {motoristas?.map(m => (
              <option key={m.usuarioId} value={m.usuarioId}>
                {m.nome}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="entrada-grupo">
        <label htmlFor="entrada-cpf" className="entrada-grupo__rotulo">
          3 primeiros dígitos do CPF
        </label>
        <div className="entrada-campo entrada-campo--curto">
          <span className="entrada-campo__icone">
            <Icone nome="chave" />
          </span>
          <input
            id="entrada-cpf"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            className="entrada-campo__input entrada-campo__input--digitos"
            placeholder="•••"
            maxLength={DIGITOS_CPF_IDENTIFICACAO}
            required
            value={cpfInicio}
            onChange={e => setCpfInicio(e.target.value.replace(/\D/g, '').slice(0, DIGITOS_CPF_IDENTIFICACAO))}
          />
        </div>
        <p className="entrada-grupo__ajuda">Ex.: CPF 123.456.789-09 → digite 123.</p>
      </div>

      {erro && (
        <div className="entrada-mensagem entrada-mensagem--erro" role="alert">
          {erro}
        </div>
      )}

      <button
        type="submit"
        className="entrada-enviar"
        disabled={enviando || usuarioId === '' || cpfInicio.length !== DIGITOS_CPF_IDENTIFICACAO}
      >
        {enviando ? 'Conferindo…' : 'Continuar'}
      </button>
      <p className="entrada-grupo__ajuda entrada-grupo__ajuda--centro">Não consegue entrar? Procure o gestor de transportes.</p>
    </form>
  );
}
