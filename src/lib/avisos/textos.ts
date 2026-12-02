/**
 * Textos dos avisos de mensalidade: e-mail, push, WhatsApp e botão
 * "Avisar no WhatsApp". Puro (sem banco, sem env): roda no servidor e no
 * navegador, e um texto mudado aqui muda em todos os canais.
 *
 * Multa, juros e desconto estão desligados (aguardam o advogado): os textos
 * só falam do valor da mensalidade e da data.
 */

export type TipoAviso = "d_menos_3" | "vencimento" | "d_mais_3" | "d_mais_10";

const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** "2026-11-01" → "novembro/2026". */
export function nomeDaCompetencia(competencia: string): string {
  const [ano, mes] = competencia.slice(0, 10).split("-").map(Number);
  return `${MESES[mes - 1]}/${ano}`;
}

/** "2026-11-10" → "10/11". */
export function diaMes(data: string): string {
  const [, mes, dia] = data.slice(0, 10).split("-");
  return `${dia}/${mes}`;
}

export function reais(centavos: number): string {
  return `R$ ${(centavos / 100).toFixed(2).replace(".", ",")}`;
}

export interface DadosAviso {
  /** Primeiro nome de quem lê (aluno adulto ou responsável). */
  saudacao: string;
  /** Nome do aluno, quando quem lê é o responsável. */
  aluno: string | null;
  competencia: string;
  vencimento: string;
  valorCentavos: number;
  /** Quantas mensalidades em aberto (1 = só esta). */
  mesesEmAberto: number;
  totalEmAbertoCentavos: number;
  linkPortal: string;
}

export interface TextoAviso {
  assunto: string;
  /** Uma linha curta (título do push). */
  titulo: string;
  /** Corpo em texto simples, parágrafos separados por linha em branco. */
  corpo: string;
}

function deQuem(aluno: string | null) {
  return aluno ? ` de ${aluno}` : "";
}

export function textoDoAviso(tipo: TipoAviso, d: DadosAviso): TextoAviso {
  const mes = nomeDaCompetencia(d.competencia);
  const valor = reais(d.valorCentavos);
  const venc = diaMes(d.vencimento);
  const outras =
    d.mesesEmAberto > 1
      ? `\n\nAo todo há ${d.mesesEmAberto} mensalidades em aberto (${reais(d.totalEmAbertoCentavos)}).`
      : "";
  const rodape =
    `\n\nVocê pode pagar pelo portal (PIX ou cartão): ${d.linkPortal}\n` +
    "Ou em mãos, com o professor. Se já pagou, desconsidere esta mensagem.";

  switch (tipo) {
    case "d_menos_3":
      return {
        assunto: `Mensalidade de ${mes} vence dia ${venc}`,
        titulo: `Mensalidade vence dia ${venc}`,
        corpo: `Olá, ${d.saudacao}!\n\nA mensalidade${deQuem(d.aluno)} de ${mes} (${valor}) vence no dia ${venc}.${outras}${rodape}`,
      };
    case "vencimento":
      return {
        assunto: `Mensalidade de ${mes} vence hoje`,
        titulo: "Mensalidade vence hoje",
        corpo: `Olá, ${d.saudacao}!\n\nA mensalidade${deQuem(d.aluno)} de ${mes} (${valor}) vence hoje, ${venc}.${outras}${rodape}`,
      };
    case "d_mais_3":
    case "d_mais_10":
      return {
        assunto: `Mensalidade de ${mes} em aberto`,
        titulo: "Mensalidade em aberto",
        corpo: `Olá, ${d.saudacao}!\n\nA mensalidade${deQuem(d.aluno)} de ${mes} (${valor}) venceu em ${venc} e ainda consta em aberto.${outras}${rodape}`,
      };
  }
}

/** Alerta D+10 para professor e admin. */
export function textoAlertaEquipe(d: {
  professor: string;
  aluno: string;
  competencia: string;
  vencimento: string;
  mesesEmAberto: number;
  totalEmAbertoCentavos: number;
  linkFinanceiro: string;
}): TextoAviso {
  const mes = nomeDaCompetencia(d.competencia);
  return {
    assunto: `${d.aluno}: mensalidade de ${mes} em aberto desde ${diaMes(d.vencimento)}`,
    titulo: `${d.aluno}: mensalidade em aberto`,
    corpo:
      `Olá, ${d.professor}!\n\n${d.aluno} está com a mensalidade de ${mes} em aberto desde ${diaMes(d.vencimento)}` +
      ` (${d.mesesEmAberto} em aberto, ${reais(d.totalEmAbertoCentavos)} no total).\n\n` +
      `Veja no painel financeiro e, se for o caso, use "Avisar no WhatsApp": ${d.linkFinanceiro}`,
  };
}

/** Texto pronto para o botão "Avisar no WhatsApp" (o professor manda do celular dele). */
export function textoWhatsappManual(d: {
  saudacao: string;
  aluno: string | null;
  competencia: string;
  vencimento: string;
  valorCentavos: number;
  mesesEmAberto: number;
  linkPortal: string;
}): string {
  const mes = nomeDaCompetencia(d.competencia);
  const outras = d.mesesEmAberto > 1 ? ` (são ${d.mesesEmAberto} mensalidades em aberto)` : "";
  return (
    `Olá, ${d.saudacao}! Aqui é do Torakan Dojo. ` +
    `A mensalidade${deQuem(d.aluno)} de ${mes} (${reais(d.valorCentavos)}) ` +
    `venceu em ${diaMes(d.vencimento)} e ainda consta em aberto${outras}. ` +
    `Dá para pagar pelo portal: ${d.linkPortal} ou em mãos na aula. Obrigado!`
  );
}

/** Link wa.me com o número (só dígitos, DDD + número) e o texto. */
export function linkWhatsapp(telefone: string, texto: string): string {
  const digitos = telefone.replace(/\D/g, "");
  const comPais = digitos.startsWith("55") && digitos.length > 11 ? digitos : `55${digitos}`;
  return `https://wa.me/${comPais}?text=${encodeURIComponent(texto)}`;
}
