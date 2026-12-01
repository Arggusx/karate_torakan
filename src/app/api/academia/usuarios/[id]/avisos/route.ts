import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { SemPermissao, exigirPerfil } from "@/server/sessao";
import { registrarAuditoria } from "@/server/auditoria";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * PATCH /api/academia/usuarios/:id/avisos — só admin.
 *
 * Corpo: { avisosPiloto?: boolean, contaTeste?: boolean }
 *
 * - avisosPiloto: põe ou tira a conta do piloto dos avisos (vale quando
 *   AVISOS_MODO=piloto). É assim que o piloto cresce, aluno a aluno, sem deploy.
 * - contaTeste: conta de teste, fora dos totais do financeiro.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const alvoId = Number(id);
  if (!Number.isInteger(alvoId) || alvoId <= 0) {
    return NextResponse.json({ erro: "Id inválido." }, { status: 400 });
  }

  let corpo: { avisosPiloto?: unknown; contaTeste?: unknown };
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 });
  }
  const piloto = typeof corpo.avisosPiloto === "boolean" ? corpo.avisosPiloto : null;
  const teste = typeof corpo.contaTeste === "boolean" ? corpo.contaTeste : null;
  if (piloto === null && teste === null) {
    return NextResponse.json({ erro: "Nada para mudar." }, { status: 400 });
  }

  try {
    const admin = await exigirPerfil(["admin"]);
    const linhas = await sql`
      UPDATE users
         SET avisos_piloto = COALESCE(${piloto}::boolean, avisos_piloto),
             conta_teste   = COALESCE(${teste}::boolean, conta_teste)
       WHERE id = ${alvoId}
      RETURNING avisos_piloto, conta_teste`;
    if (linhas.length === 0) {
      return NextResponse.json({ erro: "Conta não encontrada." }, { status: 404 });
    }
    await registrarAuditoria("usuario.avisos", {
      atorId: admin.id,
      alvoId,
      detalhes: {
        ...(piloto !== null ? { avisosPiloto: piloto } : {}),
        ...(teste !== null ? { contaTeste: teste } : {}),
      },
    });
    return NextResponse.json({
      ok: true,
      avisos_piloto: linhas[0].avisos_piloto,
      conta_teste: linhas[0].conta_teste,
    });
  } catch (erro) {
    if (erro instanceof SemPermissao) {
      return NextResponse.json({ erro: erro.message }, { status: erro.status });
    }
    console.error("[usuarios/avisos]", erro);
    return NextResponse.json({ erro: "Falha ao salvar." }, { status: 500 });
  }
}
