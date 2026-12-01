import { NextResponse } from "next/server";
import { SemPermissao, exigirPerfil } from "@/server/sessao";
import { VALOR_MENSALIDADE_CENTAVOS, listarSituacaoFinanceira } from "@/server/pagamentos";
import { contaRecebeAvisos, modoAvisos } from "@/server/avisos/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/financeiro/overview
 *
 * Panorama para professor e admin: quantas mensalidades cada aluno tem em
 * aberto e desde quando. Num sistema de pagamento voluntário, esta é a tela
 * que substitui a cobrança automática.
 *
 * Contas de teste (users.conta_teste) aparecem na lista, para a equipe poder
 * dar baixa nelas, mas ficam fora dos totais.
 *
 * O contato de WhatsApp só vem para quem aceitou receber e, com
 * AVISOS_MODO=piloto, só para quem está no piloto.
 */
export async function GET() {
  try {
    await exigirPerfil(["professor", "admin"]);

    const linhas = await listarSituacaoFinanceira();
    const alunos = linhas.map((linha) => ({
      ...linha,
      whatsapp: linha.whatsapp && contaRecebeAvisos(linha) ? linha.whatsapp : null,
    }));
    const reais = alunos.filter((a) => !a.conta_teste);

    return NextResponse.json({
      valor_mensalidade_centavos: VALOR_MENSALIDADE_CENTAVOS,
      modo_avisos: modoAvisos(),
      total_alunos: reais.length,
      alunos_com_pendencia: reais.filter((a) => a.em_aberto > 0).length,
      total_aberto_centavos: reais.reduce((soma, a) => soma + a.total_aberto_centavos, 0),
      alunos,
    });
  } catch (erro) {
    if (erro instanceof SemPermissao) {
      return NextResponse.json({ erro: erro.message }, { status: erro.status });
    }
    console.error("[financeiro/overview]", erro);
    return NextResponse.json(
      { erro: "Falha ao carregar o panorama financeiro." },
      { status: 500 },
    );
  }
}
