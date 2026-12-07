/**
 * Comunicados enviados à mão por admin e professor: modelos prontos e as
 * variáveis que cada aluno recebe preenchidas. Puro (sem banco, sem env):
 * a prévia no navegador e o envio no servidor usam o mesmo código.
 */

import { diaMes, nomeDaCompetencia, reais } from "@/lib/avisos/textos";

export type ModeloComunicado = "geral" | "mensalidade";

export const LIMITE_TITULO = 120;
export const LIMITE_CORPO = 2000;

export const MODELOS: Record<
  ModeloComunicado,
  { rotulo: string; descricao: string; titulo: string; corpo: string }
> = {
  geral: {
    rotulo: "Aviso geral",
    descricao: "Aula cancelada, evento, recado da academia. Escreva o que quiser.",
    titulo: "Aviso da Academia Tigre",
    corpo: "Olá, {nome}!\n\n",
  },
  mensalidade: {
    rotulo: "Lembrete de mensalidade",
    descricao:
      "Vai só para quem tem mensalidade em aberto, com o mês, o valor e o vencimento de cada um.",
    titulo: "Mensalidade de {mes}",
    corpo:
      "Olá, {nome}!\n\n" +
      "A mensalidade{de_quem} de {mes} ({valor}) {situacao}.\n\n" +
      "Você pode pagar pelo portal (PIX ou cartão): {link}\n" +
      "Ou em mãos, com o professor. Se já pagou, desconsidere esta mensagem.",
  },
};

/** Variáveis que a pessoa pode escrever no texto, com a explicação. */
export const VARIAVEIS: { chave: string; explicacao: string; soMensalidade?: boolean }[] = [
  { chave: "nome", explicacao: "primeiro nome de quem lê (o responsável, se o aluno for menor)" },
  { chave: "aluno", explicacao: "nome completo do aluno" },
  { chave: "link", explicacao: "link do portal do aluno" },
  { chave: "mes", explicacao: "mês da mensalidade em aberto", soMensalidade: true },
  { chave: "valor", explicacao: "valor da mensalidade", soMensalidade: true },
  { chave: "vencimento", explicacao: "dia do vencimento (dd/mm)", soMensalidade: true },
  { chave: "situacao", explicacao: "\"vence no dia 10/12\", \"vence hoje\" ou \"venceu em 10/12…\"", soMensalidade: true },
  { chave: "de_quem", explicacao: "\" de Fulano\" quando quem lê é o responsável", soMensalidade: true },
];

export interface MensalidadeDoComunicado {
  competencia: string;
  vencimento: string;
  valorCentavos: number;
}

/** Valores das variáveis para um aluno. */
export function variaveisDoAluno(d: {
  saudacao: string;
  aluno: string;
  /** Nome do aluno quando quem lê é o responsável. */
  alunoMenor: string | null;
  linkPortal: string;
  hoje: string;
  mensalidade: MensalidadeDoComunicado | null;
}): Record<string, string> {
  const v: Record<string, string> = {
    nome: d.saudacao,
    aluno: d.aluno,
    link: d.linkPortal,
    de_quem: d.alunoMenor ? ` de ${d.alunoMenor}` : "",
  };
  if (d.mensalidade) {
    const venc = d.mensalidade.vencimento.slice(0, 10);
    v.mes = nomeDaCompetencia(d.mensalidade.competencia);
    v.valor = reais(d.mensalidade.valorCentavos);
    v.vencimento = diaMes(venc);
    v.situacao =
      venc > d.hoje
        ? `vence no dia ${diaMes(venc)}`
        : venc === d.hoje
          ? `vence hoje, ${diaMes(venc)}`
          : `venceu em ${diaMes(venc)} e ainda consta em aberto`;
  }
  return v;
}

/** Troca {chave} pelo valor. Chave desconhecida fica como está. */
export function preencher(texto: string, variaveis: Record<string, string>): string {
  return texto.replace(/\{([a-z_]+)\}/g, (inteiro, chave: string) =>
    chave in variaveis ? variaveis[chave] : inteiro,
  );
}

/** O texto usa alguma variável que só existe para quem tem mensalidade em aberto? */
export function usaVariavelDeMensalidade(texto: string): boolean {
  return VARIAVEIS.some((v) => v.soMensalidade && texto.includes(`{${v.chave}}`));
}
