import "server-only";
import { createHash } from "node:crypto";
import { sql } from "@/lib/db";
import {
  STATUS_PEDIDO,
  idadeEm,
  proximosDiasDeAula,
  type StatusPedido,
} from "@/lib/semanaGratis";
import { ErroContato, normalizarTelefone } from "@/server/contato";
import { listarTurmas } from "@/server/usuarios";

/**
 * Pedidos de semana grátis feitos pelo site (/comecar).
 *
 * Público: qualquer pessoa cria um pedido (com captcha e limite por IP).
 * Equipe: lista, muda a situação e apaga. Pedidos que não viraram matrícula
 * somem 180 dias depois de criados.
 */

export interface PedidoSemanaGratis {
  id: number;
  nome: string;
  data_nascimento: string;
  idade: number | null;
  telefone: string;
  email: string | null;
  responsavel_nome: string | null;
  responsavel_parentesco: string | null;
  turma_id: number | null;
  turma_nome: string | null;
  dia_preferido: string | null;
  observacao: string | null;
  status: StatusPedido;
  criado_em: string;
}

export class ErroPedido extends Error {}

const LIMITE_POR_IP_HORA = 3;
const DIAS_GUARDADOS = 180;

function hashIp(ip: string | null): string | null {
  if (!ip) return null;
  const sal = process.env.SESSION_SECRET ?? "";
  return createHash("sha256").update(`pedido:${sal}:${ip}`).digest("hex").slice(0, 32);
}

function texto(valor: unknown, maximo: number): string | null {
  if (typeof valor !== "string") return null;
  const limpo = valor.trim().replace(/\s+/g, " ");
  return limpo === "" ? null : limpo.slice(0, maximo);
}

export interface DadosPedido {
  nome?: unknown;
  dataNascimento?: unknown;
  telefone?: unknown;
  email?: unknown;
  responsavelNome?: unknown;
  responsavelParentesco?: unknown;
  turmaId?: unknown;
  diaPreferido?: unknown;
  observacao?: unknown;
  aceite?: unknown;
}

/** Valida e grava um pedido. Lança ErroPedido com mensagem para a pessoa. */
export async function criarPedido(dados: DadosPedido, ip: string | null): Promise<{ id: number }> {
  const nome = texto(dados.nome, 120);
  if (!nome || nome.length < 3) throw new ErroPedido("Informe o nome completo de quem vai treinar.");

  const nascimento = typeof dados.dataNascimento === "string" ? dados.dataNascimento : "";
  const idade = idadeEm(nascimento);
  if (idade === null) throw new ErroPedido("Informe uma data de nascimento válida.");
  if (idade < 7) throw new ErroPedido("As turmas começam aos 7 anos.");

  let telefone: string | null;
  try {
    telefone = normalizarTelefone(typeof dados.telefone === "string" ? dados.telefone : "");
  } catch (erro) {
    if (erro instanceof ErroContato) throw new ErroPedido(erro.message);
    throw erro;
  }
  if (!telefone) throw new ErroPedido("Informe um telefone com WhatsApp para a academia confirmar.");

  const email = texto(dados.email, 160)?.toLowerCase() ?? null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErroPedido("E-mail inválido.");

  const menor = idade < 18;
  const responsavelNome = menor ? texto(dados.responsavelNome, 120) : null;
  const responsavelParentesco = menor ? texto(dados.responsavelParentesco, 40) : null;
  if (menor && !responsavelNome) {
    throw new ErroPedido("Para menores de 18 anos, informe o nome do responsável.");
  }

  if (dados.aceite !== true) {
    throw new ErroPedido(
      menor
        ? "Confirme que você é o responsável e concorda com a política de privacidade."
        : "Confirme que concorda com a política de privacidade.",
    );
  }

  // Turma e dia precisam existir de verdade: nada de dia inventado.
  const turmas = await listarTurmas();
  const turmaId = Number(dados.turmaId);
  const turma = turmas.find((item) => item.id === turmaId) ?? null;
  if (!turma) throw new ErroPedido("Escolha a turma.");
  const dia = typeof dados.diaPreferido === "string" ? dados.diaPreferido : "";
  const diaPreferido = proximosDiasDeAula(turma.dias_semana, 12).includes(dia) ? dia : null;

  const observacao = texto(dados.observacao, 500);
  const ipHash = hashIp(ip);

  if (ipHash) {
    const [{ total }] = (await sql`
      SELECT count(*)::int AS total FROM pedidos_semana_gratis
       WHERE ip_hash = ${ipHash} AND criado_em > now() - interval '1 hour'`) as { total: number }[];
    if (total >= LIMITE_POR_IP_HORA) {
      throw new ErroPedido("Recebemos vários pedidos daqui há pouco. Tente de novo mais tarde ou fale com a academia.");
    }
  }

  // Limpeza: pedido antigo que não virou matrícula não fica guardado.
  await sql`
    DELETE FROM pedidos_semana_gratis
     WHERE status <> 'matriculado'
       AND criado_em < now() - make_interval(days => ${DIAS_GUARDADOS})`;

  const linhas = (await sql`
    INSERT INTO pedidos_semana_gratis
      (nome, data_nascimento, telefone, email, responsavel_nome, responsavel_parentesco,
       turma_id, dia_preferido, observacao, ip_hash)
    VALUES
      (${nome}, ${nascimento}::date, ${telefone}, ${email}, ${responsavelNome},
       ${responsavelParentesco}, ${turma.id}, ${diaPreferido}::date, ${observacao}, ${ipHash})
    RETURNING id`) as { id: number }[];
  return { id: linhas[0].id };
}

export async function listarPedidos(): Promise<PedidoSemanaGratis[]> {
  const linhas = (await sql`
    SELECT p.id, p.nome, to_char(p.data_nascimento, 'YYYY-MM-DD') AS data_nascimento,
           p.telefone, p.email, p.responsavel_nome, p.responsavel_parentesco,
           p.turma_id, t.nome AS turma_nome,
           to_char(p.dia_preferido, 'YYYY-MM-DD') AS dia_preferido,
           p.observacao, p.status,
           to_char(p.criado_em AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS criado_em
      FROM pedidos_semana_gratis p
      LEFT JOIN turmas t ON t.id = p.turma_id
     ORDER BY CASE p.status WHEN 'novo' THEN 0 WHEN 'agendado' THEN 1 WHEN 'veio' THEN 2 ELSE 3 END,
              p.criado_em DESC
     LIMIT 200`) as Omit<PedidoSemanaGratis, "idade">[];
  return linhas.map((linha) => ({ ...linha, idade: idadeEm(linha.data_nascimento) }));
}

export async function mudarStatus(id: number, status: unknown): Promise<boolean> {
  if (!STATUS_PEDIDO.includes(status as StatusPedido)) throw new ErroPedido("Situação inválida.");
  const linhas = await sql`
    UPDATE pedidos_semana_gratis SET status = ${status as string}, atualizado_em = now()
     WHERE id = ${id} RETURNING id`;
  return linhas.length > 0;
}

/** Apaga o pedido de vez (a pedido da pessoa, ou quando não interessa mais). */
export async function apagarPedido(id: number): Promise<boolean> {
  const linhas = await sql`DELETE FROM pedidos_semana_gratis WHERE id = ${id} RETURNING id`;
  return linhas.length > 0;
}
