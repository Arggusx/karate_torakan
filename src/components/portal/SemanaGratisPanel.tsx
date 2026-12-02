"use client";

import { useCallback, useEffect, useState } from "react";
import { CadastroAlunoPanel } from "@/components/portal/CadastroAlunoPanel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ROTULO_STATUS, rotuloDoDia, STATUS_PEDIDO, type StatusPedido } from "@/lib/semanaGratis";

interface Pedido {
  id: number;
  nome: string;
  data_nascimento: string;
  idade: number | null;
  telefone: string;
  email: string | null;
  responsavel_nome: string | null;
  responsavel_parentesco: string | null;
  turma_id: number | null;
  turma_nome: string | null;
  dia_preferido: string | null;
  observacao: string | null;
  status: StatusPedido;
  criado_em: string;
}

/** (82) 99999-0000 a partir dos dígitos. */
function telefoneFormatado(digitos: string) {
  return digitos.length === 11
    ? `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`
    : `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
}

/**
 * Pedidos de semana grátis feitos pelo site. A equipe confirma pelo WhatsApp,
 * marca a situação e, quando a pessoa decide ficar, matricula com o cadastro
 * já preenchido.
 */
export function SemanaGratisPanel() {
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [matriculando, setMatriculando] = useState<Pedido | null>(null);

  const carregar = useCallback(async () => {
    const resposta = await fetch("/api/semana-gratis", { cache: "no-store" });
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) return setErro(dados.erro ?? "Falha ao carregar os pedidos.");
    setErro(null);
    setPedidos(dados.pedidos);
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function mudar(pedido: Pedido, status: StatusPedido) {
    const resposta = await fetch(`/api/semana-gratis/${pedido.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (!resposta.ok) {
      const dados = await resposta.json().catch(() => ({}));
      return setErro(dados.erro ?? "Não foi possível salvar.");
    }
    await carregar();
  }

  async function apagar(pedido: Pedido) {
    if (!window.confirm(`Apagar o pedido de ${pedido.nome}? Os dados somem de vez.`)) return;
    const resposta = await fetch(`/api/semana-gratis/${pedido.id}`, { method: "DELETE" });
    if (!resposta.ok) {
      const dados = await resposta.json().catch(() => ({}));
      return setErro(dados.erro ?? "Não foi possível apagar.");
    }
    await carregar();
  }

  if (matriculando) {
    const menor = (matriculando.idade ?? 0) < 18;
    return (
      <div className="space-y-3">
        <Button size="sm" variant="secondary" onClick={() => setMatriculando(null)}>
          ← Voltar aos pedidos
        </Button>
        <CadastroAlunoPanel
          inicial={{
            nome: matriculando.nome,
            nascimento: matriculando.data_nascimento,
            turmaId: matriculando.turma_id ? String(matriculando.turma_id) : undefined,
            telefone: matriculando.telefone,
            email: matriculando.email ?? undefined,
            responsavelNome: menor ? matriculando.responsavel_nome ?? undefined : undefined,
            responsavelParentesco: menor ? matriculando.responsavel_parentesco ?? undefined : undefined,
          }}
          onCadastrado={() => void mudar(matriculando, "matriculado")}
        />
      </div>
    );
  }

  return (
    <section className="card">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <div>
          <h2 className="heading-md">Pedidos de semana grátis</h2>
          <p className="mt-0.5 text-xs text-muted">
            Feitos em /comecar. Pedidos que não viram matrícula são apagados sozinhos após 6 meses.
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void carregar()}>
          Atualizar
        </Button>
      </div>

      {erro ? <p className="px-4 py-3 text-xs text-status-bad">{erro}</p> : null}
      {pedidos === null ? (
        <p className="px-4 py-6 text-sm text-muted">Carregando…</p>
      ) : pedidos.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">Nenhum pedido ainda.</p>
      ) : (
        <ul className="divide-y divide-line">
          {pedidos.map((pedido) => {
            const contato = pedido.responsavel_nome
              ? `${pedido.responsavel_nome}${pedido.responsavel_parentesco ? ` (${pedido.responsavel_parentesco})` : ""}`
              : null;
            const whatsapp = `https://wa.me/55${pedido.telefone}?text=${encodeURIComponent(
              `Olá! Aqui é da Academia Tigre de Karatê, sobre a semana grátis de ${pedido.nome.split(" ")[0]}.`,
            )}`;
            return (
              <li key={pedido.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_auto] sm:items-start">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-fg">{pedido.nome}</span>
                    <span className="text-xs text-muted">{pedido.idade ?? "?"} anos</span>
                    <Badge tone={pedido.status === "novo" ? "accent" : undefined}>{ROTULO_STATUS[pedido.status]}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Turma {pedido.turma_nome ?? "—"}
                    {pedido.dia_preferido ? ` · a partir de ${rotuloDoDia(pedido.dia_preferido)}` : ""}
                    {" · "}pedido em {new Date(pedido.criado_em).toLocaleDateString("pt-BR")}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {contato ? `Responsável: ${contato} · ` : ""}
                    {telefoneFormatado(pedido.telefone)}
                    {pedido.email ? ` · ${pedido.email}` : ""}
                  </p>
                  {pedido.observacao ? (
                    <p className="mt-1 text-xs italic text-fg/80">“{pedido.observacao}”</p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <a href={whatsapp} target="_blank" rel="noreferrer" className="text-xs font-semibold text-accent hover:underline">
                    WhatsApp
                  </a>
                  <label className="sr-only" htmlFor={`status-${pedido.id}`}>Situação</label>
                  <select
                    id={`status-${pedido.id}`}
                    className="input !h-8 !w-auto !py-0 text-xs"
                    value={pedido.status}
                    onChange={(e) => void mudar(pedido, e.target.value as StatusPedido)}
                  >
                    {STATUS_PEDIDO.map((s) => (
                      <option key={s} value={s}>{ROTULO_STATUS[s]}</option>
                    ))}
                  </select>
                  {pedido.status !== "matriculado" ? (
                    <Button size="sm" onClick={() => setMatriculando(pedido)}>Matricular</Button>
                  ) : null}
                  <button type="button" onClick={() => void apagar(pedido)} className="text-xs text-subtle hover:text-status-bad">
                    Apagar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
