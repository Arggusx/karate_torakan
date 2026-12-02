import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { assinaturaValida } from "@/server/avisos/canais";
import { registrarAuditoria } from "@/server/auditoria";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Link "desligar lembretes" dos e-mails, sem login (assinado com HMAC).
 *
 * GET  mostra uma página com um botão: antivírus e pré-visualizações de e-mail
 *      abrem links sozinhos, e um GET não pode desligar nada por conta própria.
 * POST desliga (é também o "one-click" do cabeçalho List-Unsubscribe-Post).
 */

function pagina(titulo: string, corpo: string, status = 200) {
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${titulo} · Torakan</title>
<style>body{font-family:system-ui,sans-serif;max-width:480px;margin:15vh auto;padding:0 20px;color:#1a1a1a;line-height:1.5}
button{font:inherit;padding:10px 18px;border-radius:8px;border:0;background:#b91c1c;color:#fff;cursor:pointer}</style>
</head><body><h1 style="font-size:20px">${titulo}</h1>${corpo}</body></html>`;
  return new NextResponse(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

function parametros(url: URL) {
  const id = Number(url.searchParams.get("u"));
  const assinatura = url.searchParams.get("t") ?? "";
  return Number.isInteger(id) && id > 0 && assinaturaValida(id, assinatura)
    ? { id, assinatura }
    : null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const p = parametros(url);
  if (!p) return pagina("Link inválido", "<p>Este link não é válido ou expirou.</p>", 400);
  return pagina(
    "Desligar lembretes por e-mail",
    `<p>Você deixará de receber os lembretes de mensalidade por e-mail. Dá para religar em Minha conta, no portal.</p>
<form method="post" action="?u=${p.id}&t=${p.assinatura}"><button type="submit">Desligar lembretes</button></form>`,
  );
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const p = parametros(url);
  if (!p) return pagina("Link inválido", "<p>Este link não é válido ou expirou.</p>", 400);

  await sql`UPDATE users SET aceita_email_lembretes = false WHERE id = ${p.id}`;
  await registrarAuditoria("conta.avisos", {
    atorId: p.id,
    detalhes: { emailLembretes: false, via: "link do e-mail" },
  });
  return pagina(
    "Lembretes desligados",
    "<p>Pronto: você não receberá mais lembretes de mensalidade por e-mail. Para religar, vá em Minha conta no portal.</p>",
  );
}
