import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { sessaoAtual } from "@/server/sessao";
import { registrarAuditoria } from "@/server/auditoria";
import { configPush } from "@/server/avisos/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Preferências de avisos da própria conta (Minha conta).
 *
 * GET   → { emailLembretes, push: { disponivel, chavePublica, aparelhos } }
 * PATCH → { emailLembretes: boolean }
 *
 * O aceite de WhatsApp fica em PATCH /api/conta (bloco "Contato e avisos").
 */
export async function GET() {
  const sessao = await sessaoAtual();
  if (!sessao) return NextResponse.json({ erro: "Faça login." }, { status: 401 });

  try {
    const [conta] = await sql`
      SELECT aceita_email_lembretes,
             (SELECT count(*)::int FROM push_inscricoes p WHERE p.user_id = u.id) AS aparelhos
        FROM users u WHERE u.id = ${sessao.id}`;
    const push = configPush();
    return NextResponse.json({
      disponivel: true,
      emailLembretes: conta?.aceita_email_lembretes !== false,
      push: {
        disponivel: push.ativo,
        chavePublica: push.publica,
        aparelhos: conta?.aparelhos ?? 0,
      },
    });
  } catch (erro) {
    // Migração 015 ainda não rodou: a tela esconde o bloco.
    if (erro instanceof Error && /does not exist/i.test(erro.message)) {
      return NextResponse.json({ disponivel: false });
    }
    console.error("[conta/avisos]", erro);
    return NextResponse.json({ erro: "Falha ao carregar os avisos." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const sessao = await sessaoAtual();
  if (!sessao) return NextResponse.json({ erro: "Faça login." }, { status: 401 });

  let corpo: { emailLembretes?: unknown };
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 });
  }
  if (typeof corpo.emailLembretes !== "boolean") {
    return NextResponse.json({ erro: "Informe emailLembretes." }, { status: 400 });
  }

  await sql`UPDATE users SET aceita_email_lembretes = ${corpo.emailLembretes} WHERE id = ${sessao.id}`;
  await registrarAuditoria("conta.avisos", {
    atorId: sessao.id,
    detalhes: { emailLembretes: corpo.emailLembretes },
  });
  return NextResponse.json({ ok: true, emailLembretes: corpo.emailLembretes });
}
