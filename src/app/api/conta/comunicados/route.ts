import { NextResponse } from "next/server";
import { sessaoAtual } from "@/server/sessao";
import { comunicadosNaoLidos } from "@/server/avisos/comunicados";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/conta/comunicados — comunicados que o aluno ainda não leu. */
export async function GET() {
  const sessao = await sessaoAtual();
  if (!sessao) return NextResponse.json({ erro: "Faça login." }, { status: 401 });
  if (sessao.perfil !== "aluno") return NextResponse.json({ comunicados: [] });

  try {
    return NextResponse.json({ comunicados: await comunicadosNaoLidos(sessao.id) });
  } catch (erro) {
    console.error("[conta/comunicados]", erro);
    // O popup é um extra: se falhar, a tela segue sem ele.
    return NextResponse.json({ comunicados: [] });
  }
}
