import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { sessaoAtual } from "@/server/sessao";
import { configPush } from "@/server/avisos/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Inscrição de Web Push do aparelho atual.
 *
 * POST   { endpoint, keys: { p256dh, auth } } → guarda (ou move para esta conta)
 * DELETE { endpoint }                         → remove
 *
 * O endpoint vem do navegador (PushManager.subscribe) e aponta para o serviço
 * de push do próprio navegador (Google, Mozilla, Apple). Só aceitamos https.
 */

interface Inscricao {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
}

function endpointValido(valor: unknown): valor is string {
  if (typeof valor !== "string" || valor.length > 1000) return false;
  try {
    return new URL(valor).protocol === "https:";
  } catch {
    return false;
  }
}

function chaveValida(valor: unknown): valor is string {
  return typeof valor === "string" && valor.length > 0 && valor.length <= 200 && /^[A-Za-z0-9_\-=]+$/.test(valor);
}

export async function POST(request: Request) {
  const sessao = await sessaoAtual();
  if (!sessao) return NextResponse.json({ erro: "Faça login." }, { status: 401 });
  if (!configPush().ativo) {
    return NextResponse.json({ erro: "Notificações indisponíveis no momento." }, { status: 503 });
  }

  let corpo: Inscricao;
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 });
  }
  if (!endpointValido(corpo.endpoint) || !chaveValida(corpo.keys?.p256dh) || !chaveValida(corpo.keys?.auth)) {
    return NextResponse.json({ erro: "Inscrição inválida." }, { status: 400 });
  }

  // O mesmo aparelho pode trocar de conta (logout/login): a inscrição segue o login atual.
  await sql`
    INSERT INTO push_inscricoes (user_id, endpoint, p256dh, auth)
    VALUES (${sessao.id}, ${corpo.endpoint}, ${corpo.keys!.p256dh as string}, ${corpo.keys!.auth as string})
    ON CONFLICT (endpoint) DO UPDATE
       SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`;
  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function DELETE(request: Request) {
  const sessao = await sessaoAtual();
  if (!sessao) return NextResponse.json({ erro: "Faça login." }, { status: 401 });

  let corpo: Inscricao;
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 });
  }
  if (!endpointValido(corpo.endpoint)) {
    return NextResponse.json({ erro: "Inscrição inválida." }, { status: 400 });
  }
  await sql`DELETE FROM push_inscricoes WHERE endpoint = ${corpo.endpoint} AND user_id = ${sessao.id}`;
  return NextResponse.json({ ok: true });
}
