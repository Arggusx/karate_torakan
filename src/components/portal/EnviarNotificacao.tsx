"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import {
  LIMITE_CORPO,
  LIMITE_TITULO,
  MODELOS,
  VARIAVEIS,
  preencher,
  usaVariavelDeMensalidade,
  type ModeloComunicado,
} from "@/lib/avisos/comunicados";

interface Aluno {
  id: number;
  nome: string;
  turma: string | null;
  emAberto: boolean;
}

interface Resumo {
  destinatarios: number;
  portal: number;
  email: number;
  push: number;
  whatsapp: number;
  ignorados: { nome: string; motivo: string }[];
}

/** Valores de exemplo para a prévia (o envio usa os de cada aluno). */
function exemplo(nome: string): Record<string, string> {
  return {
    nome: nome.split(/\s+/)[0] || "Fulano",
    aluno: nome || "Fulano de Tal",
    link: "torakandojo.com/portal/aluno",
    mes: "dezembro/2026",
    valor: "R$ 69,90",
    vencimento: "10/12",
    situacao: "vence no dia 10/12",
    de_quem: "",
  };
}

/** Botão que abre a janela de envio. */
export function BotaoEnviarNotificacao({ className }: { className?: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button size="sm" className={className} onClick={() => setAberto(true)}>
        Enviar notificação
      </Button>
      <EnviarNotificacao aberto={aberto} onClose={() => setAberto(false)} />
    </>
  );
}

/**
 * Janela de envio de notificação: para todos ou para alunos escolhidos, com
 * mensagem de um modelo ou escrita à mão. Vai por e-mail, push, WhatsApp
 * (quando houver modelo aprovado) e como popup no portal do aluno.
 *
 * `alunoInicial` abre já com um aluno escolhido (botão do financeiro).
 */
