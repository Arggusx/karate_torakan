import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import webpush from "web-push";
import { sql } from "@/lib/db";
import { noPortal } from "@/lib/enderecos";
import type { TextoAviso } from "@/lib/avisos/textos";
import { configEmail, configPush, configWhatsapp } from "@/server/avisos/config";

/**
 * Canais de envio. Cada função devolve o resultado em vez de lançar, para o
 * cron registrar e seguir para o próximo aviso.
 */

export type Resultado =
  | { status: "enviado"; id: string | null }
  | { status: "simulado"; id: null }
  | { status: "pulado"; motivo: string }
  | { status: "falhou"; erro: string };

// ------------------------------------------------------------------ e-mail

/** TLDs reservados (RFC 2606/6761): e-mails de exemplo e placeholders. */
const TLDS_NAO_ROTEAVEIS = ["local", "localhost", "internal", "test", "invalid", "example"];

export function emailEntregavel(email: string | null | undefined): email is string {
  if (!email) return false;
  const dominio = email.split("@")[1]?.toLowerCase() ?? "";
  const tld = dominio.split(".").pop() ?? "";
  return dominio.includes(".") && !TLDS_NAO_ROTEAVEIS.includes(tld);
}

/** Assinatura do link de descadastro: sem login, mas ninguém forja o de outro. */
export function assinaturaDescadastro(userId: number): string {
  return createHmac("sha256", process.env.SESSION_SECRET ?? "")
    .update(`descadastro-lembretes:${userId}`)
    .digest("hex")
    .slice(0, 32);
}

export function assinaturaValida(userId: number, assinatura: string): boolean {
  const esperada = Buffer.from(assinaturaDescadastro(userId));
  const recebida = Buffer.from(assinatura);
  return esperada.length === recebida.length && timingSafeEqual(esperada, recebida);
}

/**
 * Link absoluto no portal, para e-mail e push. Sem NEXT_PUBLIC_URL_PORTAL
 * (dev, preview), usa APP_URL.
 */
export function linkNoPortal(caminho: string): string {
  const url = noPortal(caminho);
  if (!url.startsWith("/")) return url;
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  return `${base}${url}`;
}

export function linkDescadastro(userId: number): string {
  return linkNoPortal(`/api/avisos/descadastrar?u=${userId}&t=${assinaturaDescadastro(userId)}`);
}

