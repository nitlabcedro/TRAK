/** Fornecedores (oficinas, sem conta) e motoristas (nome + senha, que o gestor redefine). */

import { useState, type FormEvent } from 'react';
import { api, ErroApi, type Fornecedor, type Motorista } from '../api.js';
import {
  Aviso,
  Esqueleto,
  ErroCampo,
  EtiquetaOS,
  Icone,
  Modal,
  Vazio,
  mensagemDeErro,
  useCarregar,
  useToast
} from '../componentes.js';
import { brl, data, diasRestantesTexto, num, plural } from '../formato.js';
import { diasAte, type CanalFornecedor } from '../../shared/dominio.js';
import { TAMANHO_MINIMO_SENHA, cpfValido, problemaNaSenha } from '../../shared/identificacao.js';

/* --------------------------------------------------------- fornecedores */

const rotuloCanal = (canal: CanalFornecedor) => (canal === 'WHATSAPP' ? 'WhatsApp' : 'E-mail');

export function Fornecedores() {
  const { dados: fornecedores, erro, recarregar } = useCarregar(api.todosFornecedores);
  const [cadastrando, setCadastrando] = useState(false);
  const [aberto, setAberto] = useState<number | null>(null);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!fornecedores) return <Esqueleto forma="cartoes" />;

  const ativos = fornecedores.filter(f => f.ativo);
  const inativos = fornecedores.filter(f => !f.ativo);

  const cartao = (f: Fornecedor) => (
    <button
      type="button"
      className={`cartao cartao--clicavel${f.ativo ? '' : ' cartao--inativo'}`}
      key={f.id}
      onClick={() => setAberto(f.id)}
      aria-label={`Abrir ficha de ${f.nome}`}
    >
      <div className="linha">
        <h3 className="cartao__titulo">{f.nome}</h3>
        <span className="espaco" />
        <span className={`etiqueta ${f.canal === 'WHATSAPP' ? 'et-verde' : 'et-azul'}`}>{rotuloCanal(f.canal)}</span>
      </div>
      <p className="kpi__nota" style={{ margin: '.35rem 0 .75rem' }}>{f.especialidade}</p>
      <div className="linha" style={{ fontSize: '.8125rem' }}>
        <span className="mono">{f.contato}</span>
        <span className="espaco" />
        <span className="kpi__nota">{f._count?.ordens ?? 0} OS</span>
      </div>
    </button>
  );

  return (
    <>
      <div className="linha barra-acoes">
        <span className="espaco" />
        <button type="button" className="botao botao--primario" onClick={() => setCadastrando(true)}>
          <Icone nome="mais" /> Novo fornecedor
        </button>
      </div>

      {ativos.length === 0 ? <Vazio>Nenhum fornecedor ativo.</Vazio> : <div className="grade grade--3">{ativos.map(cartao)}</div>}

      {inativos.length > 0 && (
        <>
          <div className="secao-titulo">
            <h2>Inativos</h2>
            <span>Não aparecem na hora de direcionar uma OS. O histórico continua guardado.</span>
          </div>
          <div className="grade grade--3">{inativos.map(cartao)}</div>
        </>
      )}

      <Modal titulo="Novo fornecedor" aberto={cadastrando} aoFechar={() => setCadastrando(false)}>
        <p className="modal__apoio">
          A oficina não precisa de conta: cada OS direcionada gera um link próprio, enviado pelo canal cadastrado.
        </p>
        <CadastroFornecedor
          aoSalvar={() => {
            setCadastrando(false);
            recarregar();
          }}
        />
      </Modal>

      <Modal
        titulo={fornecedores.find(f => f.id === aberto)?.nome ?? 'Fornecedor'}
        aberto={aberto !== null}
        aoFechar={() => setAberto(null)}
        largo
      >
        {aberto !== null && <FichaFornecedor key={aberto} id={aberto} aoMudar={recarregar} />}
      </Modal>
    </>
  );
}

