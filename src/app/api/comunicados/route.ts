import { NextResponse } from "next/server";
import { SemPermissao, exigirPerfil } from "@/server/sessao";
import { registrarAuditoria } from "@/server/auditoria";
import {
  ErroComunicado,
  alunosParaComunicado,
  enviarComunicado,
} from "@/server/avisos/comunicados";
import type { ModeloComunicado } from "@/lib/avisos/comunicados";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function falha(erro: unknown, onde: string) {
  if (erro instanceof SemPermissao) {
    return NextResponse.json({ erro: erro.message }, { status: erro.status });
  }
  if (erro instanceof ErroComunicado) {
    return NextResponse.json({ erro: erro.message }, { status: 400 });
  }
  console.error(`[comunicados:${onde}]`, erro);
  return NextResponse.json({ erro: "Falha ao processar o comunicado." }, { status: 500 });
}

/**
 * GET /api/comunicados — alunos que quem está logado pode notificar
 * (admin: todos; professor: os das turmas dele).
 */
export async function GET() {
  try {
    const sessao = await exigirPerfil(["admin", "professor"]);
    return NextResponse.json({ alunos: await alunosParaComunicado(sessao) });
  } catch (erro) {
    return falha(erro, "listar");
  }
}

/**
 * POST /api/comunicados — envia agora.
 * Corpo: { todos: boolean, alunoIds: number[], modelo, titulo, corpo }.
 */
export async function POST(request: Request) {
  try {
    const sessao = await exigirPerfil(["admin", "professor"]);
    const dados = (await request.json().catch(() => null)) as {
      todos?: unknown;
      alunoIds?: unknown;
      modelo?: unknown;
      titulo?: unknown;
      corpo?: unknown;
    } | null;
    if (!dados) return NextResponse.json({ erro: "Pedido inválido." }, { status: 400 });

    const modelo: ModeloComunicado = dados.modelo === "mensalidade" ? "mensalidade" : "geral";
    const resumo = await enviarComunicado(sessao, {
      todos: dados.todos === true,
      alunoIds: Array.isArray(dados.alunoIds) ? dados.alunoIds.map(Number) : [],
      modelo,
      titulo: typeof dados.titulo === "string" ? dados.titulo : "",
      corpo: typeof dados.corpo === "string" ? dados.corpo : "",
    });

    await registrarAuditoria("comunicado.enviar", {
      atorId: sessao.id,
      detalhes: {
        comunicado: resumo.comunicadoId,
        modelo,
        todos: dados.todos === true,
        destinatarios: resumo.destinatarios,
        email: resumo.email,
        push: resumo.push,
        whatsapp: resumo.whatsapp,
      },
    });

    return NextResponse.json({ ok: true, resumo });
  } catch (erro) {
    return falha(erro, "enviar");
  }
}
