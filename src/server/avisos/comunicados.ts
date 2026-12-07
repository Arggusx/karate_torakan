import "server-only";
import { sql } from "@/lib/db";
import { hojeNaAcademia } from "@/lib/datas";
import {
  LIMITE_CORPO,
  LIMITE_TITULO,
  preencher,
  usaVariavelDeMensalidade,
  variaveisDoAluno,
  type ModeloComunicado,
} from "@/lib/avisos/comunicados";
import type { TextoAviso } from "@/lib/avisos/textos";
import type { SessaoServidor } from "@/server/sessao";
import { destinoDoAluno, type ContatoDoAluno } from "@/server/avisos/cobranca";
import {
  enviarComunicadoWhatsapp,
  enviarEmail,
  enviarPush,
  linkNoPortal,
  type Resultado,
} from "@/server/avisos/canais";

/**
 * Comunicados: notificação escrita à mão por admin ou professor, para todos
 * os alunos ou para alguns. Vai por e-mail, push, WhatsApp (quando houver
 * modelo aprovado) e fica como popup no portal até o aluno ler.
 *
 * Quem pode mandar para quem:
 *  - admin: qualquer aluno ativo;
 *  - professor: só alunos das turmas dele.
 * O modo piloto não vale aqui (o envio é uma escolha de quem manda). Quem
 * desligou os e-mails em Minha conta continua sem receber e-mail.
 */

export class ErroComunicado extends Error {}

/** Mais que isso numa vez só passaria do tempo da função na Vercel. */
const MAX_DESTINATARIOS = 300;
/** Envios em paralelo (Resend aceita ~10 por segundo). */
const LOTE = 5;

interface LinhaAluno extends ContatoDoAluno {
  id: number;
  turma: string | null;
  aceita_email_lembretes: boolean | null;
}

export interface AlunoParaComunicado {
  id: number;
  nome: string;
  turma: string | null;
  /** Tem mensalidade em aberto (o lembrete de mensalidade só vai para estes). */
  emAberto: boolean;
}

async function alunosVisiveis(sessao: SessaoServidor): Promise<LinhaAluno[]> {
  const soDoProfessor = sessao.perfil === "professor";
  return (await sql`
    SELECT u.id, u.nome, u.email, u.google_email, u.data_nascimento::text AS data_nascimento,
           u.idade, u.telefone, u.aceita_whatsapp, u.aceita_email_lembretes,
           u.responsavel_nome, u.responsavel_telefone, u.responsavel_email,
           t.nome AS turma
      FROM users u
      JOIN alunos_perfil ap ON ap.user_id = u.id
      LEFT JOIN turmas t ON t.id = ap.turma_id
     WHERE u.ativo = true
       AND (${!soDoProfessor} OR t.professor_id = ${sessao.id})
     ORDER BY u.nome`) as LinhaAluno[];
}

/** Mensalidade em aberto mais antiga de cada aluno. */
async function mensalidadesMaisAntigas(ids: number[]) {
  if (ids.length === 0) return new Map<number, { competencia: string; vencimento: string; valor_centavos: number }>();
  const linhas = (await sql`
    SELECT DISTINCT ON (aluno_id) aluno_id, competencia::text AS competencia,
           vencimento::text AS vencimento, valor_centavos
      FROM mensalidades
     WHERE status IN ('pending', 'aberta') AND aluno_id = ANY(${ids})
     ORDER BY aluno_id, vencimento`) as {
    aluno_id: number;
    competencia: string;
    vencimento: string;
    valor_centavos: number;
  }[];
  return new Map(linhas.map((l) => [l.aluno_id, l]));
}

/** Lista da janela de envio: quem esta pessoa pode notificar. */
export async function alunosParaComunicado(
  sessao: SessaoServidor,
): Promise<AlunoParaComunicado[]> {
  const alunos = await alunosVisiveis(sessao);
  const abertas = await mensalidadesMaisAntigas(alunos.map((a) => a.id));
  return alunos.map((a) => ({
    id: a.id,
    nome: a.nome,
    turma: a.turma,
    emAberto: abertas.has(a.id),
  }));
}

