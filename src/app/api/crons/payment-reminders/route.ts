import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { executarAvisosDoDia } from "@/server/avisos/cobranca";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Cron diário (9h em Alagoas, `0 12 * * *` UTC no vercel.json): avisos de
 * mensalidade D−3, no vencimento, D+3 e D+10. Quem recebe depende de
 * AVISOS_MODO (desligado | piloto | todos); ver src/server/avisos/config.ts.
 *
 * Protegido por CRON_SECRET, como o cron mensal.
 *   ?simular=1           lista o que seria enviado, sem gravar nem enviar;
 *   ?hoje=AAAA-MM-DD     finge outra data (só junto com simular=1, ou fora
 *                        de produção), para testar as janelas.
 */
async function executar(request: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) {
    return NextResponse.json({ erro: "CRON_SECRET não configurado." }, { status: 500 });
  }
  const esperado = Buffer.from(`Bearer ${segredo}`);
  const recebido = Buffer.from(request.headers.get("authorization") ?? "");
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 });
  }

  const url = new URL(request.url);
  const simular = url.searchParams.get("simular") === "1";
  const hojePedido = url.searchParams.get("hoje");
  const podeFingirData = simular || process.env.VERCEL_ENV !== "production";
  const hoje =
    hojePedido && podeFingirData && /^\d{4}-\d{2}-\d{2}$/.test(hojePedido)
      ? hojePedido
      : undefined;

  try {
    const resultado = await executarAvisosDoDia({ simular, hoje });
    return NextResponse.json({ ok: true, ...resultado });
  } catch (erro) {
    console.error("[cron/payment-reminders]", erro);
    return NextResponse.json({ erro: "Falha ao enviar os avisos." }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return executar(request);
}

export async function POST(request: Request) {
  return executar(request);
}
