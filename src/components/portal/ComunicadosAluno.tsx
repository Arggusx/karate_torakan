"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

interface Comunicado {
  id: number;
  titulo: string;
  corpo: string;
  criado_em: string;
}

/** Parágrafos com links clicáveis (o texto vem do professor, sem HTML). */
function Texto({ corpo }: { corpo: string }) {
  return (
    <div className="space-y-3 text-sm text-fg">
      {corpo.split(/\n{2,}/).map((paragrafo, i) => (
        <p key={i} className="whitespace-pre-line break-words">
          {paragrafo.split(/(https?:\/\/[^\s]+)/g).map((parte, j) =>
            /^https?:\/\//.test(parte) ? (
              <a
                key={j}
                href={parte}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent underline"
              >
                {parte}
              </a>
            ) : (
              parte
            ),
          )}
        </p>
      ))}
    </div>
  );
}

/**
 * Comunicados da academia em popup ao abrir o portal do aluno, um por vez,
 * mais antigo primeiro. "Ok, entendi" marca como lido e ele não volta.
 *
 * `onPendentes` avisa a página se ainda há comunicado na fila, para o popup
 * de mensalidade esperar e os dois não abrirem juntos.
 */
export function ComunicadosAluno({ onPendentes }: { onPendentes: (pendentes: boolean) => void }) {
  const [fila, setFila] = useState<Comunicado[] | null>(null);
  const [marcando, setMarcando] = useState(false);

  useEffect(() => {
    let ativo = true;
    fetch("/api/conta/comunicados", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { comunicados: [] }))
      .then((d: { comunicados: Comunicado[] }) => ativo && setFila(d.comunicados ?? []))
      .catch(() => ativo && setFila([]));
    return () => {
      ativo = false;
    };
  }, []);

  // Enquanto carrega, conta como pendente: o popup de mensalidade espera.
  useEffect(() => {
    onPendentes(fila === null || fila.length > 0);
  }, [fila, onPendentes]);

  const atual = fila?.[0];

  async function lido() {
    if (!atual) return;
    setMarcando(true);
    try {
      await fetch(`/api/conta/comunicados/${atual.id}/lido`, { method: "POST" });
    } catch {
      // Sem rede: some agora e volta na próxima visita.
    } finally {
      setMarcando(false);
      setFila((f) => (f ? f.slice(1) : f));
    }
  }

  if (!atual) return null;

  const data = new Date(atual.criado_em).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
  });
  const restantes = (fila?.length ?? 1) - 1;

  return (
    <Modal open onClose={lido} titulo={atual.titulo}>
      <p className="mb-3 text-2xs uppercase tracking-wide text-subtle">
        Academia Tigre · {data}
        {restantes > 0 ? ` · mais ${restantes}` : ""}
      </p>
      <Texto corpo={atual.corpo} />
      <div className="mt-5 flex justify-end">
        <Button size="sm" onClick={lido} disabled={marcando}>
          Ok, entendi
        </Button>
      </div>
    </Modal>
  );
}
