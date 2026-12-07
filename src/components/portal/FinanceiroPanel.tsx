"use client";

import { IconeFaixa } from "@/components/ui/IconeFaixa";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CampoBusca, paraBusca } from "@/components/portal/CampoBusca";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { useAcademia } from "@/lib/academiaStore";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Paginacao } from "@/components/ui/Paginacao";
import { SkeletonTable } from "@/components/ui/Skeleton";
import { TBody, TD, TH, THead, TR, Table } from "@/components/ui/Table";
import { useToast } from "@/components/ui/Toast";
import { diasEntre, hojeNaAcademia } from "@/lib/datas";
import { noPortal } from "@/lib/enderecos";
import { linkWhatsapp, textoWhatsappManual } from "@/lib/avisos/textos";
import { EnviarNotificacao } from "@/components/portal/EnviarNotificacao";

const POR_PAGINA = 10;

const FORMAS = [
  { valor: "dinheiro", label: "Dinheiro (espécie)" },
  { valor: "pix_presencial", label: "PIX direto ao professor/admin" },
  { valor: "transferencia", label: "Transferência / depósito" },
];

const ROTULO_FORMA: Record<string, string> = {
  dinheiro: "Dinheiro",
  pix_presencial: "PIX presencial",
  transferencia: "Transferência",
  pix: "PIX (portal)",
  credit_card: "Cartão (portal)",
  stripe: "Cartão (portal)",
};

interface LinhaSituacao {
  aluno_id: number;
  nome: string;
  usuario: string | null;
  financial_status: "ativo" | "pendente" | "atrasado";
  em_aberto: number;
  total_aberto_centavos: number;
  competencia_mais_antiga: string | null;
  vencimento_mais_antigo: string | null;
  valor_mais_antigo_centavos: number | null;
  conta_teste: boolean;
  avisos_piloto: boolean;
  whatsapp: { telefone: string; saudacao: string; aluno: string | null } | null;
}

/** Dias desde o vencimento mais antigo em aberto (0 se nada venceu). */
function diasDeAtraso(linha: LinhaSituacao, hoje: string): number {
  if (linha.em_aberto === 0 || !linha.vencimento_mais_antigo) return 0;
  return Math.max(0, diasEntre(linha.vencimento_mais_antigo, hoje));
}

function situacaoDaLinha(linha: LinhaSituacao, hoje: string) {
  if (linha.em_aberto === 0) return "ativo" as const;
  return diasDeAtraso(linha, hoje) > 0 ? ("atrasado" as const) : ("pendente" as const);
}

/** Link absoluto do portal, para o texto do WhatsApp. */
function linkDoPortal(): string {
  const url = noPortal("/portal/aluno");
  return url.startsWith("/") && typeof window !== "undefined" ? `${window.location.origin}${url}` : url;
}

