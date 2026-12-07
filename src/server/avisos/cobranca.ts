import "server-only";
import { sql } from "@/lib/db";
import { diasEntre, hojeNaAcademia } from "@/lib/datas";
import {
  textoAlertaEquipe,
  textoDoAviso,
  diaMes,
  nomeDaCompetencia,
  type TextoAviso,
  type TipoAviso,
} from "@/lib/avisos/textos";
import { ehMenorDeIdade } from "@/server/contato";
import { contaRecebeAvisos, modoAvisos, type ModoAvisos } from "@/server/avisos/config";
import {
  enviarEmail,
  enviarPush,
  enviarWhatsapp,
  linkNoPortal,
  type Resultado,
} from "@/server/avisos/canais";

/**
 * Avisos de mensalidade: quem recebe o quê, e o registro que impede repetir.
 *
 * Cada dia o cron olha as mensalidades em aberto e escolhe o aviso pela
 * JANELA em que o aluno está (não pelo dia exato), para um dia sem cron não
 * fazer o aviso sumir:
 *   d_menos_3   faltam 1 a 3 dias
 *   vencimento  do dia do vencimento até 2 dias depois
 *   d_mais_3    de 3 a 9 dias de atraso
 *   d_mais_10   10 dias ou mais (também alerta professor e admin)
 * Depois do d_mais_10 não há mais avisos automáticos daquele mês.
 *
 * Os avisos param assim que a mensalidade é paga: só entram mensalidades em
 * aberto, e o status é conferido de novo logo antes de cada envio.
 */

/** Só olha mensalidades vencidas há até 60 dias (o resto é caso para a equipe). */
const JANELA_ATRASO_DIAS = 60;

export function tipoPelaJanela(dias: number): TipoAviso | null {
  if (dias >= -3 && dias < 0) return "d_menos_3";
  if (dias >= 0 && dias < 3) return "vencimento";
  if (dias >= 3 && dias < 10) return "d_mais_3";
  if (dias >= 10) return "d_mais_10";
  return null;
}

interface LinhaAberta {
  mensalidade_id: number;
  aluno_id: number;
  competencia: string;
  vencimento: string;
  valor_centavos: number;
  nome: string;
  email: string | null;
  google_email: string | null;
  data_nascimento: string | null;
  idade: number | null;
  telefone: string | null;
  aceita_whatsapp: boolean | null;
  aceita_email_lembretes: boolean | null;
  avisos_piloto: boolean | null;
  responsavel_nome: string | null;
  responsavel_telefone: string | null;
  responsavel_email: string | null;
  professor_id: number | null;
}

/** Mensalidades em aberto de alunos ativos, mais antigas primeiro. */
async function mensalidadesEmAberto(hoje: string): Promise<LinhaAberta[]> {
  return (await sql`
    SELECT m.id AS mensalidade_id, m.aluno_id, m.competencia::text AS competencia,
           m.vencimento::text AS vencimento, m.valor_centavos,
           u.nome, u.email, u.google_email, u.data_nascimento::text AS data_nascimento, u.idade,
           u.telefone, u.aceita_whatsapp, u.aceita_email_lembretes, u.avisos_piloto,
           u.responsavel_nome, u.responsavel_telefone, u.responsavel_email,
           t.professor_id
      FROM mensalidades m
      JOIN users u ON u.id = m.aluno_id
      LEFT JOIN alunos_perfil ap ON ap.user_id = u.id
      LEFT JOIN turmas t ON t.id = ap.turma_id
     WHERE m.status IN ('pending', 'aberta')
       AND u.ativo = true
       AND ap.id IS NOT NULL -- só alunos (como no painel financeiro)
       AND m.vencimento <= (${hoje}::date + 3)
       AND m.vencimento >= (${hoje}::date - ${JANELA_ATRASO_DIAS}::int)
     ORDER BY m.aluno_id, m.vencimento`) as LinhaAberta[];
}

/**
 * E-mail de uma conta para os avisos: o da conta Google vinculada (é o que a
 * pessoa usa de verdade) e, sem Google, o cadastrado.
 */
export function emailDaConta(conta: { google_email?: string | null; email: string | null }) {
  return conta.google_email?.trim() || conta.email?.trim() || null;
}

/**
 * Para quem vão os avisos do aluno: ele mesmo ou, se menor, o responsável
 * (o e-mail do responsável vem primeiro; sem ele, o da conta do aluno).
 */
