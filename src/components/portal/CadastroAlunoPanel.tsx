"use client";

import { useState } from "react";
import {
  CampoUsuario,
  type StatusUsuario,
} from "@/components/portal/CampoUsuario";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useAcademia } from "@/lib/academiaStore";
import {
  CORES_FAIXA,
  formatarNome,
  getGraduacoes,
  idadePorNascimento,
  normalizarUsuario,
} from "@/services/dataService";

const GRADUACOES = getGraduacoes();

/** Dados para começar o cadastro já preenchido (ex.: um pedido de semana grátis). */
export interface CadastroInicial {
  nome?: string;
  nascimento?: string;
  turmaId?: string;
  telefone?: string;
  email?: string;
  responsavelNome?: string;
  responsavelParentesco?: string;
}

export function CadastroAlunoPanel({
  inicial,
  onCadastrado,
}: {
  inicial?: CadastroInicial;
  /** Chamado depois que o aluno é criado com sucesso. */
  onCadastrado?: () => void;
} = {}) {
  const { turmas, criarAluno } = useAcademia();
  const [nome, setNome] = useState(inicial?.nome ?? "");
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [nascimento, setNascimento] = useState(inicial?.nascimento ?? "");
  const [turmaId, setTurmaId] = useState(inicial?.turmaId ?? turmas[0]?.id ?? "");
  const [faixaId, setFaixaId] = useState(GRADUACOES[0]?.id ?? "");
  const [statusUsuario, setStatusUsuario] = useState<StatusUsuario>("vazio");
  const [erro, setErro] = useState<string | null>(null);
  const [confirmado, setConfirmado] = useState<string | null>(null);

  // A idade deixou de ser digitada: vem da data de nascimento e nunca envelhece
  // errado, porque é recalculada a cada leitura.
  const idadeCalculada = idadePorNascimento(nascimento);
  // Sem data ainda, trata como menor: a maioria dos alunos novos é da turma
  // infantil, e o servidor decide de verdade pela data gravada.
  const menor = idadeCalculada === null || idadeCalculada < 18;

  const [telefone, setTelefone] = useState(inicial?.telefone ?? "");
  const [email, setEmail] = useState(inicial?.email ?? "");
  const [respNome, setRespNome] = useState(inicial?.responsavelNome ?? "");
  const [respParentesco, setRespParentesco] = useState(inicial?.responsavelParentesco ?? "");

  async function cadastrar(event: React.FormEvent) {
    event.preventDefault();
    setErro(null);

    if (!nome.trim()) {
      setErro("Informe o nome completo do aluno.");
      return;
    }

    const graduacao = GRADUACOES.find((item) => item.id === faixaId);

    const resultado = await criarAluno({
      nome: formatarNome(nome),
      usuario,
      senha,
      dataNascimento: nascimento,
      idade: idadeCalculada ?? 0,
      turmaId: turmaId || turmas[0]?.id || "",
      faixa: `${graduacao?.faixa ?? "Branca"} · ${graduacao?.grau ?? "7º Kyu"}`,
      corFaixa: graduacao?.cor ?? CORES_FAIXA.branca,
      progresso: 0,
      proximoExame: "A definir",
      status: "ativo",
      avatarUrl: null,
      frequencia: 0,
      aptoParaExame: false,
      criterios: null,
      contato: menor
        ? {
            responsavelNome: respNome,
            responsavelParentesco: respParentesco,
            responsavelTelefone: telefone,
            responsavelEmail: email,
          }
        : { telefone, email },
    });

    if (!resultado.ok) {
      setErro(resultado.erro ?? "Não foi possível cadastrar.");
      return;
    }

    setConfirmado(`${formatarNome(nome)}|${normalizarUsuario(usuario)}`);
    onCadastrado?.();
    setNome("");
    setUsuario("");
    setSenha("");
    setNascimento("");
    setTelefone("");
    setEmail("");
    setRespNome("");
    setRespParentesco("");
    setStatusUsuario("vazio");
  }

  const usuarioValido = statusUsuario === "livre";
  const [nomeConfirmado, usuarioConfirmado] = (confirmado ?? "").split("|");

  return (
    <>
      <section className="card max-w-2xl">
        <div className="border-b border-line px-4 py-2.5">
          <h2 className="heading-md">Cadastrar novo aluno</h2>
          <p className="mt-0.5 text-xs text-muted">
            O usuário e a senha definidos aqui são as credenciais de acesso ao
            portal.
          </p>
        </div>

        <form onSubmit={cadastrar} className="grid gap-3 p-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="aluno-nome" className="label">
              Nome completo
            </label>
            <input
              id="aluno-nome"
              className="input mt-1"
              value={nome}
              onChange={(event) => setNome(event.target.value)}
              onBlur={() => setNome(formatarNome(nome))}
              placeholder="Nome do aluno"
            />
          </div>

          <CampoUsuario
            id="aluno-usuario"
            nomeCompleto={nome}
            valor={usuario}
            onChange={setUsuario}
            onStatus={setStatusUsuario}
          />

          <div>
            <label htmlFor="aluno-senha" className="label">
              Senha de acesso
            </label>
            <input
              id="aluno-senha"
              type="text"
              className="input mt-1"
              value={senha}
              onChange={(event) => setSenha(event.target.value)}
              placeholder="Mínimo de 8 caracteres"
            />
            <p className="mt-1 text-2xs text-subtle">
              Combine a senha com o aluno ou o responsável.
            </p>
          </div>

          <div>
            <label htmlFor="aluno-nascimento" className="label">
              Data de nascimento
            </label>
            <input
              id="aluno-nascimento"
              type="date"
              className="input mt-1"
              value={nascimento}
              max={new Date().toISOString().slice(0, 10)}
              onChange={(event) => setNascimento(event.target.value)}
            />
            <p className="mt-1 text-2xs text-subtle">
              {idadeCalculada !== null
                ? `${idadeCalculada} anos — a idade é calculada a partir daqui.`
                : "A idade do aluno é calculada a partir desta data."}
            </p>
          </div>

          {/* Menor de idade: o contato é do responsável. Maior: do próprio
              aluno. O aceite de WhatsApp não é marcado aqui — quem aceita é o
              titular (ou o responsável) em Minha conta. */}
          {menor ? (
            <>
              <div>
                <label htmlFor="aluno-resp-nome" className="label">
                  Nome do responsável
                </label>
                <input
                  id="aluno-resp-nome"
                  className="input mt-1"
                  value={respNome}
                  onChange={(event) => setRespNome(event.target.value)}
                  maxLength={120}
                />
              </div>
              <div>
                <label htmlFor="aluno-resp-parentesco" className="label">
                  Parentesco
                </label>
                <input
                  id="aluno-resp-parentesco"
                  className="input mt-1"
                  value={respParentesco}
                  onChange={(event) => setRespParentesco(event.target.value)}
                  placeholder="Mãe, pai, avó…"
                  maxLength={40}
                />
              </div>
            </>
          ) : null}

          <div>
            <label htmlFor="aluno-contato" className="label">
              {menor ? "Telefone do responsável" : "Telefone do aluno"}
            </label>
            <input
              id="aluno-contato"
              type="tel"
              inputMode="tel"
              className="input mt-1"
              value={telefone}
              onChange={(event) => setTelefone(event.target.value)}
              placeholder="(82) 99999-0000"
            />
          </div>

          <div className={menor ? "" : "sm:col-span-2"}>
            <label htmlFor="aluno-email" className="label">
              {menor ? "E-mail do responsável" : "E-mail do aluno"}
            </label>
            <input
              id="aluno-email"
              type="email"
              className="input mt-1"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={menor ? "responsavel@email.com" : "aluno@email.com"}
            />
            <p className="mt-1 text-2xs text-subtle">
              Não é usado para entrar: serve para contato e para os avisos de
              mensalidade.
            </p>
          </div>

          <div>
            <label htmlFor="aluno-turma" className="label">
              Turma
            </label>
            <select
              id="aluno-turma"
              className="input mt-1"
              value={turmaId}
              onChange={(event) => setTurmaId(event.target.value)}
            >
              {turmas.map((turma) => (
                <option key={turma.id} value={turma.id}>
                  {turma.nome} · {turma.faixaEtaria}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="aluno-faixa" className="label">
              Faixa inicial
            </label>
            <select
              id="aluno-faixa"
              className="input mt-1"
              value={faixaId}
              onChange={(event) => setFaixaId(event.target.value)}
            >
              {GRADUACOES.map((graduacao) => (
                <option key={graduacao.id} value={graduacao.id}>
                  {graduacao.faixa} · {graduacao.grau}
                </option>
              ))}
            </select>
          </div>

          {erro ? (
            <p className="rounded-md border border-status-bad/40 bg-status-bad/10 px-3 py-2 text-xs text-status-bad sm:col-span-2">
              {erro}
            </p>
          ) : null}

          <div className="flex items-center gap-3 sm:col-span-2">
            <Button type="submit" size="sm" disabled={!usuarioValido}>
              Cadastrar aluno
            </Button>
            {statusUsuario === "ocupado" ? (
              <span className="text-2xs text-status-bad">
                Escolha um nome de usuário livre para continuar.
              </span>
            ) : null}
          </div>
        </form>
      </section>

      <Modal
        open={confirmado !== null}
        onClose={() => setConfirmado(null)}
        titulo="Aluno cadastrado"
      >
        <p className="text-sm text-muted">
          {nomeConfirmado} foi matriculado e já pode entrar no portal com o
          usuário{" "}
          <span className="font-mono font-medium text-fg">
            {usuarioConfirmado}
          </span>
          .
        </p>
        <Button size="sm" className="mt-4" onClick={() => setConfirmado(null)}>
          Fechar
        </Button>
      </Modal>
    </>
  );
}