/** Botão "Avisar no WhatsApp": abre o WhatsApp do próprio professor com o texto pronto. */
function BotaoWhatsapp({ linha, className }: { linha: LinhaSituacao; className?: string }) {
  if (!linha.whatsapp || linha.em_aberto === 0 || !linha.competencia_mais_antiga) return null;
  const texto = textoWhatsappManual({
    saudacao: linha.whatsapp.saudacao,
    aluno: linha.whatsapp.aluno,
    competencia: linha.competencia_mais_antiga,
    vencimento: linha.vencimento_mais_antigo ?? linha.competencia_mais_antiga,
    valorCentavos: linha.valor_mais_antigo_centavos ?? linha.total_aberto_centavos,
    mesesEmAberto: linha.em_aberto,
    linkPortal: linkDoPortal(),
  });
  return (
    <a
      href={linkWhatsapp(linha.whatsapp.telefone, texto)}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center justify-center rounded-md border border-line px-2.5 py-1 text-2xs font-medium text-fg hover:bg-elevated ${className ?? ""}`}
      title="Abre o WhatsApp deste aparelho com a mensagem pronta"
    >
      Avisar no WhatsApp
    </a>
  );
}

interface Cobranca {
  id: number;
  competencia: string;
  valor_centavos: number;
  vencimento: string;
  status: string;
  pago_em: string | null;
  payment_method: string | null;
  observacao: string | null;
  provedor?: string | null;
}

/**
 * Painel financeiro do professor e do admin.
 *
 * O pagamento é voluntário: o aluno pode pagar em espécie, no PIX pessoal do
 * professor ou pelo portal. Esta tela é onde professor e admin dão baixa no
 * que foi recebido fora do sistema — e desfazem lançamentos errados.
 */
export function FinanceiroPanel({
  busca,
  turmaFiltro,
  diaFiltro,
}: {
  busca: string;
  turmaFiltro: string;
  /** Nome do dia ("Terça") ou "todos". */
  diaFiltro: string;
}) {
  const toast = useToast();
  // A visão financeira vem da própria API; faixa e turma vêm do estado da
  // academia. Cruzar os dois pelo id é o que permite filtrar por dia de aula
  // aqui também, e mostrar a mesma informação geral das duas telas.
  const { alunos, turmas, sessao } = useAcademia();
  const ehAdmin = sessao?.perfil === "admin";
  const hoje = hojeNaAcademia();
  const [soAtrasados, setSoAtrasados] = useState(false);

  const [linhas, setLinhas] = useState<LinhaSituacao[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pagina, setPagina] = useState(1);
  const [alunoAberto, setAlunoAberto] = useState<LinhaSituacao | null>(null);

  const porId = useMemo(
    () => new Map(alunos.map((aluno) => [aluno.id, aluno])),
    [alunos],
  );
  const turmaPorId = useMemo(
    () => new Map(turmas.map((turma) => [turma.id, turma])),
    [turmas],
  );

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const resposta = await fetch("/api/financeiro/overview", {
        cache: "no-store",
      });
      const dados = await resposta.json();
      if (!resposta.ok) throw new Error(dados.erro ?? "Falha ao carregar.");
      setLinhas(dados.alunos);
    } catch (falha) {
      setErro(
        falha instanceof Error
          ? falha.message
          : "Não foi possível carregar o financeiro.",
      );
      setLinhas([]);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const filtradas = useMemo(() => {
    const alvo = paraBusca(busca.trim());
    if (!linhas) return [];
    return linhas.filter((linha) => {
      const aluno = porId.get(String(linha.aluno_id));
      const naTurma =
        turmaFiltro === "todas" || aluno?.turmaId === turmaFiltro;
      const diasDaTurma =
        turmaPorId.get(aluno?.turmaId ?? "")?.dias ?? [];
      const noDia =
        diaFiltro === "todos" ||
        diasDaTurma.some((dia) =>
          paraBusca(dia).startsWith(paraBusca(diaFiltro)),
        );
      const combina =
        !alvo ||
        paraBusca(linha.nome).includes(alvo) ||
        paraBusca(linha.usuario ?? "").includes(alvo);
      const atraso = !soAtrasados || diasDeAtraso(linha, hoje) > 0;
      return naTurma && noDia && combina && atraso;
    });
  }, [linhas, busca, turmaFiltro, diaFiltro, porId, turmaPorId, soAtrasados, hoje]);

  useEffect(() => setPagina(1), [busca, turmaFiltro, diaFiltro, soAtrasados]);

  const visiveis = filtradas.slice(
    (pagina - 1) * POR_PAGINA,
    pagina * POR_PAGINA,
  );

  // Contas de teste aparecem (para dar baixa nelas), mas não entram nos totais.
  const reais = filtradas.filter((linha) => !linha.conta_teste);
  const totalAberto = reais.reduce(
    (soma, linha) => soma + linha.total_aberto_centavos,
    0,
  );
  const atrasados = (linhas ?? []).filter(
    (linha) => !linha.conta_teste && diasDeAtraso(linha, hoje) > 0,
  ).length;

  if (linhas === null) return <SkeletonTable rows={6} />;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-2xl text-xs text-muted">
          O pagamento é voluntário: o aluno pode pagar em espécie, no PIX
          pessoal do professor ou pelo portal. Use “Mensalidades” para dar baixa
          no que foi recebido fora do sistema.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-2xs text-fg">
            <input
              type="checkbox"
              className="h-3.5 w-3.5 accent-[rgb(var(--accent))]"
              checked={soAtrasados}
              onChange={(e) => setSoAtrasados(e.target.checked)}
            />
            Só em atraso{atrasados > 0 ? ` (${atrasados})` : ""}
          </label>
          <span className="text-2xs tabular-nums text-subtle">
            {reais.filter((l) => l.em_aberto > 0).length} com pendência ·
            R$ {(totalAberto / 100).toFixed(2).replace(".", ",")} em aberto
          </span>
          <Button size="sm" variant="secondary" onClick={carregar}>
            Atualizar
          </Button>
        </div>
      </div>

      {erro ? (
        <p className="rounded-md border border-status-bad/40 bg-status-bad/10 px-3 py-2 text-xs text-status-bad">
          {erro}
        </p>
      ) : null}

      {filtradas.length === 0 ? (
        <div className="card px-4 py-6 text-center">
          <p className="text-xs text-muted">
            Nenhum aluno encontrado. Os alunos precisam existir no banco
            (tabela <span className="font-mono">users</span>) para aparecer
            aqui.
          </p>
        </div>
      ) : (
        <>
          <div className="hidden sm:block">
            <Table minWidth="min-w-[860px]">
              <THead>
                <TR>
                  <TH>Aluno</TH>
                  <TH>Turma</TH>
                  <TH>Faixa</TH>
                  <TH>Situação</TH>
                  <TH className="text-right">Meses em aberto</TH>
                  <TH className="text-right">Total em aberto</TH>
                  <TH>Ações</TH>
                </TR>
              </THead>
              <TBody>
                {visiveis.map((linha) => {
                  const aluno = porId.get(String(linha.aluno_id));
                  const turma = turmaPorId.get(aluno?.turmaId ?? "");
                  return (
                  <TR key={linha.aluno_id}>
                    <TD>
                      <span className="block font-medium text-fg">
                        {linha.nome}
                      </span>
                      <span className="block font-mono text-2xs text-subtle">
                        {linha.usuario}
                      </span>
                      <MarcasDaConta linha={linha} />
                    </TD>
                    <TD>
                      {turma ? (
                        <Badge>{turma.nome}</Badge>
                      ) : (
                        <span className="text-2xs text-subtle">—</span>
                      )}
                    </TD>
                    <TD>
                      {aluno ? (
                        <IconeFaixa cor={aluno.corFaixa} nome={aluno.faixa} />
                      ) : (
                        <span className="text-2xs text-subtle">—</span>
                      )}
                    </TD>
                    <TD>
                      <StatusBadge status={situacaoDaLinha(linha, hoje)} />
                      {diasDeAtraso(linha, hoje) > 0 ? (
                        <span className="mt-0.5 block text-2xs text-subtle">
                          há {diasDeAtraso(linha, hoje)} {diasDeAtraso(linha, hoje) === 1 ? "dia" : "dias"}
                        </span>
                      ) : null}
                    </TD>
                    <TD className="text-right tabular-nums">
                      {linha.em_aberto}
                    </TD>
                    <TD className="text-right tabular-nums">
                      R${" "}
                      {(linha.total_aberto_centavos / 100)
                        .toFixed(2)
                        .replace(".", ",")}
                    </TD>
                    <TD>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setAlunoAberto(linha)}
                        >
                          Mensalidades
                        </Button>
                        <BotaoWhatsapp linha={linha} />
                      </div>
                    </TD>
                  </TR>
                  );
                })}
              </TBody>
            </Table>
          </div>

          {/* Mobile: cartões */}
          <div className="space-y-2 sm:hidden">
            {visiveis.map((linha) => {
              const aluno = porId.get(String(linha.aluno_id));
              const turma = turmaPorId.get(aluno?.turmaId ?? "");
              return (
              <article key={linha.aluno_id} className="card p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-fg">
                      {linha.nome}
                    </p>
                    <p className="font-mono text-2xs text-subtle">
                      {linha.usuario}
                    </p>
                    <MarcasDaConta linha={linha} />
                  </div>
                  <StatusBadge status={situacaoDaLinha(linha, hoje)} />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {turma ? <Badge>{turma.nome}</Badge> : null}
                  {aluno ? (
                    <IconeFaixa cor={aluno.corFaixa} nome={aluno.faixa} />
                  ) : null}
                </div>
                <p className="mt-2 text-xs text-muted">
                  {linha.em_aberto} em aberto · R${" "}
                  {(linha.total_aberto_centavos / 100)
                    .toFixed(2)
                    .replace(".", ",")}
                  {diasDeAtraso(linha, hoje) > 0
                    ? ` · há ${diasDeAtraso(linha, hoje)} ${diasDeAtraso(linha, hoje) === 1 ? "dia" : "dias"}`
                    : ""}
                </p>
                <BotaoWhatsapp linha={linha} className="mt-2 w-full" />
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-2 w-full"
                  onClick={() => setAlunoAberto(linha)}
                >
                  Mensalidades
                </Button>
              </article>
              );
            })}
          </div>

          <Paginacao
            total={filtradas.length}
            pagina={pagina}
            porPagina={POR_PAGINA}
            onPagina={setPagina}
            rotulo="alunos"
          />
        </>
      )}

      {alunoAberto ? (
        <MensalidadesDoAluno
          aluno={alunoAberto}
          ehAdmin={ehAdmin}
          onClose={() => setAlunoAberto(null)}
          onMudou={() => {
            carregar();
            toast("Situação financeira atualizada.");
          }}
        />
      ) : null}
    </div>
  );
}

/** Lista de mensalidades do aluno com baixa e estorno. */
function MensalidadesDoAluno({
  aluno,
  ehAdmin,
  onClose,
  onMudou,
}: {
  aluno: LinhaSituacao;
  ehAdmin: boolean;
  onClose: () => void;
  onMudou: () => void;
}) {
  const toast = useToast();
  const [marcas, setMarcas] = useState({
    avisosPiloto: aluno.avisos_piloto,
    contaTeste: aluno.conta_teste,
  });

  async function mudarMarca(campo: "avisosPiloto" | "contaTeste", valor: boolean) {
    const resposta = await fetch(`/api/academia/usuarios/${aluno.aluno_id}/avisos`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [campo]: valor }),
    });
    const dados = await resposta.json();
    if (!resposta.ok) {
      toast(dados.erro ?? "Não foi possível salvar.", "erro");
      return;
    }
    setMarcas({ avisosPiloto: dados.avisos_piloto, contaTeste: dados.conta_teste });
    onMudou();
  }

  const [notificando, setNotificando] = useState(false);
  const [testando, setTestando] = useState(false);
  const [resultadoTeste, setResultadoTeste] = useState<Record<string, string> | null>(null);
  const [destinoTeste, setDestinoTeste] = useState<string | null>(null);

  async function enviarTeste() {
    setTestando(true);
    setResultadoTeste(null);
    try {
      const resposta = await fetch(`/api/academia/usuarios/${aluno.aluno_id}/avisos/teste`, {
        method: "POST",
      });
      const dados = await resposta.json().catch(() => ({}));
      if (!resposta.ok) {
        toast(dados.erro ?? "Não foi possível enviar o teste.", "erro");
        return;
      }
      setResultadoTeste(dados.resultados);
      setDestinoTeste(dados.para ?? null);
    } catch {
      toast("Falha de conexão.", "erro");
    } finally {
      setTestando(false);
    }
  }
  const [cobrancas, setCobrancas] = useState<Cobranca[] | null>(null);
  const [baixando, setBaixando] = useState<Cobranca | null>(null);
  const [forma, setForma] = useState(FORMAS[0].valor);
  const [observacao, setObservacao] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const resposta = await fetch(
      `/api/students/${aluno.usuario}/payments`,
      { cache: "no-store" },
    );
    const dados = await resposta.json();
    setCobrancas(resposta.ok ? dados.cobrancas : []);
  }, [aluno.usuario]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function confirmarBaixa() {
    if (!baixando) return;
    setEnviando(true);
    setErro(null);

    try {
      const resposta = await fetch(`/api/payments/${baixando.id}/baixa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forma, observacao }),
      });
      const dados = await resposta.json();
      if (!resposta.ok) throw new Error(dados.erro ?? "Falha ao dar baixa.");

      toast(
        `Baixa registrada por ${dados.lancado_por} — ${ROTULO_FORMA[forma]}.`,
      );
      setBaixando(null);
      setObservacao("");
      await carregar();
      onMudou();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Falha ao dar baixa.");
    } finally {
      setEnviando(false);
    }
  }

  async function estornar(cobranca: Cobranca) {
    try {
      const resposta = await fetch(`/api/payments/${cobranca.id}/estorno`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivo: "Estorno pelo portal" }),
      });
      const dados = await resposta.json();
      if (!resposta.ok) throw new Error(dados.erro ?? "Falha ao estornar.");

      toast("Baixa estornada. A mensalidade voltou a ficar em aberto.");
      await carregar();
      onMudou();
    } catch (falha) {
      toast(
        falha instanceof Error ? falha.message : "Falha ao estornar.",
        "erro",
      );
    }
  }

  return (
    <Modal open onClose={onClose} titulo={`Mensalidades — ${aluno.nome}`}>
      {cobrancas === null ? (
        <SkeletonTable rows={4} />
      ) : cobrancas.length === 0 ? (
        <p className="text-sm text-muted">
          Nenhuma mensalidade registrada para este aluno.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {cobrancas.map((cobranca) => {
            const paga =
              cobranca.status === "approved" || cobranca.status === "paga";
            const manual = cobranca.provedor === "manual";

            return (
              <li key={cobranca.id} className="flex flex-wrap gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-fg">
                      {formatarCompetencia(cobranca.competencia)}
                    </span>
                    <span className="text-xs tabular-nums text-muted">
                      R${" "}
                      {(cobranca.valor_centavos / 100)
                        .toFixed(2)
                        .replace(".", ",")}
                    </span>
                    {paga ? (
                      <Badge tone="ok">Pago</Badge>
                    ) : (
                      <Badge tone="warn">Em aberto</Badge>
                    )}
                    {cobranca.payment_method ? (
                      <Badge>
                        {ROTULO_FORMA[cobranca.payment_method] ??
                          cobranca.payment_method}
                      </Badge>
                    ) : null}
                  </div>
                  {cobranca.observacao ? (
                    <p className="mt-0.5 text-2xs text-subtle">
                      {cobranca.observacao}
                    </p>
                  ) : null}
                </div>

                <div className="shrink-0">
                  {paga ? (
                    manual ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => estornar(cobranca)}
                      >
                        Estornar
                      </Button>
                    ) : (
                      <span className="text-2xs text-subtle">
                        pago no portal
                      </span>
                    )
                  ) : (
                    <Button size="sm" onClick={() => setBaixando(cobranca)}>
                      Dar baixa
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-line p-3">
        <Button size="sm" variant="secondary" onClick={() => setNotificando(true)}>
          Enviar aviso
        </Button>
        <BotaoWhatsapp linha={aluno} />
        <p className="w-full text-2xs text-subtle">
          &quot;Enviar aviso&quot; manda agora por e-mail, notificação e popup no portal, com o
          texto do lembrete{aluno.em_aberto > 0 ? "" : " (ou um aviso geral)"} que você pode editar.
        </p>
      </div>
      <EnviarNotificacao
        aberto={notificando}
        onClose={() => setNotificando(false)}
        alunoInicial={aluno.aluno_id}
        modeloInicial={aluno.em_aberto > 0 ? "mensalidade" : "geral"}
      />

      {ehAdmin ? (
        <div className="mt-4 space-y-2 rounded-md border border-line p-3">
          <p className="text-xs font-medium text-fg">Avisos e testes (só admin)</p>
          <label className="flex items-start gap-2 text-xs text-fg">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]"
              checked={marcas.avisosPiloto}
              onChange={(e) => mudarMarca("avisosPiloto", e.target.checked)}
            />
            <span>
              No piloto dos avisos de mensalidade
              <span className="block text-2xs text-subtle">
                Com o modo piloto ligado, só quem está marcado recebe e-mail, push e o aviso no portal.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-xs text-fg">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]"
              checked={marcas.contaTeste}
              onChange={(e) => mudarMarca("contaTeste", e.target.checked)}
            />
            <span>
              Conta de teste
              <span className="block text-2xs text-subtle">
                Continua com mensalidade e baixa, mas fica fora dos totais do financeiro.
              </span>
            </span>
          </label>
          <div className="border-t border-line pt-2">
            <Button size="sm" variant="secondary" onClick={enviarTeste} disabled={testando}>
              {testando ? "Enviando…" : "Enviar aviso de teste"}
            </Button>
            <p className="mt-1 text-2xs text-subtle">
              Manda agora um aviso de teste por e-mail e notificação, para conferir se chega. O e-mail vai para a conta Google vinculada ou, sem ela, para o cadastrado. Não conta como aviso de mensalidade.
            </p>
            {resultadoTeste ? (
              <ul className="mt-2 space-y-0.5 text-2xs">
                {Object.entries(resultadoTeste).map(([canal, status]) => (
                  <li key={canal}>
                    <span className="font-medium text-fg">
                      {canal === "email" ? "E-mail" : canal === "push" ? "Notificação" : "WhatsApp"}:
                    </span>{" "}
                    <span className={status === "enviado" ? "text-status-ok" : "text-status-bad"}>
                      {status}
                    </span>
                    {canal === "email" && destinoTeste ? (
                      <span className="text-subtle"> (para {destinoTeste})</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      ) : null}

      {baixando ? (
        <div className="mt-4 space-y-3 rounded-md border border-line bg-canvas p-3">
          <p className="text-xs font-medium text-fg">
            Baixa de {formatarCompetencia(baixando.competencia)} — R${" "}
            {(baixando.valor_centavos / 100).toFixed(2).replace(".", ",")}
          </p>

          <div>
            <label htmlFor="forma-baixa" className="label">
              Como foi recebido
            </label>
            <select
              id="forma-baixa"
              className="input mt-1"
              value={forma}
              onChange={(evento) => setForma(evento.target.value)}
            >
              {FORMAS.map((opcao) => (
                <option key={opcao.valor} value={opcao.valor}>
                  {opcao.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="obs-baixa" className="label">
              Observação (opcional)
            </label>
            <input
              id="obs-baixa"
              className="input mt-1"
              value={observacao}
              onChange={(evento) => setObservacao(evento.target.value)}
              placeholder="Ex.: pago na aula de terça"
            />
          </div>

          {erro ? (
            <p className="text-2xs text-status-bad">{erro}</p>
          ) : (
            <p className="text-2xs text-subtle">
              Fica registrado quem lançou, quando e como — e dá para estornar.
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setBaixando(null)}
            >
              Cancelar
            </Button>
            <Button size="sm" disabled={enviando} onClick={confirmarBaixa}>
              {enviando ? "Registrando…" : "Confirmar baixa"}
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

/** Marcas "Teste" e "Piloto" ao lado do nome. */
function MarcasDaConta({ linha }: { linha: LinhaSituacao }) {
  if (!linha.conta_teste && !linha.avisos_piloto) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {linha.conta_teste ? <Badge tone="warn">Teste · fora dos totais</Badge> : null}
      {linha.avisos_piloto ? <Badge tone="accent">Piloto de avisos</Badge> : null}
    </span>
  );
}

function formatarCompetencia(data: string): string {
  const [ano, mes] = data.slice(0, 7).split("-");
  const meses = [
    "jan", "fev", "mar", "abr", "mai", "jun",
    "jul", "ago", "set", "out", "nov", "dez",
  ];
  return `${meses[Number(mes) - 1]}/${ano}`;
}
