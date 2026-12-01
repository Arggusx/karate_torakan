import { NextResponse } from "next/server";
import { ErroPedido, apagarPedido, mudarStatus } from "@/server/semanaGratis";
import { SemPermissao, exigirPerfil } from "@/server/sessao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function idDaRota(valor: string): number | null {
  const id = Number(valor);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function erroDe(erro: unknown) {
  if (erro instanceof SemPermissao) {
    return NextResponse.json({ erro: erro.message }, { status: erro.status });
  }
  if (erro instanceof ErroPedido) {
    return NextResponse.json({ erro: erro.message }, { status: 400 });
  }
  console.error("[semana-gratis/id]", erro);
  return NextResponse.json({ erro: "Não foi possível salvar." }, { status: 500 });
}

/** PATCH /api/semana-gratis/[id] — muda a situação do pedido (equipe). */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await exigirPerfil(["professor", "admin"]);
    const id = idDaRota((await params).id);
    if (!id) return NextResponse.json({ erro: "Pedido inválido." }, { status: 400 });
    const corpo = (await request.json().catch(() => ({}))) as { status?: unknown };
    if (!(await mudarStatus(id, corpo.status))) {
      return NextResponse.json({ erro: "Pedido não encontrado." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (erro) {
    return erroDe(erro);
  }
}

/** DELETE /api/semana-gratis/[id] — apaga o pedido de vez (equipe). */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await exigirPerfil(["professor", "admin"]);
    const id = idDaRota((await params).id);
    if (!id) return NextResponse.json({ erro: "Pedido inválido." }, { status: 400 });
    if (!(await apagarPedido(id))) {
      return NextResponse.json({ erro: "Pedido não encontrado." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (erro) {
    return erroDe(erro);
  }
}
