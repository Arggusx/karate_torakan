import { NextResponse } from "next/server";
import { sessaoAtual } from "@/server/sessao";
import { marcarComunicadoLido } from "@/server/avisos/comunicados";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/conta/comunicados/:id/lido — o aluno fechou o popup. */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const sessao = await sessaoAtual();
  if (!sessao) return NextResponse.json({ erro: "Faça login." }, { status: 401 });
  if (sessao.perfil !== "aluno") {
    return NextResponse.json({ erro: "Só para alunos." }, { status: 403 });
  }

  const { id } = await params;
  const comunicadoId = Number(id);
  if (!Number.isInteger(comunicadoId) || comunicadoId <= 0) {
    return NextResponse.json({ erro: "Id inválido." }, { status: 400 });
  }

  try {
    await marcarComunicadoLido(sessao.id, comunicadoId);
    return NextResponse.json({ ok: true });
  } catch (erro) {
    console.error("[conta/comunicados/lido]", erro);
    return NextResponse.json({ erro: "Falha ao marcar como lido." }, { status: 500 });
  }
}