export function EnviarNotificacao({
  aberto,
  onClose,
  alunoInicial,
  modeloInicial = "geral",
}: {
  aberto: boolean;
  onClose: () => void;
  alunoInicial?: number;
  modeloInicial?: ModeloComunicado;
}) {
  const toast = useToast();
  const [alunos, setAlunos] = useState<Aluno[] | null>(null);
  const [todos, setTodos] = useState(!alunoInicial);
  const [escolhidos, setEscolhidos] = useState<Set<number>>(
    new Set(alunoInicial ? [alunoInicial] : []),
  );
  const [busca, setBusca] = useState("");
  const [turma, setTurma] = useState("");
  const [modelo, setModelo] = useState<ModeloComunicado>(modeloInicial);
  const [titulo, setTitulo] = useState(MODELOS[modeloInicial].titulo);
  const [corpo, setCorpo] = useState(MODELOS[modeloInicial].corpo);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resumo, setResumo] = useState<Resumo | null>(null);

  useEffect(() => {
    if (!aberto) return;
    // Cada abertura começa do zero.
    setTodos(!alunoInicial);
    setEscolhidos(new Set(alunoInicial ? [alunoInicial] : []));
    setBusca("");
    setTurma("");
    setModelo(modeloInicial);
    setTitulo(MODELOS[modeloInicial].titulo);
    setCorpo(MODELOS[modeloInicial].corpo);
    setConfirmando(false);
    setResumo(null);

    let ativo = true;
    fetch("/api/comunicados", { cache: "no-store" })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ativo) return;
        if (!ok) {
          toast(d.erro ?? "Não foi possível carregar os alunos.", "erro");
          setAlunos([]);
          return;
        }
        setAlunos(d.alunos);
      })
      .catch(() => ativo && setAlunos([]));
    return () => {
      ativo = false;
    };
  }, [aberto, alunoInicial, modeloInicial, toast]);

  const turmas = useMemo(
    () => [...new Set((alunos ?? []).map((a) => a.turma).filter(Boolean) as string[])].sort(),
    [alunos],
  );

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return (alunos ?? []).filter(
      (a) =>
        (!turma || a.turma === turma) && (!termo || a.nome.toLowerCase().includes(termo)),
    );
  }, [alunos, busca, turma]);

  const precisaMensalidade =
    modelo === "mensalidade" ||
    usaVariavelDeMensalidade(titulo) ||
    usaVariavelDeMensalidade(corpo);

  const destinatarios = useMemo(() => {
    const base = todos ? (alunos ?? []) : (alunos ?? []).filter((a) => escolhidos.has(a.id));
    return precisaMensalidade ? base.filter((a) => a.emAberto) : base;
  }, [todos, alunos, escolhidos, precisaMensalidade]);

  function trocarModelo(novo: ModeloComunicado) {
    setModelo(novo);
    setTitulo(MODELOS[novo].titulo);
    setCorpo(MODELOS[novo].corpo);
    setConfirmando(false);
  }

  function alternar(id: number) {
    setEscolhidos((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
    setConfirmando(false);
  }

  function marcarVisiveis(marcar: boolean) {
    setEscolhidos((atual) => {
      const novo = new Set(atual);
      for (const a of filtrados) {
        if (marcar) novo.add(a.id);
        else novo.delete(a.id);
      }
      return novo;
    });
    setConfirmando(false);
  }

  async function enviar() {
    setEnviando(true);
    try {
      const resposta = await fetch("/api/comunicados", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          todos,
          alunoIds: todos ? [] : [...escolhidos],
          modelo,
          titulo,
          corpo,
        }),
      });
      const dados = await resposta.json().catch(() => ({}));
      if (!resposta.ok) {
        toast(dados.erro ?? "Não foi possível enviar.", "erro");
        setConfirmando(false);
        return;
      }
      setResumo(dados.resumo);
      toast("Notificação enviada.");
    } catch {
      toast("Falha de conexão.", "erro");
    } finally {
      setEnviando(false);
    }
  }

  const primeiro = destinatarios[0]?.nome ?? "";
  const previaTitulo = preencher(titulo, exemplo(primeiro));
  const previaCorpo = preencher(corpo, exemplo(primeiro));
  const podeEnviar =
    destinatarios.length > 0 && titulo.trim().length > 0 && corpo.trim().length > 0;

  return (
    <Modal open={aberto} onClose={onClose} titulo="Enviar notificação">
      {resumo ? (
        <div className="space-y-3 text-sm">
          <p className="font-medium text-fg">
            Enviada para {resumo.destinatarios} {resumo.destinatarios === 1 ? "aluno" : "alunos"}.
          </p>
          <ul className="space-y-1 text-xs text-muted">
            <li>No portal (popup): {resumo.portal}</li>
            <li>E-mail: {resumo.email}</li>
            <li>Notificação no celular: {resumo.push}</li>
            <li>WhatsApp: {resumo.whatsapp}</li>
          </ul>
          {resumo.ignorados.length > 0 ? (
            <div className="rounded-md border border-line p-3 text-xs">
              <p className="font-medium text-fg">Ficaram de fora:</p>
              <ul className="mt-1 space-y-0.5 text-muted">
                {resumo.ignorados.map((i) => (
                  <li key={`${i.nome}-${i.motivo}`}>
                    {i.nome}: {i.motivo}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="text-2xs text-subtle">
            Quem não tem e-mail, desligou os e-mails ou não ativou as notificações vê a mensagem
            quando abrir o portal.
          </p>
          <div className="flex justify-end">
            <Button size="sm" onClick={onClose}>
              Fechar
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Para quem */}
          <fieldset className="space-y-2">
            <legend className="label">Para quem</legend>
            <div className="flex flex-wrap gap-2">
              <Escolha ativa={todos} onClick={() => { setTodos(true); setConfirmando(false); }}>
                Todos os alunos{alunos ? ` (${alunos.length})` : ""}
              </Escolha>
              <Escolha ativa={!todos} onClick={() => { setTodos(false); setConfirmando(false); }}>
                Escolher alunos{!todos && escolhidos.size > 0 ? ` (${escolhidos.size})` : ""}
              </Escolha>
            </div>

            {alunoInicial && alunos && !alunos.some((a) => a.id === alunoInicial) ? (
              <p className="text-2xs text-status-warn">
                Este aluno não está nas suas turmas: quem pode notificá-lo é o professor dele ou o
                admin.
              </p>
            ) : null}

            {!todos ? (
              <div className="rounded-md border border-line">
                <div className="flex flex-wrap gap-2 border-b border-line p-2">
                  <input
                    className="input min-w-0 flex-1"
                    placeholder="Buscar aluno"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    aria-label="Buscar aluno"
                  />
                  {turmas.length > 1 ? (
                    <select
                      className="input w-auto"
                      value={turma}
                      onChange={(e) => setTurma(e.target.value)}
                      aria-label="Filtrar por turma"
                    >
                      <option value="">Todas as turmas</option>
                      {turmas.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
                <div className="flex gap-3 px-3 pt-2 text-2xs">
                  <button type="button" className="text-accent hover:underline" onClick={() => marcarVisiveis(true)}>
                    Marcar {busca || turma ? "os da lista" : "todos"}
                  </button>
                  <button type="button" className="text-muted hover:underline" onClick={() => marcarVisiveis(false)}>
                    Desmarcar
                  </button>
                </div>
                <ul className="max-h-52 overflow-y-auto p-1">
                  {alunos === null ? (
                    <li className="px-2 py-2 text-xs text-muted">Carregando…</li>
                  ) : filtrados.length === 0 ? (
                    <li className="px-2 py-2 text-xs text-muted">Nenhum aluno encontrado.</li>
                  ) : (
                    filtrados.map((a) => (
                      <li key={a.id}>
                        <label className="flex cursor-pointer items-center gap-2.5 rounded px-2 py-1.5 text-sm hover:bg-elevated">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-[rgb(var(--accent))]"
                            checked={escolhidos.has(a.id)}
                            onChange={() => alternar(a.id)}
                          />
                          <span className="min-w-0 flex-1 truncate text-fg">{a.nome}</span>
                          {a.emAberto ? (
                            <span className="text-2xs text-status-warn">em aberto</span>
                          ) : null}
                          {a.turma ? <span className="text-2xs text-subtle">{a.turma}</span> : null}
                        </label>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            ) : null}
          </fieldset>

          {/* Mensagem */}
          <fieldset className="space-y-2">
            <legend className="label">Mensagem</legend>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(MODELOS) as ModeloComunicado[]).map((m) => (
                <Escolha key={m} ativa={modelo === m} onClick={() => trocarModelo(m)}>
                  {MODELOS[m].rotulo}
                </Escolha>
              ))}
            </div>
            <p className="text-2xs text-subtle">{MODELOS[modelo].descricao}</p>

            <div>
              <label htmlFor="notificacao-titulo" className="label">
                Título
              </label>
              <input
                id="notificacao-titulo"
                className="input mt-1"
                value={titulo}
                maxLength={LIMITE_TITULO}
                onChange={(e) => { setTitulo(e.target.value); setConfirmando(false); }}
              />
            </div>
            <div>
              <label htmlFor="notificacao-corpo" className="label">
                Texto
              </label>
              <textarea
                id="notificacao-corpo"
                className="input mt-1 min-h-[9rem] py-2"
                value={corpo}
                maxLength={LIMITE_CORPO}
                onChange={(e) => { setCorpo(e.target.value); setConfirmando(false); }}
              />
            </div>
            <details className="text-2xs text-subtle">
              <summary className="cursor-pointer text-muted">
                Campos que mudam para cada aluno
              </summary>
              <ul className="mt-1 space-y-0.5">
                {VARIAVEIS.map((v) => (
                  <li key={v.chave}>
                    <code className="text-fg">{`{${v.chave}}`}</code>: {v.explicacao}
                    {v.soMensalidade ? " (só vai para quem tem mensalidade em aberto)" : ""}
                  </li>
                ))}
              </ul>
            </details>
          </fieldset>

          {/* Prévia */}
          <div className="rounded-md border border-line bg-canvas p-3">
            <p className="text-2xs uppercase tracking-wide text-subtle">
              Prévia{primeiro ? ` para ${primeiro.split(/\s+/)[0]}` : ""}
              {precisaMensalidade ? " (mês e valor de exemplo)" : ""}
            </p>
            <p className="mt-1 text-sm font-medium text-fg">{previaTitulo}</p>
            <p className="mt-1 whitespace-pre-line text-sm text-muted">{previaCorpo}</p>
          </div>

          {precisaMensalidade ? (
            <p className="text-2xs text-status-warn">
              Só quem tem mensalidade em aberto recebe esta mensagem.
            </p>
          ) : null}

          {/* Enviar */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
            {confirmando ? (
              <>
                <span className="mr-auto text-xs text-fg">
                  Enviar para {destinatarios.length}{" "}
                  {destinatarios.length === 1 ? "aluno" : "alunos"}?
                </span>
                <Button size="sm" variant="ghost" onClick={() => setConfirmando(false)} disabled={enviando}>
                  Voltar
                </Button>
                <Button size="sm" onClick={enviar} disabled={enviando}>
                  {enviando ? "Enviando…" : "Confirmar envio"}
                </Button>
              </>
            ) : (
              <>
                <span className="mr-auto text-2xs text-subtle">
                  {destinatarios.length}{" "}
                  {destinatarios.length === 1 ? "aluno vai receber" : "alunos vão receber"}
                </span>
                <Button size="sm" variant="ghost" onClick={onClose}>
                  Cancelar
                </Button>
                <Button size="sm" onClick={() => setConfirmando(true)} disabled={!podeEnviar}>
                  Enviar
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

function Escolha({
  ativa,
  onClick,
  children,
}: {
  ativa: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativa}
      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
        ativa
          ? "border-accent bg-accent/10 text-accent"
          : "border-line text-muted hover:bg-elevated hover:text-fg"
      }`}
    >
      {children}
    </button>
  );
}