export type ContatoDoAluno = Pick<
  LinhaAberta,
  | "nome"
  | "email"
  | "google_email"
  | "data_nascimento"
  | "idade"
  | "telefone"
  | "aceita_whatsapp"
  | "responsavel_nome"
  | "responsavel_telefone"
  | "responsavel_email"
>;

export function destinoDoAluno(l: ContatoDoAluno) {
  const menor = ehMenorDeIdade(l.data_nascimento, l.idade);
  const primeiro = (nome: string | null) => (nome ?? "").trim().split(/\s+/)[0] || null;
  return {
    menor,
    saudacao: (menor ? primeiro(l.responsavel_nome) : null) ?? primeiro(l.nome) ?? "",
    aluno: menor ? l.nome : null,
    email: menor ? (l.responsavel_email?.trim() || emailDaConta(l)) : emailDaConta(l),
    whatsapp: l.aceita_whatsapp ? (menor ? l.responsavel_telefone : l.telefone) : null,
  };
}

// --------------------------------------------------------- trava e registro

type Canal = "email" | "push" | "whatsapp";

/**
 * Reserva o aviso antes de enviar. Devolve o id da linha, ou null se ele já
 * saiu (ou está saindo). Um envio que falhou pode ser tentado de novo até 3
 * vezes, nos dias seguintes, enquanto a janela valer.
 */
async function reservar(
  mensalidadeId: number,
  tipo: TipoAviso,
  canal: Canal,
  destinatarioId: number,
): Promise<number | null> {
  const linhas = await sql`
    INSERT INTO avisos_cobranca (mensalidade_id, tipo, canal, destinatario_id, status)
    VALUES (${mensalidadeId}, ${tipo}, ${canal}, ${destinatarioId}, 'enviando')
    ON CONFLICT (mensalidade_id, tipo, canal, destinatario_id) DO UPDATE
       SET status = 'enviando',
           tentativas = avisos_cobranca.tentativas + 1,
           erro = NULL,
           atualizado_em = now()
     WHERE avisos_cobranca.status = 'falhou' AND avisos_cobranca.tentativas < 3
    RETURNING id`;
  return linhas.length > 0 ? Number(linhas[0].id) : null;
}

async function registrar(id: number, resultado: Resultado) {
  const status = resultado.status;
  const msgId = status === "enviado" ? resultado.id : null;
  const erro =
    status === "falhou" ? resultado.erro : status === "pulado" ? resultado.motivo : null;
  await sql`
    UPDATE avisos_cobranca
       SET status = ${status}, provedor_msg_id = ${msgId}, erro = ${erro}, atualizado_em = now()
     WHERE id = ${id}`;
}

async function aindaEmAberto(mensalidadeId: number): Promise<boolean> {
  const linhas = await sql`SELECT status FROM mensalidades WHERE id = ${mensalidadeId}`;
  return ["pending", "aberta"].includes(String(linhas[0]?.status ?? ""));
}

async function enviarPorCanal(
  canal: Canal,
  dados: {
    mensalidadeId: number;
    tipo: TipoAviso;
    destinatarioId: number;
    executar: () => Promise<Resultado>;
  },
  relatorio: ItemRelatorio[],
) {
  const id = await reservar(dados.mensalidadeId, dados.tipo, canal, dados.destinatarioId);
  if (id === null) {
    relatorio.push({ ...base(dados, canal), status: "já enviado" });
    return;
  }
  if (!(await aindaEmAberto(dados.mensalidadeId))) {
    await registrar(id, { status: "pulado", motivo: "paga antes do envio" });
    relatorio.push({ ...base(dados, canal), status: "pulado: paga antes do envio" });
    return;
  }
  const resultado = await dados.executar();
  await registrar(id, resultado);
  relatorio.push({
    ...base(dados, canal),
    status:
      resultado.status === "pulado"
        ? `pulado: ${resultado.motivo}`
        : resultado.status === "falhou"
          ? `falhou: ${resultado.erro}`
          : resultado.status,
  });
}

function base(d: { mensalidadeId: number; tipo: TipoAviso; destinatarioId: number }, canal: Canal) {
  return { mensalidade_id: d.mensalidadeId, tipo: d.tipo, canal, destinatario_id: d.destinatarioId };
}

export interface ItemRelatorio {
  mensalidade_id: number;
  tipo: TipoAviso;
  canal: Canal | "—";
  destinatario_id: number;
  status: string;
}

// ------------------------------------------------------------- execução

export interface ResultadoCron {
  modo: ModoAvisos;
  hoje: string;
  simulacao: boolean;
  alunos_avaliados: number;
  avisos: ItemRelatorio[];
}

