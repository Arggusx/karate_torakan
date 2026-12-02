/**
 * Datas no fuso da academia (Olho d'Água das Flores - AL, UTC−3, sem horário
 * de verão). `competenciaDoMes()` usa UTC; para "que dia é hoje" nos avisos
 * use estas funções.
 */

const FUSO = "America/Maceio";

/** Hoje em AAAA-MM-DD, no fuso da academia. */
export function hojeNaAcademia(agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(agora);
}

/** Dias de `de` até `ate` (AAAA-MM-DD). Positivo se `ate` vem depois. */
export function diasEntre(de: string, ate: string): number {
  const a = Date.UTC(+de.slice(0, 4), +de.slice(5, 7) - 1, +de.slice(8, 10));
  const b = Date.UTC(+ate.slice(0, 4), +ate.slice(5, 7) - 1, +ate.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}