function descrever(r: Resultado): string {
  const texto =
    r.status === "enviado"
      ? "enviado"
      : r.status === "simulado"
        ? "simulado"
        : r.status === "pulado"
          ? `pulado: ${r.motivo}`
          : `falhou: ${r.erro}`;
  return texto.slice(0, 80);
}

export interface ResumoComunicado {
  comunicadoId: number;
  destinatarios: number;
  portal: number;
  email: number;
  push: number;
  whatsapp: number;
  /** Alunos escolhidos que ficaram de fora, com o motivo. */
  ignorados: { nome: string; motivo: string }[];
}

export async function enviarComunicado(
  sessao: SessaoServidor,
  pedido: {
    todos: boolean;
    alunoIds: number[];
    modelo: ModeloComunicado;
    titulo: string;
    corpo: string;
  },
): Promise<ResumoComunicado> {
  const titulo = pedido.titulo.trim();
  const corpo = pedido.corpo.trim();
  if (!titulo) throw new ErroComunicado("Escreva um título.");
  if (!corpo) throw new ErroComunicado("Escreva a mensagem.");
  if (titulo.length > LIMITE_TITULO) throw new ErroComunicado("Título longo demais.");
  if (corpo.length > LIMITE_CORPO) throw new ErroComunicado("Mensagem longa demais.");

  const visiveis = await alunosVisiveis(sessao);
  const permitidos = new Map(visiveis.map((a) => [a.id, a]));
  const ignorados: ResumoComunicado["ignorados"] = [];

  let escolhidos: LinhaAluno[];
  if (pedido.todos) {
    escolhidos = visiveis;
  } else {
    const ids = [...new Set(pedido.alunoIds)].filter((id) => Number.isInteger(id) && id > 0);
    if (ids.length === 0) throw new ErroComunicado("Escolha pelo menos um aluno.");
    escolhidos = [];
    for (const id of ids) {
      const aluno = permitidos.get(id);
      if (aluno) escolhidos.push(aluno);
      else ignorados.push({ nome: `#${id}`, motivo: "fora das suas turmas" });
    }
  }
  if (escolhidos.length === 0) throw new ErroComunicado("Nenhum aluno para receber.");
  if (escolhidos.length > MAX_DESTINATARIOS) {
    throw new ErroComunicado(`No máximo ${MAX_DESTINATARIOS} alunos por envio.`);
  }

  // Lembrete de mensalidade (ou texto com {mes}, {valor}…): só quem tem em aberto.
  const precisaMensalidade =
    pedido.modelo === "mensalidade" ||
    usaVariavelDeMensalidade(titulo) ||
    usaVariavelDeMensalidade(corpo);
  const abertas = await mensalidadesMaisAntigas(escolhidos.map((a) => a.id));
  if (precisaMensalidade) {
    escolhidos = escolhidos.filter((a) => {
      if (abertas.has(a.id)) return true;
      ignorados.push({ nome: a.nome, motivo: "sem mensalidade em aberto" });
      return false;
    });
    if (escolhidos.length === 0) {
      throw new ErroComunicado("Nenhum dos alunos escolhidos tem mensalidade em aberto.");
    }
  }

  const comunicado = (await sql`
    INSERT INTO comunicados (autor_id, modelo, titulo, corpo)
    VALUES (${sessao.id}, ${pedido.modelo}, ${titulo}, ${corpo})
    RETURNING id`)[0] as { id: number };

  const hoje = hojeNaAcademia();
  const linkPortal = linkNoPortal("/portal/aluno");
  const resumo: ResumoComunicado = {
    comunicadoId: comunicado.id,
    destinatarios: escolhidos.length,
    portal: 0,
    email: 0,
    push: 0,
    whatsapp: 0,
    ignorados,
  };

  async function enviarPara(aluno: LinhaAluno) {
    const destino = destinoDoAluno(aluno);
    const mensalidade = abertas.get(aluno.id);
    const variaveis = variaveisDoAluno({
      saudacao: destino.saudacao,
      aluno: aluno.nome,
      alunoMenor: destino.aluno,
      linkPortal,
      hoje,
      mensalidade: mensalidade
        ? {
            competencia: mensalidade.competencia,
            vencimento: mensalidade.vencimento,
            valorCentavos: mensalidade.valor_centavos,
          }
        : null,
    });
    const texto: TextoAviso = {
      assunto: preencher(titulo, variaveis),
      titulo: preencher(titulo, variaveis),
      corpo: preencher(corpo, variaveis),
    };

    // Primeiro o popup do portal: ele vale mesmo se os outros canais falharem.
    const linha = (await sql`
      INSERT INTO comunicados_destinatarios (comunicado_id, aluno_id, titulo, corpo)
      VALUES (${comunicado.id}, ${aluno.id}, ${texto.titulo.slice(0, 160)}, ${texto.corpo})
      RETURNING id`)[0] as { id: number };
    resumo.portal += 1;

    const email =
      aluno.aceita_email_lembretes === false
        ? "pulado: desligou os e-mails"
        : destino.email
          ? descrever(
              await enviarEmail(destino.email, texto, {
                chaveIdempotencia: `comunicado-${comunicado.id}-${aluno.id}`,
                descadastroDe: aluno.id,
              }),
            )
          : "pulado: sem e-mail";
    const push = descrever(await enviarPush(aluno.id, texto, "/portal/aluno"));
    const whatsapp = destino.whatsapp
      ? descrever(await enviarComunicadoWhatsapp(destino.whatsapp, texto.titulo, texto.corpo))
      : "pulado: sem WhatsApp autorizado";

    if (email === "enviado" || email === "simulado") resumo.email += 1;
    if (push === "enviado") resumo.push += 1;
    if (whatsapp === "enviado") resumo.whatsapp += 1;

    await sql`
      UPDATE comunicados_destinatarios
         SET email_status = ${email}, push_status = ${push}, whatsapp_status = ${whatsapp}
       WHERE id = ${linha.id}`;
  }

  for (let i = 0; i < escolhidos.length; i += LOTE) {
    await Promise.all(
      escolhidos.slice(i, i + LOTE).map((aluno) =>
        enviarPara(aluno).catch((erro) => {
          console.error("[comunicados] falha para", aluno.id, erro);
          ignorados.push({ nome: aluno.nome, motivo: "erro ao enviar" });
        }),
      ),
    );
  }

  return resumo;
}

export interface ComunicadoDoAluno {
  id: number;
  titulo: string;
  corpo: string;
  criado_em: string;
}

/** Comunicados que o aluno ainda não leu, mais antigos primeiro. */
export async function comunicadosNaoLidos(alunoId: number): Promise<ComunicadoDoAluno[]> {
  try {
    return (await sql`
      SELECT id, titulo, corpo, criado_em::text AS criado_em
        FROM comunicados_destinatarios
       WHERE aluno_id = ${alunoId} AND lido_em IS NULL
       ORDER BY criado_em
       LIMIT 20`) as ComunicadoDoAluno[];
  } catch (erro) {
    // Migração 016 ainda não rodou: sem comunicados.
    if (erro instanceof Error && /relation .* does not exist/i.test(erro.message)) return [];
    throw erro;
  }
}

export async function marcarComunicadoLido(alunoId: number, id: number): Promise<boolean> {
  const linhas = await sql`
    UPDATE comunicados_destinatarios
       SET lido_em = now()
     WHERE id = ${id} AND aluno_id = ${alunoId} AND lido_em IS NULL
    RETURNING id`;
  return linhas.length > 0;
}