/**
 * Roda os avisos do dia. Com `simular`, só diz o que seria feito: não grava
 * nada e não envia nada.
 */
export async function executarAvisosDoDia(
  opcoes: { simular?: boolean; hoje?: string } = {},
): Promise<ResultadoCron> {
  const modo = modoAvisos();
  const hoje = opcoes.hoje ?? hojeNaAcademia();
  const simular = Boolean(opcoes.simular);
  const relatorio: ItemRelatorio[] = [];

  const linhas = await mensalidadesEmAberto(hoje);

  // Agrupa por aluno: um aviso por dia, disparado pela mensalidade MAIS
  // RECENTE (cada mês tem a sua sequência D−3 → D+10) e citando o total em
  // aberto. Um mês antigo que já passou do D+10 não trava os avisos do novo.
  const porAluno = new Map<number, LinhaAberta[]>();
  for (const linha of linhas) {
    const lista = porAluno.get(linha.aluno_id) ?? [];
    lista.push(linha);
    porAluno.set(linha.aluno_id, lista);
  }

  const linkPortal = linkNoPortal("/portal/aluno");
  const linkFinanceiro = linkNoPortal("/portal/professor");

  for (const lista of porAluno.values()) {
    const gatilho = lista[lista.length - 1]; // a mais recente: o gatilho
    const tipo = tipoPelaJanela(diasEntre(gatilho.vencimento, hoje));
    if (!tipo) continue;

    const emAberto = lista;
    const destino = destinoDoAluno(gatilho);
    const permitido = contaRecebeAvisos(gatilho);

    if (!permitido) {
      if (simular) {
        relatorio.push({
          mensalidade_id: gatilho.mensalidade_id,
          tipo,
          canal: "—",
          destinatario_id: gatilho.aluno_id,
          status: `fora do modo "${modo}"`,
        });
      }
      continue;
    }

    const texto = textoDoAviso(tipo, {
      saudacao: destino.saudacao,
      aluno: destino.aluno,
      competencia: gatilho.competencia,
      vencimento: gatilho.vencimento,
      valorCentavos: gatilho.valor_centavos,
      mesesEmAberto: emAberto.length,
      totalEmAbertoCentavos: emAberto.reduce((s, l) => s + l.valor_centavos, 0),
      linkPortal,
    });

    const comum = {
      mensalidadeId: gatilho.mensalidade_id,
      tipo,
      destinatarioId: gatilho.aluno_id,
    };

    if (simular) {
      relatorio.push(
        ...canaisPrevistos(gatilho, destino).map((canal) => ({
          ...base(comum, canal),
          status: `simulação: "${texto.assunto}"`,
        })),
      );
    } else {
      await enviarAoAluno(gatilho, destino, texto, tipo, comum, relatorio);
    }

    if (tipo === "d_mais_10") {
      await alertarEquipe(gatilho, emAberto, linkFinanceiro, simular, relatorio);
    }
  }

  return { modo, hoje, simulacao: simular, alunos_avaliados: porAluno.size, avisos: relatorio };
}

function canaisPrevistos(l: LinhaAberta, destino: ReturnType<typeof destinoDoAluno>): Canal[] {
  const canais: Canal[] = [];
  if (l.aceita_email_lembretes !== false && destino.email) canais.push("email");
  canais.push("push");
  if (destino.whatsapp) canais.push("whatsapp");
  return canais;
}

async function enviarAoAluno(
  l: LinhaAberta,
  destino: ReturnType<typeof destinoDoAluno>,
  texto: TextoAviso,
  tipo: TipoAviso,
  comum: { mensalidadeId: number; tipo: TipoAviso; destinatarioId: number },
  relatorio: ItemRelatorio[],
) {
  if (l.aceita_email_lembretes !== false && destino.email) {
    await enviarPorCanal(
      "email",
      {
        ...comum,
        executar: () =>
          enviarEmail(destino.email!, texto, {
            chaveIdempotencia: `aviso-${l.mensalidade_id}-${tipo}-email-${l.aluno_id}`,
            descadastroDe: l.aluno_id,
          }),
      },
      relatorio,
    );
  }

  await enviarPorCanal(
    "push",
    { ...comum, executar: () => enviarPush(l.aluno_id, texto, "/portal/aluno") },
    relatorio,
  );

  if (destino.whatsapp) {
    const situacao =
      tipo === "d_menos_3"
        ? `vence dia ${diaMes(l.vencimento)}`
        : tipo === "vencimento"
          ? "vence hoje"
          : `venceu em ${diaMes(l.vencimento)}`;
    await enviarPorCanal(
      "whatsapp",
      {
        ...comum,
        executar: () =>
          enviarWhatsapp(destino.whatsapp!, [
            destino.saudacao,
            nomeDaCompetencia(l.competencia),
            situacao,
          ]),
      },
      relatorio,
    );
  }
}