function escapar(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Parágrafos do texto simples viram <p>; URLs viram links. */
function paraHtml(corpo: string, descadastro: string | null): string {
  const paragrafos = corpo
    .split("\n\n")
    .map((p) =>
      escapar(p)
        .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')
        .replace(/\n/g, "<br>"),
    )
    .map((p) => `<p style="margin:0 0 14px">${p}</p>`)
    .join("");
  const rodape = descadastro
    ? `<p style="margin:24px 0 0;font-size:12px;color:#777">Não quer mais estes lembretes? <a href="${escapar(descadastro)}">Desligar lembretes por e-mail</a>.</p>`
    : "";
  return `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#1a1a1a;max-width:560px">${paragrafos}${rodape}</div>`;
}

export async function enviarEmail(
  para: string,
  texto: TextoAviso,
  opcoes: { chaveIdempotencia: string; descadastroDe?: number },
): Promise<Resultado> {
  if (!emailEntregavel(para)) return { status: "pulado", motivo: "e-mail não entregável" };

  const config = configEmail();
  const descadastro =
    opcoes.descadastroDe !== undefined ? linkDescadastro(opcoes.descadastroDe) : null;

  if (!config.chave) {
    console.info("[avisos/email:simulado]", { para, assunto: texto.assunto });
    return { status: "simulado", id: null };
  }

  try {
    const resposta = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.chave}`,
        "Content-Type": "application/json",
        // O Resend descarta um segundo envio com a mesma chave (24 h).
        "Idempotency-Key": opcoes.chaveIdempotencia,
      },
      body: JSON.stringify({
        from: config.remetente,
        to: [para],
        subject: texto.assunto,
        text: descadastro
          ? `${texto.corpo}\n\nPara desligar estes lembretes: ${descadastro}`
          : texto.corpo,
        html: paraHtml(texto.corpo, descadastro),
        ...(config.responderPara ? { reply_to: config.responderPara } : {}),
        ...(descadastro
          ? {
              headers: {
                "List-Unsubscribe": `<${descadastro}>`,
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
              },
            }
          : {}),
      }),
    });
    const dados = (await resposta.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!resposta.ok) {
      return { status: "falhou", erro: `Resend ${resposta.status}: ${dados.message ?? "erro"}` };
    }
    return { status: "enviado", id: dados.id ?? null };
  } catch (erro) {
    return { status: "falhou", erro: erro instanceof Error ? erro.message : "falha de rede" };
  }
}

// -------------------------------------------------------------------- push

let vapidPronto = false;

/** Manda para todos os aparelhos inscritos da conta. Inscrição morta é apagada. */
export async function enviarPush(
  userId: number,
  texto: TextoAviso,
  url: string,
): Promise<Resultado> {
  const config = configPush();
  if (!config.ativo) return { status: "pulado", motivo: "push sem chaves VAPID" };

  const inscricoes = (await sql`
    SELECT id, endpoint, p256dh, auth FROM push_inscricoes WHERE user_id = ${userId}`) as {
    id: number;
    endpoint: string;
    p256dh: string;
    auth: string;
  }[];
  if (inscricoes.length === 0) return { status: "pulado", motivo: "sem aparelho inscrito" };

  if (!vapidPronto) {
    webpush.setVapidDetails(config.assunto, config.publica!, config.privada!);
    vapidPronto = true;
  }

  const carga = JSON.stringify({ titulo: texto.titulo, corpo: texto.corpo.split("\n\n")[1] ?? texto.corpo, url });
  let enviados = 0;
  const erros: string[] = [];

  for (const inscricao of inscricoes) {
    try {
      await webpush.sendNotification(
        { endpoint: inscricao.endpoint, keys: { p256dh: inscricao.p256dh, auth: inscricao.auth } },
        carga,
        { TTL: 60 * 60 * 24 },
      );
      enviados += 1;
    } catch (erro) {
      const status = (erro as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await sql`DELETE FROM push_inscricoes WHERE id = ${inscricao.id}`;
      } else {
        erros.push(`${status ?? "?"}: ${erro instanceof Error ? erro.message : "erro"}`);
      }
    }
  }

  if (enviados > 0) return { status: "enviado", id: `${enviados} aparelho(s)` };
  if (erros.length > 0) return { status: "falhou", erro: erros.join("; ").slice(0, 500) };
  return { status: "pulado", motivo: "inscrições expiradas" };
}

// ---------------------------------------------------------------- WhatsApp

/**
 * WhatsApp Cloud API (fase 3). Só modelos aprovados pela Meta. O modelo de
 * teste `hello_world` não tem variáveis; um modelo próprio recebe três:
 * {{1}} saudação, {{2}} mês e {{3}} situação (ex.: "vence dia 10/12").
 */
export async function enviarWhatsapp(
  telefone: string,
  variaveis: [string, string, string],
): Promise<Resultado> {
  return enviarModeloWhatsapp(telefone, configWhatsapp().modelo, variaveis);
}

/**
 * Comunicado de texto livre por WhatsApp, pelo modelo
 * WHATSAPP_TEMPLATE_COMUNICADO ({{1}} título, {{2}} mensagem). A Meta não
 * aceita quebra de linha nem texto longo numa variável: a mensagem vai numa
 * linha só, cortada em 900 caracteres.
 */
export async function enviarComunicadoWhatsapp(
  telefone: string,
  titulo: string,
  corpo: string,
): Promise<Resultado> {
  const config = configWhatsapp();
  if (!config.ativo) return { status: "pulado", motivo: "WhatsApp desligado" };
  if (!config.modeloComunicado) {
    return { status: "pulado", motivo: "sem modelo de comunicado aprovado" };
  }
  const umaLinha = (texto: string, limite: number) =>
    texto.replace(/\s*\n+\s*/g, " · ").replace(/\s{2,}/g, " ").trim().slice(0, limite);
  return enviarModeloWhatsapp(telefone, config.modeloComunicado, [
    umaLinha(titulo, 60),
    umaLinha(corpo, 900),
  ]);
}

async function enviarModeloWhatsapp(
  telefone: string,
  modelo: string,
  variaveis: string[],
): Promise<Resultado> {
  const config = configWhatsapp();
  if (!config.ativo) return { status: "pulado", motivo: "WhatsApp desligado" };

  const digitos = telefone.replace(/\D/g, "");
  const para = digitos.startsWith("55") && digitos.length > 11 ? digitos : `55${digitos}`;
  const componentes =
    modelo === "hello_world"
      ? undefined
      : [
          {
            type: "body",
            parameters: variaveis.map((text) => ({ type: "text", text })),
          },
        ];

  try {
    const resposta = await fetch(
      `https://graph.facebook.com/${config.versaoApi}/${config.numeroId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: para,
          type: "template",
          template: {
            name: modelo,
            language: { code: config.idioma },
            ...(componentes ? { components: componentes } : {}),
          },
        }),
      },
    );
    const dados = (await resposta.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number };
    };
    if (!resposta.ok) {
      return {
        status: "falhou",
        erro: `Meta ${resposta.status}: ${dados.error?.code ?? ""} ${dados.error?.message ?? "erro"}`.trim(),
      };
    }
    return { status: "enviado", id: dados.messages?.[0]?.id ?? null };
  } catch (erro) {
    return { status: "falhou", erro: erro instanceof Error ? erro.message : "falha de rede" };
  }
}
