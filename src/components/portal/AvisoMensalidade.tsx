"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { diaMes, nomeDaCompetencia, reais } from "@/lib/avisos/textos";

export interface SituacaoMensalidade {
  visivel: boolean;
  estado?: "a_vencer" | "vence_hoje" | "atrasada";
  competencia?: string;
  vencimento?: string;
  valor_centavos?: number;
  dias?: number;
  meses_em_aberto?: number;
  total_em_aberto_centavos?: number;
}

/**
 * Aviso de mensalidade no topo do portal do aluno: faltando até 5 dias, no
 * dia do vencimento ou em atraso. Some quando não há nada em aberto (e,
 * no piloto, para quem não está na lista; o servidor decide).
 *
 * `atualizar` muda depois de um pagamento, para o aviso sumir na hora.
 */
export function AvisoMensalidade({
  atualizar,
  onPagar,
}: {
  atualizar: number;
  onPagar: (competencia: string) => void;
}) {
  const [situacao, setSituacao] = useState<SituacaoMensalidade | null>(null);

  useEffect(() => {
    let ativo = true;
    fetch("/api/conta/mensalidade", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { visivel: false }))
      .then((dados: SituacaoMensalidade) => ativo && setSituacao(dados))
      .catch(() => ativo && setSituacao({ visivel: false }));
    return () => {
      ativo = false;
    };
  }, [atualizar]);

  if (!situacao?.visivel || !situacao.competencia || !situacao.vencimento) return null;

  const mes = nomeDaCompetencia(situacao.competencia);
  const valor = reais(situacao.valor_centavos ?? 0);
  const atrasada = situacao.estado === "atrasada";
  const outras =
    (situacao.meses_em_aberto ?? 1) > 1
      ? ` · ${situacao.meses_em_aberto} em aberto, ${reais(situacao.total_em_aberto_centavos ?? 0)} no total`
      : "";

  const frase =
    situacao.estado === "a_vencer"
      ? `Mensalidade de ${mes} (${valor}) vence dia ${diaMes(situacao.vencimento)}`
      : situacao.estado === "vence_hoje"
        ? `Mensalidade de ${mes} (${valor}) vence hoje`
        : `Mensalidade de ${mes} (${valor}) em aberto há ${situacao.dias} ${situacao.dias === 1 ? "dia" : "dias"}`;

  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 ${
        atrasada
          ? "border-status-bad/40 bg-status-bad/10"
          : "border-status-warn/40 bg-status-warn/10"
      }`}
    >
      <div className="min-w-0">
        <p className={`text-sm font-medium ${atrasada ? "text-status-bad" : "text-fg"}`}>
          {frase}
          {outras}
        </p>
        <p className="mt-0.5 text-2xs text-muted">
          Pague pelo portal (PIX ou cartão) ou em mãos com o professor. Se já pagou em mãos, o
          aviso some quando a baixa for lançada.
        </p>
      </div>
      <Button size="sm" onClick={() => onPagar(situacao.competencia!)}>
        Pagar agora
      </Button>
    </div>
  );
}
