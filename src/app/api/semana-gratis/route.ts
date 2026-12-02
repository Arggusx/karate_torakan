import { NextResponse } from "next/server";
import { ErroPedido, criarPedido, listarPedidos, type DadosPedido } from "@/server/semanaGratis";
import { SemPermissao, exigirPerfil } from "@/server/sessao";
import { captchaValido, ipDaRequisicao } from "@/server/turnstile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/semana-gratis — pedido público de semana grátis (página /comecar).
 * Captcha obrigatório e limite de pedidos por IP.
 */
export async function POST(request: Request) {
  let corpo: DadosPedido & { captcha?: string };
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 });
  }

  const ip = ipDaRequisicao(request);
  if (!(await captchaValido(corpo.captcha, ip))) {
    return NextResponse.json(
      { erro: "Não conseguimos confirmar que você não é um robô. Tente de novo." },
      { status: 400 },
    );
  }

  try {
    const { id } = await criarPedido(corpo, ip);
    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (erro) {
    if (erro instanceof ErroPedido) {
      return NextResponse.json({ erro: erro.message }, { status: 400 });
    }
    console.error("[semana-gratis]", erro);
    return NextResponse.json({ erro: "Não foi possível enviar o pedido." }, { status: 500 });
  }
}

/** GET /api/semana-gratis — lista de pedidos, só para a equipe. */
export async function GET() {
  try {
    await exigirPerfil(["professor", "admin"]);
    return NextResponse.json({ pedidos: await listarPedidos() });
  } catch (erro) {
    if (erro instanceof SemPermissao) {
      return NextResponse.json({ erro: erro.message }, { status: erro.status });
    }
    console.error("[semana-gratis]", erro);
    return NextResponse.json({ erro: "Falha ao carregar os pedidos." }, { status: 500 });
  }
}
