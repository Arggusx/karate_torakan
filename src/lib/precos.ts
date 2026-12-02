/**
 * Mensalidade mostrada na landing e na página de planos.
 *
 * Fica escrita aqui, e não lida de VALOR_MENSALIDADE_CENTAVOS, para a vitrine
 * não mudar junto com um valor de teste no .env. A cobrança de verdade (PIX,
 * cartão, cron das mensalidades) usa a variável de ambiente: ao mudar o preço,
 * mude os dois (R$ 69,90 = 6990 centavos).
 */
export const MENSALIDADE = "R$ 69,90";

/** Taxa de matrícula, paga uma vez: o mesmo valor de uma mensalidade. */
export const MATRICULA = "R$ 69,90";

/** Dia do mês em que toda mensalidade vence (vencimentoDaCompetencia). */
export const DIA_VENCIMENTO = 10;

/** "R$ 69,90" → { inteiro: "R$ 69", centavos: ",90" }, para o preço em destaque. */
export function partesDoPreco(preco: string) {
  const virgula = preco.lastIndexOf(",");
  return virgula < 0
    ? { inteiro: preco, centavos: "" }
    : { inteiro: preco.slice(0, virgula), centavos: preco.slice(virgula) };
}
