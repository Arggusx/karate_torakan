/**
 * Regras da semana grátis usadas no navegador e no servidor: qual turma
 * serve para cada idade e em que dias ela tem aula.
 */

export interface TurmaAgenda {
  id: number;
  nome: string;
  dias_semana: string;
  horario: string;
  hora_fim: string | null;
  faixa_etaria: string | null;
}

export const STATUS_PEDIDO = ["novo", "agendado", "veio", "matriculado", "desistiu"] as const;
export type StatusPedido = (typeof STATUS_PEDIDO)[number];

export const ROTULO_STATUS: Record<StatusPedido, string> = {
  novo: "Novo",
  agendado: "Agendado",
  veio: "Fez a semana",
  matriculado: "Matriculado",
  desistiu: "Desistiu",
};

/**
 * Faixa etária escrita na turma ("7 a 12 anos", "13 anos ou mais") em
 * números. Texto que não segue o padrão aceita qualquer idade.
 */
export function faixaDeIdade(texto: string | null): { min: number; max: number } {
  const numeros = (texto ?? "").match(/\d+/g)?.map(Number) ?? [];
  if (numeros.length === 0) return { min: 0, max: 200 };
  if (numeros.length === 1) return { min: numeros[0], max: 200 };
  return { min: numeros[0], max: numeros[1] };
}

/** Turma indicada para a idade, ou null se nenhuma aceita. */
export function turmaPorIdade<T extends TurmaAgenda>(turmas: T[], idade: number | null): T | null {
  if (idade === null) return null;
  return (
    turmas.find((turma) => {
      const { min, max } = faixaDeIdade(turma.faixa_etaria);
      return idade >= min && idade <= max;
    }) ?? null
  );
}

const DIAS: Record<string, number> = {
  domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6,
};

function semAcento(texto: string) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** "Terça, Quinta e Sexta" → [2, 4, 5]. */
export function diasDaSemana(texto: string): number[] {
  return Object.entries(DIAS)
    .filter(([nome]) => semAcento(texto).includes(nome))
    .map(([, numero]) => numero);
}

/**
 * Próximos dias de aula da turma, a partir de amanhã, em AAAA-MM-DD (data
 * local). Usado para a pessoa escolher o primeiro dia.
 */
export function proximosDiasDeAula(texto: string, quantos = 6, hoje = new Date()): string[] {
  const dias = diasDaSemana(texto);
  if (dias.length === 0) return [];
  const resultado: string[] = [];
  const cursor = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  for (let i = 1; i <= 35 && resultado.length < quantos; i += 1) {
    cursor.setDate(cursor.getDate() + 1);
    if (dias.includes(cursor.getDay())) {
      const m = String(cursor.getMonth() + 1).padStart(2, "0");
      const d = String(cursor.getDate()).padStart(2, "0");
      resultado.push(`${cursor.getFullYear()}-${m}-${d}`);
    }
  }
  return resultado;
}

/** "2026-12-03" → "qui, 03/12". */
export function rotuloDoDia(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  const data = new Date(a, m - 1, d);
  const semana = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][data.getDay()];
  return `${semana}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

/** Idade completa hoje a partir de AAAA-MM-DD, ou null se a data não vale. */
export function idadeEm(nascimento: string, hoje = new Date()): number | null {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(nascimento);
  if (!partes) return null;
  const [ano, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  let idade = hoje.getFullYear() - ano;
  if (hoje.getMonth() + 1 < mes || (hoje.getMonth() + 1 === mes && hoje.getDate() < dia)) idade -= 1;
  return idade >= 0 && idade < 120 ? idade : null;
}
