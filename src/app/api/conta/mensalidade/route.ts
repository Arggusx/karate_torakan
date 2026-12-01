import { NextResponse } from "next/server";
import { sessaoAtual } from "@/server/sessao";
import { situacaoParaBanner } from "@/server/avisos/cobranca";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/conta/mensalidade — o aviso de mensalidade do portal do aluno.
 *
 * O id vem da sessão, nunca da URL. Respeita AVISOS_MODO: no piloto, só quem
 * está na lista vê o aviso.
 */
export async function GET() {
  const sessao = await sessaoAtual();
  if (!sessao) return NextResponse.json({ erro: "Faça login." }, { status: 401 });
  if (sessao.perfil !== "aluno") return NextResponse.json({ visivel: false });

  try {
    return NextResponse.json(await situacaoParaBanner(sessao.id));
  } catch (erro) {
    console.error("[conta/mensalidade]", erro);
    // O aviso é um extra: se falhar, a tela segue sem ele.
    return NextResponse.json({ visivel: false });
  }
}