/** Desempenho, OS recebidas, edição e ativação de uma oficina. */
function FichaFornecedor({ id, aoMudar }: { id: number; aoMudar: () => void }) {
  const toast = useToast();
  const { dados: ficha, erro, recarregar } = useCarregar(() => api.fichaFornecedor(id), [id]);
  const [editando, setEditando] = useState(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [mudando, setMudando] = useState(false);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!ficha) return <Esqueleto forma="detalhe" />;

  if (editando) {
    return (
      <CadastroFornecedor
        inicial={ficha}
        aoCancelar={() => setEditando(false)}
        aoSalvar={() => {
          setEditando(false);
          recarregar();
          aoMudar();
        }}
      />
    );
  }

  async function alternarAtivo() {
    if (!ficha) return;
    setMudando(true);
    setErroAcao(null);
    try {
      await api.ativarFornecedor(ficha.id, !ficha.ativo);
      toast(ficha.ativo ? `${ficha.nome} desativado.` : `${ficha.nome} reativado.`);
      recarregar();
      aoMudar();
    } catch (err) {
      setErroAcao(mensagemDeErro(err));
    } finally {
      setMudando(false);
    }
  }

  const ind = ficha.indicadores;
  const desvio = ind.orcadoVsRealizado;
  const sinal = (v: number) => (v > 0 ? '+' : '');

  return (
    <div className="ficha-fornecedor">
      <div className="linha ficha-fornecedor__topo">
        <span className={`etiqueta ${ficha.canal === 'WHATSAPP' ? 'et-verde' : 'et-azul'}`}>{rotuloCanal(ficha.canal)}</span>
        <span className="mono">{ficha.contato}</span>
        <span className="kpi__nota">· {ficha.especialidade}</span>
        {!ficha.ativo && <span className="etiqueta et-cinza">Inativo</span>}
        <span className="espaco" />
        <button type="button" className="botao botao--secundario botao--pequeno" onClick={() => setEditando(true)}>
          <Icone nome="lapis" /> Editar
        </button>
        <button
          type="button"
          className={`botao botao--pequeno ${ficha.ativo ? 'botao--perigo' : 'botao--secundario'}`}
          onClick={alternarAtivo}
          disabled={mudando}
        >
          {ficha.ativo ? 'Desativar' : 'Reativar'}
        </button>
      </div>
      {erroAcao && <Aviso tipo="erro">{erroAcao}</Aviso>}

      <div className="grade grade--kpi" style={{ marginTop: '1rem' }}>
        <div className="cartao">
          <div className="rotulo">Custo realizado</div>
          <div className="kpi__valor">{brl(ind.custoRealizado)}</div>
          <div className="kpi__nota">
            {plural(ind.encerradas, 'OS encerrada', 'OS encerradas')} com nota fiscal
          </div>
        </div>
        <div className="cartao">
          <div className="rotulo">Ticket médio</div>
          <div className="kpi__valor">{ind.ticketMedio === null ? '—' : brl(ind.ticketMedio)}</div>
          <div className="kpi__nota">Custo realizado ÷ OS encerradas</div>
        </div>
        <div className="cartao">
          <div className="rotulo">Prazo médio</div>
          <div className="kpi__valor">
            {ind.diasMediosAteConclusao === null ? '—' : `${num(ind.diasMediosAteConclusao)} d`}
          </div>
          <div className="kpi__nota">Do direcionamento à conclusão</div>
        </div>
        <div className="cartao">
          <div className="rotulo">Orçado × realizado</div>
          <div className={`kpi__valor${desvio && desvio.percentual > 0 ? ' kpi__valor--alerta' : ''}`}>
            {desvio ? `${sinal(desvio.percentual)}${num(desvio.percentual)}%` : '—'}
          </div>
          <div className="kpi__nota">
            {desvio
              ? `${sinal(desvio.diferenca)}${brl(desvio.diferenca)} sobre ${brl(desvio.orcado)} orçados`
              : 'Sem OS encerrada com orçamento'}
          </div>
        </div>
        <div className="cartao">
          <div className="rotulo">Em andamento</div>
          <div className="kpi__valor">{ind.emAndamento}</div>
          <div className="kpi__nota">De {plural(ind.total, 'OS recebida', 'OS recebidas')}</div>
        </div>
      </div>

      <div className="secao-titulo">
        <h2>Ordens de serviço</h2>
        <span>Orçado não entra no custo: só o realizado, com nota fiscal, na OS encerrada.</span>
      </div>
      {ficha.ordens.length === 0 ? (
        <Vazio>Esta oficina ainda não recebeu nenhuma OS.</Vazio>
      ) : (
        <div className="tabela-caixa">
          <table>
            <thead>
              <tr>
                <th>OS</th>
                <th>Veículo</th>
                <th>Estado</th>
                <th>Direcionada</th>
                <th>Concluída</th>
                <th className="num">Orçado</th>
                <th className="num">Realizado</th>
              </tr>
            </thead>
            <tbody>
              {ficha.ordens.map(o => (
                <tr key={o.id}>
                  <td className="mono" title={o.descricao}>
                    {o.numero}
                  </td>
                  <td>
                    <span className="mono">{o.veiculo.placa}</span> <span className="kpi__nota">{o.veiculo.modelo}</span>
                  </td>
                  <td>
                    <EtiquetaOS estado={o.estado} />
                  </td>
                  <td className="mono">{data(o.direcionadaEm)}</td>
                  <td className="mono">{data(o.concluidaEm)}</td>
                  <td className="num mono">{o.valorOrcado === null ? '—' : brl(o.valorOrcado)}</td>
                  <td className="num mono">{o.valorRealizado === null ? '—' : brl(o.valorRealizado)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function CadastroFornecedor({
  inicial,
  aoSalvar,
  aoCancelar
}: {
  /** Presente: edita este fornecedor. Ausente: cadastra um novo. */
  inicial?: Fornecedor;
  aoSalvar: () => void;
  aoCancelar?: () => void;
}) {
  const toast = useToast();
  const [canal, setCanal] = useState<CanalFornecedor>(inicial?.canal ?? 'WHATSAPP');
  const [campos, setCampos] = useState<Record<string, string[]>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const corpo = {
      nome: String(f.get('nome') ?? ''),
      especialidade: String(f.get('especialidade') ?? ''),
      canal,
      contato: String(f.get('contato') ?? '')
    };
    setEnviando(true);
    setErro(null);
    setCampos({});
    try {
      if (inicial) {
        await api.editarFornecedor(inicial.id, corpo);
        toast('Fornecedor atualizado.');
      } else {
        await api.cadastrarFornecedor(corpo);
        toast('Fornecedor cadastrado.');
      }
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
        <input id="f-nome" name="nome" className="campo" defaultValue={inicial?.nome} required />
        <ErroCampo erros={campos.nome} />
      </div>
      <div className="campo-grupo">
        <label htmlFor="f-esp">Especialidade</label>
        <input
          id="f-esp"
          name="especialidade"
          className="campo"
          placeholder="Mecânica geral, motos, elétrica…"
          defaultValue={inicial?.especialidade}
          required
        />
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
          defaultValue={inicial && inicial.canal === canal ? inicial.contato : undefined}
          key={canal}
          required
        />
        <ErroCampo erros={campos.contato} />
        {inicial && <span className="kpi__nota">Links já enviados continuam valendo: o link é da OS, não do contato.</span>}
      </div>
      <div className="linha formulario__acoes">
        <span className="espaco" />
        {aoCancelar && (
          <button type="button" className="botao botao--secundario" onClick={aoCancelar}>
            Cancelar
          </button>
        )}
        <button type="submit" className="botao botao--primario" disabled={enviando}>
          {enviando ? 'Salvando…' : inicial ? 'Salvar alterações' : 'Cadastrar fornecedor'}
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
  const [redefinindo, setRedefinindo] = useState<Motorista | null>(null);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!motoristas) return <Esqueleto forma="tabela" />;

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
                <th>
                  <span className="oculto-leitor">Senha</span>
                </th>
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
                    <td>
                      <button
                        type="button"
                        className="botao botao--secundario botao--pequeno"
                        onClick={() => setRedefinindo(m)}
                      >
                        <Icone nome="chave" /> Redefinir senha
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal titulo="Redefinir senha" aberto={redefinindo != null} aoFechar={() => setRedefinindo(null)}>
        {redefinindo && (
          <RedefinirSenha
            motorista={redefinindo}
            aoSalvar={() => {
              setRedefinindo(null);
              recarregar();
            }}
          />
        )}
      </Modal>

      <Modal titulo="Novo motorista" aberto={cadastrando} aoFechar={() => setCadastrando(false)}>
        <p className="modal__apoio">
          O motorista entra no celular com o nome e a senha, e escolhe um veículo disponível. Todos começam com a senha padrão.
        </p>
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
      toast('Motorista cadastrado. Ele entra com o nome e a senha padrão.');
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
        O motorista entra no celular com o nome e a senha padrão; você pode redefinir a senha dele depois. Nas listas, o CPF aparece mascarado.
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

/**
 * O gestor digita a nova senha e a passa para o motorista. A regra de tamanho
 * é a mesma do servidor (problemaNaSenha, em shared/). Redefinir também
 * desfaz um bloqueio por tentativas erradas.
 */
function RedefinirSenha({ motorista, aoSalvar }: { motorista: Motorista; aoSalvar: () => void }) {
  const toast = useToast();
  const [senha, setSenha] = useState('');
  const [ver, setVer] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const problema = senha ? problemaNaSenha(senha) : null;

  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (problemaNaSenha(senha)) return;
    setEnviando(true);
    setErro(null);
    try {
      await api.redefinirSenha(motorista.usuario.id, senha);
      toast(`Senha de ${motorista.usuario.nome} redefinida.`);
      aoSalvar();
    } catch (err) {
      setErro(mensagemDeErro(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="formulario" onSubmit={salvar} noValidate>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <p className="kpi__nota" style={{ margin: 0 }}>
        Nova senha de <strong>{motorista.usuario.nome}</strong>. Passe a senha para o motorista: ele entra com ela no
        celular.
      </p>
      <div className="campo-grupo">
        <label htmlFor="r-senha">Nova senha</label>
        <div className="linha" style={{ gap: '.5rem' }}>
          <input
            id="r-senha"
            className="campo mono"
            type={ver ? 'text' : 'password'}
            autoComplete="new-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={senha}
            onChange={e => setSenha(e.target.value)}
            aria-invalid={problema != null}
            aria-describedby="r-senha-ajuda"
            autoFocus
            required
          />
          <button type="button" className="botao botao--secundario" onClick={() => setVer(v => !v)}>
            <Icone nome={ver ? 'olhoFechado' : 'olho'} /> {ver ? 'Ocultar' : 'Mostrar'}
          </button>
        </div>
        <ErroCampo erros={problema ? [problema] : undefined} />
        <span id="r-senha-ajuda" className="kpi__nota">
          {problema ? '' : `Pelo menos ${TAMANHO_MINIMO_SENHA} caracteres. `}Se o acesso estiver bloqueado por tentativas
          erradas, ele é liberado junto.
        </span>
      </div>
      <div className="linha formulario__acoes">
        <span className="espaco" />
        <button type="submit" className="botao botao--primario" disabled={!senha || problema != null || enviando}>
          {enviando ? 'Salvando…' : 'Redefinir senha'}
        </button>
      </div>
    </form>
  );
}