/** D+10: professor da turma e admin. No piloto, só quem está no piloto. */
async function alertarEquipe(
  l: LinhaAberta,
  emAberto: LinhaAberta[],
  linkFinanceiro: string,
  simular: boolean,
  relatorio: ItemRelatorio[],
) {
  const equipe = (await sql`
    SELECT id, nome, email, google_email, avisos_piloto, aceita_email_lembretes
      FROM users
     WHERE ativo = true
       AND (role = 'admin' OR id = ${l.professor_id ?? -1})`) as {
    id: number;
    nome: string;
    email: string | null;
    google_email: string | null;
    avisos_piloto: boolean | null;
    aceita_email_lembretes: boolean | null;
  }[];

  for (const pessoa of equipe) {
    const comum = { mensalidadeId: l.mensalidade_id, tipo: "d_mais_10" as const, destinatarioId: pessoa.id };
    if (!contaRecebeAvisos(pessoa)) {
      if (simular) relatorio.push({ ...base(comum, "email"), status: "equipe fora do modo" });
      continue;
    }
    const texto = textoAlertaEquipe({
      professor: pessoa.nome.split(" ")[0],
      aluno: l.nome,
      competencia: l.competencia,
      vencimento: l.vencimento,
      mesesEmAberto: emAberto.length,
      totalEmAbertoCentavos: emAberto.reduce((s, x) => s + x.valor_centavos, 0),
      linkFinanceiro,
    });
    if (simular) {
      relatorio.push({ ...base(comum, "email"), status: `simulação: "${texto.assunto}"` });
      relatorio.push({ ...base(comum, "push"), status: `simulação: "${texto.titulo}"` });
      continue;
    }
    const emailPessoa = emailDaConta(pessoa);
    if (emailPessoa) {
      await enviarPorCanal(
        "email",
        {
          ...comum,
          executar: () =>
            enviarEmail(emailPessoa, texto, {
              chaveIdempotencia: `aviso-${l.mensalidade_id}-d10-equipe-${pessoa.id}`,
            }),
        },
        relatorio,
      );
    }
    await enviarPorCanal(
      "push",
      { ...comum, executar: () => enviarPush(pessoa.id, texto, "/portal/professor") },
      relatorio,
    );
  }
}

// ------------------------------------------------- aviso no portal (banner)

export interface SituacaoMensalidade {
  visivel: boolean;
  estado?: "a_vencer" | "vence_hoje" | "atrasada";
  competencia?: string;
  vencimento?: string;
  valor_centavos?: number;
  dias?: number;
  meses_em_aberto?: number;
  total_em_aberto_centavos?: number;
}

/** Faltando até 5 dias, no dia, ou depois. Respeita o modo (piloto). */
export async function situacaoParaBanner(alunoId: number): Promise<SituacaoMensalidade> {
  const conta = (await sql`
    SELECT avisos_piloto FROM users WHERE id = ${alunoId} AND role = 'aluno' LIMIT 1`)[0] as
    | { avisos_piloto: boolean | null }
    | undefined;
  if (!conta || !contaRecebeAvisos(conta)) return { visivel: false };

  const hoje = hojeNaAcademia();
  const abertas = (await sql`
    SELECT competencia::text AS competencia, vencimento::text AS vencimento, valor_centavos
      FROM mensalidades
     WHERE aluno_id = ${alunoId} AND status IN ('pending', 'aberta')
     ORDER BY vencimento`) as { competencia: string; vencimento: string; valor_centavos: number }[];
  if (abertas.length === 0) return { visivel: false };

  const maisAntiga = abertas[0];
  const dias = diasEntre(maisAntiga.vencimento, hoje);
  if (dias < -5) return { visivel: false };

  const vencidas = abertas.filter((a) => a.vencimento <= hoje || a === maisAntiga);
  return {
    visivel: true,
    estado: dias < 0 ? "a_vencer" : dias === 0 ? "vence_hoje" : "atrasada",
    competencia: maisAntiga.competencia,
    vencimento: maisAntiga.vencimento,
    valor_centavos: maisAntiga.valor_centavos,
    dias: Math.abs(dias),
    meses_em_aberto: vencidas.length,
    total_em_aberto_centavos: vencidas.reduce((s, a) => s + a.valor_centavos, 0),
  };
}
