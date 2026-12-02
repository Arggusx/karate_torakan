"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

interface Preferencias {
  disponivel: boolean;
  emailLembretes?: boolean;
  push?: { disponivel: boolean; chavePublica: string | null; aparelhos: number };
}

/** Chave VAPID (base64url) → bytes, como o PushManager pede. */
function chaveParaBytes(base64: string): Uint8Array<ArrayBuffer> {
  const preenchido = (base64 + "=".repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const binario = atob(preenchido);
  const bytes = new Uint8Array(new ArrayBuffer(binario.length));
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

type EstadoPush = "verificando" | "sem_suporte" | "bloqueado" | "desligado" | "ligado";

/**
 * Bloco "Avisos de mensalidade" de Minha conta: lembretes por e-mail (liga e
 * desliga) e notificações neste aparelho (Web Push). O aceite de WhatsApp
 * fica no bloco "Contato e avisos".
 */
export function AvisosConta() {
  const toast = useToast();
  const [prefs, setPrefs] = useState<Preferencias | null>(null);
  const [estadoPush, setEstadoPush] = useState<EstadoPush>("verificando");
  const [ocupado, setOcupado] = useState(false);

  const verificarPush = useCallback(async () => {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    ) {
      setEstadoPush("sem_suporte");
      return;
    }
    if (Notification.permission === "denied") {
      setEstadoPush("bloqueado");
      return;
    }
    const registro = await navigator.serviceWorker.getRegistration("/");
    const inscricao = await registro?.pushManager.getSubscription();
    setEstadoPush(inscricao ? "ligado" : "desligado");
  }, []);

  useEffect(() => {
    fetch("/api/conta/avisos", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { disponivel: false }))
      .then(setPrefs)
      .catch(() => setPrefs({ disponivel: false }));
    verificarPush().catch(() => setEstadoPush("sem_suporte"));
  }, [verificarPush]);

  if (!prefs?.disponivel) return null;

  async function mudarEmail(valor: boolean) {
    setOcupado(true);
    const resposta = await fetch("/api/conta/avisos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emailLembretes: valor }),
    });
    setOcupado(false);
    if (!resposta.ok) {
      toast("Não foi possível salvar.", "erro");
      return;
    }
    setPrefs((p) => (p ? { ...p, emailLembretes: valor } : p));
    toast(valor ? "Lembretes por e-mail ligados." : "Lembretes por e-mail desligados.");
  }

  async function ligarPush() {
    const chave = prefs?.push?.chavePublica;
    if (!chave) return;
    setOcupado(true);
    try {
      const permissao = await Notification.requestPermission();
      if (permissao !== "granted") {
        setEstadoPush(permissao === "denied" ? "bloqueado" : "desligado");
        return;
      }
      const registro = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const inscricao = await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: chaveParaBytes(chave),
      });
      const resposta = await fetch("/api/conta/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(inscricao.toJSON()),
      });
      if (!resposta.ok) throw new Error((await resposta.json()).erro ?? "Falha ao salvar.");
      setEstadoPush("ligado");
      toast("Notificações ligadas neste aparelho.");
    } catch (erro) {
      toast(erro instanceof Error ? erro.message : "Não foi possível ligar as notificações.", "erro");
    } finally {
      setOcupado(false);
    }
  }

  async function desligarPush() {
    setOcupado(true);
    try {
      const registro = await navigator.serviceWorker.getRegistration("/");
      const inscricao = await registro?.pushManager.getSubscription();
      if (inscricao) {
        await fetch("/api/conta/push", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: inscricao.endpoint }),
        });
        await inscricao.unsubscribe();
      }
      setEstadoPush("desligado");
      toast("Notificações desligadas neste aparelho.");
    } finally {
      setOcupado(false);
    }
  }

  const pushDisponivel = prefs.push?.disponivel;

  return (
    <section className="card p-5">
      <h3 className="heading-md">Avisos de mensalidade</h3>
      <p className="mt-0.5 text-xs text-muted">
        Lembrete alguns dias antes do vencimento (dia 10), no dia e, se ficar em aberto, depois.
        Param assim que o pagamento é registrado.
      </p>

      <label className="mt-4 flex items-start gap-2.5 text-xs leading-relaxed text-fg">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 shrink-0 accent-[rgb(var(--accent))]"
          checked={prefs.emailLembretes !== false}
          disabled={ocupado}
          onChange={(e) => mudarEmail(e.target.checked)}
        />
        <span>
          Receber lembretes por e-mail
          <span className="block text-2xs text-subtle">
            Vão para o e-mail da conta Google vinculada ou, sem ela, para o e-mail cadastrado (ou para o do responsável, se o aluno for menor).
          </span>
        </span>
      </label>

      <div className="mt-4 border-t border-line pt-4">
        <p className="text-xs font-medium text-fg">Notificações neste aparelho</p>
        {!pushDisponivel ? (
          <p className="mt-1 text-2xs text-subtle">Ainda não disponíveis.</p>
        ) : estadoPush === "sem_suporte" ? (
          <p className="mt-1 text-2xs text-subtle">
            Este navegador não aceita notificações. No iPhone, primeiro adicione o portal à Tela de
            Início (Compartilhar → Adicionar à Tela de Início) e abra por lá.
          </p>
        ) : estadoPush === "bloqueado" ? (
          <p className="mt-1 text-2xs text-subtle">
            As notificações estão bloqueadas para este site. Libere nas configurações do navegador e
            volte aqui.
          </p>
        ) : estadoPush === "ligado" ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-2xs text-status-ok">Ligadas neste aparelho.</span>
            <Button size="sm" variant="secondary" disabled={ocupado} onClick={desligarPush}>
              Desligar
            </Button>
          </div>
        ) : (
          <Button
            size="sm"
            className="mt-2"
            disabled={ocupado || estadoPush === "verificando"}
            onClick={ligarPush}
          >
            Ligar notificações
          </Button>
        )}
      </div>
    </section>
  );
}
