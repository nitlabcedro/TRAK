/** Fornecedores (oficinas, sem conta) e motoristas (nome + 3 primeiros dígitos do CPF). */

import { useState, type FormEvent } from 'react';
import { api, ErroApi, type Motorista } from '../api.js';
import {
  Aviso,
  Carregando,
  ErroCampo,
  Icone,
  Modal,
  Vazio,
  mensagemDeErro,
  useCarregar,
  useToast
} from '../componentes.js';
import { data, diasRestantesTexto } from '../formato.js';
import { diasAte } from '../../shared/dominio.js';
import { cpfValido } from '../../shared/identificacao.js';

/* --------------------------------------------------------- fornecedores */

export function Fornecedores() {
  const { dados: fornecedores, erro, recarregar } = useCarregar(api.fornecedores);
  const [cadastrando, setCadastrando] = useState(false);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!fornecedores) return <Carregando />;

  return (
    <>
      <div className="linha barra-acoes">
        <p className="kpi__nota" style={{ margin: 0 }}>
          Oficinas não têm conta: cada OS direcionada gera um link próprio, enviado pelo canal cadastrado.
        </p>
        <span className="espaco" />
        <button type="button" className="botao botao--primario" onClick={() => setCadastrando(true)}>
          <Icone nome="mais" /> Novo fornecedor
        </button>
      </div>

      {fornecedores.length === 0 ? (
        <Vazio>Nenhum fornecedor cadastrado.</Vazio>
      ) : (
        <div className="grade grade--3">
          {fornecedores.map(f => (
            <div className="cartao" key={f.id}>
              <div className="linha">
                <h3 className="cartao__titulo">{f.nome}</h3>
                <span className="espaco" />
                <span className={`etiqueta ${f.canal === 'WHATSAPP' ? 'et-verde' : 'et-azul'}`}>
                  {f.canal === 'WHATSAPP' ? 'WhatsApp' : 'E-mail'}
                </span>
              </div>
              <p className="kpi__nota" style={{ margin: '.35rem 0 .75rem' }}>{f.especialidade}</p>
              <div className="linha" style={{ fontSize: '.8125rem' }}>
                <span className="mono">{f.contato}</span>
                <span className="espaco" />
                <span className="kpi__nota">{f._count?.ordens ?? 0} OS</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal titulo="Novo fornecedor" aberto={cadastrando} aoFechar={() => setCadastrando(false)}>
        <CadastroFornecedor
          aoSalvar={() => {
            setCadastrando(false);
            recarregar();
          }}
        />
      </Modal>
    </>
  );
}

function CadastroFornecedor({ aoSalvar }: { aoSalvar: () => void }) {
  const toast = useToast();
  const [canal, setCanal] = useState<'EMAIL' | 'WHATSAPP'>('WHATSAPP');
  const [campos, setCampos] = useState<Record<string, string[]>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setEnviando(true);
    setErro(null);
    setCampos({});
    try {
      await api.cadastrarFornecedor({
        nome: String(f.get('nome') ?? ''),
        especialidade: String(f.get('especialidade') ?? ''),
        canal,
        contato: String(f.get('contato') ?? '')
      });
      toast('Fornecedor cadastrado.');
      aoSalvar();
    } catch (err) {
      if (err instanceof ErroApi) setCampos(err.campos);
      setErro(mensagemDeErro(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="formulario" onSubmit={salvar} noValidate>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="campo-grupo">
        <label htmlFor="f-nome">Nome da oficina</label>
        <input id="f-nome" name="nome" className="campo" required />
        <ErroCampo erros={campos.nome} />
      </div>
      <div className="campo-grupo">
        <label htmlFor="f-esp">Especialidade</label>
        <input id="f-esp" name="especialidade" className="campo" placeholder="Mecânica geral, motos, elétrica…" required />
        <ErroCampo erros={campos.especialidade} />
      </div>
      <fieldset className="campo-grupo campo-grupo--opcoes">
        <legend>Canal de envio do link</legend>
        <label className="opcao">
          <input type="radio" name="canal" checked={canal === 'WHATSAPP'} onChange={() => setCanal('WHATSAPP')} /> WhatsApp
        </label>
        <label className="opcao">
          <input type="radio" name="canal" checked={canal === 'EMAIL'} onChange={() => setCanal('EMAIL')} /> E-mail
        </label>
      </fieldset>
      <div className="campo-grupo">
        <label htmlFor="f-contato">{canal === 'WHATSAPP' ? 'WhatsApp com DDD' : 'E-mail'}</label>
        <input
          id="f-contato"
          name="contato"
          className="campo"
          inputMode={canal === 'WHATSAPP' ? 'tel' : 'email'}
          placeholder={canal === 'WHATSAPP' ? '(98) 98000-0000' : 'oficina@exemplo.com.br'}
          required
        />
        <ErroCampo erros={campos.contato} />
      </div>
      <div className="linha formulario__acoes">
        <span className="espaco" />
        <button type="submit" className="botao botao--primario" disabled={enviando}>
          {enviando ? 'Salvando…' : 'Cadastrar fornecedor'}
        </button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------ motoristas */

export function Motoristas() {
  const toast = useToast();
  const { dados: motoristas, erro, recarregar } = useCarregar(api.motoristas);
  const [cadastrando, setCadastrando] = useState(false);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!motoristas) return <Carregando />;

  const hoje = new Date();

  async function desbloquear(m: Motorista) {
    try {
      await api.desbloquearIdentificacao(m.usuario.id);
      toast(`Acesso de ${m.usuario.nome} liberado.`);
      recarregar();
    } catch (e) {
      toast(mensagemDeErro(e));
    }
  }

  return (
    <>
      <div className="linha barra-acoes">
        <p className="kpi__nota" style={{ margin: 0 }}>
          Motoristas entram no celular com o nome e os 3 primeiros dígitos do CPF, e escolhem um veículo disponível.
        </p>
        <span className="espaco" />
        <button type="button" className="botao botao--primario" onClick={() => setCadastrando(true)}>
          <Icone nome="mais" /> Novo motorista
        </button>
      </div>

      {motoristas.length === 0 ? (
        <Vazio>Nenhum motorista cadastrado.</Vazio>
      ) : (
        <div className="tabela-caixa">
          <table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Matrícula</th>
                <th>CPF</th>
                <th>Setor</th>
                <th>CNH</th>
                <th>Acesso</th>
              </tr>
            </thead>
            <tbody>
              {motoristas.map(m => {
                const dias = diasAte(hoje, new Date(m.cnhValidade));
                return (
                  <tr key={m.id}>
                    <td>{m.usuario.nome}</td>
                    <td className="mono">{m.usuario.matricula ?? '—'}</td>
                    <td className="mono">{m.cpfMascarado}</td>
                    <td>{m.setor}</td>
                    <td>
                      <span className="mono">{data(m.cnhValidade)}</span>
                      {dias <= 30 && (
                        <span className={`etiqueta ${dias < 0 ? 'et-vermelha' : 'et-amarela'}`} style={{ marginLeft: '.4rem' }}>
                          {dias < 0 ? 'CNH vencida' : diasRestantesTexto(dias)}
                        </span>
                      )}
                    </td>
                    <td>
                      {m.usuario.bloqueadoAte ? (
                        <span className="linha" style={{ gap: '.4rem' }}>
                          <span className="etiqueta et-vermelha">Bloqueado até {hora(m.usuario.bloqueadoAte)}</span>
                          <button type="button" className="botao botao--secundario botao--pequeno" onClick={() => desbloquear(m)}>
                            Desbloquear
                          </button>
                        </span>
                      ) : (
                        <span className="etiqueta et-verde">Ativo</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal titulo="Novo motorista" aberto={cadastrando} aoFechar={() => setCadastrando(false)}>
        <CadastroMotorista
          aoSalvar={() => {
            setCadastrando(false);
            recarregar();
          }}
        />
      </Modal>
    </>
  );
}

const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** 123.456.789-09 enquanto digita. */
function formatarCpf(valor: string): string {
  const d = valor.replace(/\D/g, '').slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
}

function CadastroMotorista({ aoSalvar }: { aoSalvar: () => void }) {
  const toast = useToast();
  const [cpf, setCpf] = useState('');
  const [campos, setCampos] = useState<Record<string, string[]>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const cpfCompleto = cpf.replace(/\D/g, '').length === 11;
  const cpfInvalido = cpfCompleto && !cpfValido(cpf);

  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setEnviando(true);
    setErro(null);
    setCampos({});
    try {
      await api.cadastrarMotorista({
        nome: String(f.get('nome') ?? ''),
        matricula: String(f.get('matricula') ?? ''),
        cnh: String(f.get('cnh') ?? '').replace(/\D/g, ''),
        cnhValidade: f.get('cnhValidade') ? `${f.get('cnhValidade')}T12:00:00` : undefined,
        setor: String(f.get('setor') ?? ''),
        cpf
      });
      toast('Motorista cadastrado. Ele entra com o nome e os 3 primeiros dígitos do CPF.');
      aoSalvar();
    } catch (err) {
      if (err instanceof ErroApi) setCampos(err.campos);
      setErro(mensagemDeErro(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="formulario" onSubmit={salvar} noValidate>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="grade grade--form">
        <div className="campo-grupo campo-grupo--largo">
          <label htmlFor="c-nome">Nome completo</label>
          <input id="c-nome" name="nome" className="campo" required />
          <ErroCampo erros={campos.nome} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="c-cpf">CPF</label>
          <input
            id="c-cpf"
            className="campo mono"
            inputMode="numeric"
            autoComplete="off"
            placeholder="000.000.000-00"
            value={cpf}
            onChange={e => setCpf(formatarCpf(e.target.value))}
            aria-invalid={cpfInvalido}
            required
          />
          <ErroCampo erros={cpfInvalido ? ['CPF inválido: confira os 11 dígitos.'] : campos.cpf} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="c-mat">Matrícula</label>
          <input id="c-mat" name="matricula" className="campo mono" required />
          <ErroCampo erros={campos.matricula} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="c-setor">Setor</label>
          <input id="c-setor" name="setor" className="campo" required />
          <ErroCampo erros={campos.setor} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="c-cnh">Nº da CNH</label>
          <input id="c-cnh" name="cnh" className="campo mono" inputMode="numeric" maxLength={11} required />
          <ErroCampo erros={campos.cnh} />
        </div>
        <div className="campo-grupo">
          <label htmlFor="c-val">Validade da CNH</label>
          <input id="c-val" name="cnhValidade" type="date" className="campo" required />
          <ErroCampo erros={campos.cnhValidade} />
        </div>
      </div>
      <p className="kpi__nota">
        O motorista entra no celular com o nome e os 3 primeiros dígitos deste CPF. Nas listas, o CPF aparece mascarado.
      </p>
      <div className="linha formulario__acoes">
        <span className="espaco" />
        <button type="submit" className="botao botao--primario" disabled={!cpfCompleto || cpfInvalido || enviando}>
          {enviando ? 'Salvando…' : 'Cadastrar motorista'}
        </button>
      </div>
    </form>
  );
}
