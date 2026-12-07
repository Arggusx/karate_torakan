"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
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

/** Hoje no relógio do aparelho, AAAA-MM-DD. */
function hojeLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Chave de "já vi hoje": muda com o mês, a fase do aviso e o dia. */
function chaveVisto(s: SituacaoMensalidade): string {
  return `torakan:aviso-mensalidade:${s.competencia}:${s.estado}:${hojeLocal()}`;
}

function jaViuHoje(s: SituacaoMensalidade): boolean {
  try {
    return localStorage.getItem(chaveVisto(s)) === "1";
  } catch {
    return false;
  }
}

function marcarVisto(s: SituacaoMensalidade) {
  try {
    localStorage.setItem(chaveVisto(s), "1");
  } catch {
    // Sem localStorage (aba anônima restrita): o popup volta na próxima visita.
  }
}

/**
 * Aviso de mensalidade em popup ao abrir o portal do aluno: faltando até 5
 * dias, no dia do vencimento ou em atraso. Aparece uma vez por dia (fechar
 * vale até o dia seguinte ou até a fase mudar, ex.: de "vence hoje" para
 * "em aberto"). Não aparece quando não há nada em aberto (e, no piloto, para
 * quem não está na lista; o servidor decide).
 *
 * `atualizar` muda depois de um pagamento, para o aviso sumir na hora.
 */
export function AvisoMensalidade({
  atualizar,
  onPagar,
  aguardar = false,
}: {
  atualizar: number;
  onPagar: (competencia: string) => void;
  /** Outro popup (comunicado) está na frente: este espera ele fechar. */
  aguardar?: boolean;
}) {
  const [situacao, setSituacao] = useState<SituacaoMensalidade | null>(null);
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    let ativo = true;
    fetch("/api/conta/mensalidade", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { visivel: false }))
      .then((dados: SituacaoMensalidade) => {
        if (!ativo) return;
        setSituacao(dados);
        setAberto(Boolean(dados.visivel && dados.competencia && !jaViuHoje(dados)));
      })
      .catch(() => {
        if (!ativo) return;
        setSituacao({ visivel: false });
        setAberto(false);
      });
    return () => {
      ativo = false;
    };
  }, [atualizar]);

  const fechar = useCallback(() => {
    if (situacao) marcarVisto(situacao);
    setAberto(false);
  }, [situacao]);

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

  const titulo =
    situacao.estado === "atrasada"
      ? "Mensalidade em aberto"
      : situacao.estado === "vence_hoje"
        ? "Mensalidade vence hoje"
        : "Mensalidade a vencer";

  return (
    <Modal open={aberto && !aguardar} onClose={fechar} titulo={titulo}>
      <div
        className={`rounded-lg border px-4 py-3 ${
          atrasada
            ? "border-status-bad/40 bg-status-bad/10"
            : "border-status-warn/40 bg-status-warn/10"
        }`}
      >
        <p className={`text-sm font-medium ${atrasada ? "text-status-bad" : "text-fg"}`}>
          {frase}
          {outras}
        </p>
      </div>
      <p className="mt-3 text-sm text-muted">
        Pague pelo portal (PIX ou cartão) ou em mãos com o professor. Se já pagou em mãos, o aviso
        some quando a baixa for lançada.
      </p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={fechar}>
          Depois
        </Button>
        <Button
          size="sm"
          onClick={() => {
            fechar();
            onPagar(situacao.competencia!);
          }}
        >
          Pagar agora
        </Button>
      </div>
    </Modal>
  );
}
