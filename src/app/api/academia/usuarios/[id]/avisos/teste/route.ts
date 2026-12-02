import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { SemPermissao, exigirPerfil } from "@/server/sessao";
import { registrarAuditoria } from "@/server/auditoria";
import { ehMenorDeIdade } from "@/server/contato";
import { emailDaConta } from "@/server/avisos/cobranca";
import { enviarEmail, enviarPush, enviarWhatsapp, type Resultado } from "@/server/avisos/canais";
import type { TextoAviso } from "@/lib/avisos/textos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/academia/usuarios/:id/avisos/teste — só admin.
 *
 * Manda agora um aviso de TESTE pelos canais reais (e-mail, push e, se a
 * conta aceitou e o WhatsApp estiver ligado, WhatsApp) e devolve o resultado
 * de cada um. Serve para conferir a entrega antes do primeiro aviso de
 * verdade. Não grava em avisos_cobranca, então não conta como aviso enviado
 * e não depende do modo (piloto ou não).
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const alvoId = Number(id);
  if (!Number.isInteger(alvoId) || alvoId <= 0) {
    return NextResponse.json({ erro: "Id inválido." }, { status: 400 });
  }

  try {
    const admin = await exigirPerfil(["admin"]);
    const conta = (await sql`
      SELECT id, nome, email, google_email, data_nascimento::text AS data_nascimento, idade,
             telefone, aceita_whatsapp, responsavel_nome, responsavel_email,
             responsavel_telefone
        FROM users
       WHERE id = ${alvoId}
       LIMIT 1`)[0] as
      | {
          id: number;
          nome: string;
          email: string | null;
          google_email: string | null;
          data_nascimento: string | null;
          idade: number | null;
          telefone: string | null;
          aceita_whatsapp: boolean | null;
          responsavel_nome: string | null;
          responsavel_email: string | null;
          responsavel_telefone: string | null;
        }
      | undefined;
    if (!conta) {
      return NextResponse.json({ erro: "Conta não encontrada." }, { status: 404 });
    }

    const menor = ehMenorDeIdade(conta.data_nascimento, conta.idade);
    const primeiro = (nome: string | null) => (nome ?? "").trim().split(/\s+/)[0] || "";
    const saudacao = (menor ? primeiro(conta.responsavel_nome) : "") || primeiro(conta.nome);
    // Mesma regra do aviso de verdade: Google vinculado primeiro, depois o cadastrado.
    const email = menor
      ? conta.responsavel_email?.trim() || emailDaConta(conta)
      : emailDaConta(conta);
    const whatsapp = conta.aceita_whatsapp
      ? menor
        ? conta.responsavel_telefone
        : conta.telefone
      : null;

    const texto: TextoAviso = {
      assunto: "Teste dos avisos da Academia Tigre",
      titulo: "Teste de aviso",
      corpo:
        `Olá${saudacao ? `, ${saudacao}` : ""}!\n\n` +
        "Este é um aviso de teste da Academia Tigre de Karatê. Se ele chegou, " +
        "os lembretes de mensalidade vão chegar por aqui também.\n\n" +
        "Não é preciso fazer nada.",
    };

    const momento = Date.now();
    const resultados: Record<string, string> = {};
    const descrever = (r: Resultado) =>
      r.status === "enviado"
        ? "enviado"
        : r.status === "simulado"
          ? "simulado (sem chave do Resend)"
          : r.status === "pulado"
            ? `não enviado: ${r.motivo}`
            : `falhou: ${r.erro}`;

    resultados.email = email
      ? descrever(
          await enviarEmail(email, texto, { chaveIdempotencia: `teste-${alvoId}-${momento}` }),
        )
      : "não enviado: conta sem e-mail";
    resultados.push = descrever(await enviarPush(alvoId, texto, "/portal/aluno"));
    if (whatsapp) {
      resultados.whatsapp = descrever(
        await enviarWhatsapp(whatsapp, [saudacao, "teste", "é só um teste"]),
      );
    }

    await registrarAuditoria("usuario.avisos.teste", {
      atorId: admin.id,
      alvoId,
      detalhes: resultados,
    });

    return NextResponse.json({ ok: true, resultados, para: email ? mascarar(email) : null });
  } catch (erro) {
    if (erro instanceof SemPermissao) {
      return NextResponse.json({ erro: erro.message }, { status: erro.status });
    }
    console.error("[usuarios/avisos/teste]", erro);
    return NextResponse.json({ erro: "Falha ao enviar o teste." }, { status: 500 });
  }
}

/** "dou***@gmail.com": mostra para onde foi sem expor o endereço inteiro. */
function mascarar(email: string) {
  const [nome, dominio] = email.split("@");
  return `${nome.slice(0, 3)}***@${dominio ?? ""}`;
}
