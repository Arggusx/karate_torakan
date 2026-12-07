import "server-only";

/**
 * Chaves dos avisos de mensalidade. Tudo vem do ambiente; nada é enviado sem
 * que estas variáveis digam que pode.
 *
 * AVISOS_MODO decide QUEM recebe:
 *  - "desligado" (padrão, inclusive quando a variável falta): ninguém;
 *  - "piloto": só as contas com users.avisos_piloto = true. A lista muda pelo
 *    painel financeiro (admin), sem código e sem deploy;
 *  - "todos": todos os alunos ativos (e a equipe, no alerta D+10).
 * O modo vale para todos os canais: e-mail, push, WhatsApp e o aviso no portal.
 *
 * Por que coluna no banco e não uma lista no env: mudar env na Vercel só vale
 * depois de um novo deploy, e a lista do piloto vai crescer aluno a aluno. A
 * env fica como chave geral (desliga tudo na hora, com um redeploy).
 */

export type ModoAvisos = "desligado" | "piloto" | "todos";

export function modoAvisos(): ModoAvisos {
  const valor = process.env.AVISOS_MODO?.trim().toLowerCase();
  return valor === "piloto" || valor === "todos" ? valor : "desligado";
}

/** Esta conta pode receber avisos no modo atual? */
export function contaRecebeAvisos(conta: { avisos_piloto: boolean | null }): boolean {
  const modo = modoAvisos();
  if (modo === "todos") return true;
  if (modo === "piloto") return Boolean(conta.avisos_piloto);
  return false;
}

/** E-mail via Resend. Sem RESEND_API_KEY (dev, preview) o envio é simulado. */
export function configEmail() {
  return {
    chave: process.env.RESEND_API_KEY?.trim() || null,
    remetente: process.env.AVISOS_EMAIL_FROM?.trim() || "Torakan Dojo <avisos@torakandojo.com>",
    responderPara: process.env.AVISOS_EMAIL_REPLY_TO?.trim() || null,
  };
}

/** Web Push. Sem as chaves VAPID, o push fica desligado. */
export function configPush() {
  const publica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null;
  const privada = process.env.VAPID_PRIVATE_KEY?.trim() || null;
  return {
    ativo: Boolean(publica && privada),
    publica,
    privada,
    assunto: process.env.VAPID_SUBJECT?.trim() || "mailto:avisos@torakandojo.com",
  };
}

/**
 * WhatsApp Cloud API (Meta). Fase 3, desligada por padrão: só envia com
 * WHATSAPP_ATIVO=1, token e id do número. Ver docs/whatsapp-cloud-api.md.
 */
export function configWhatsapp() {
  const token = process.env.WHATSAPP_TOKEN?.trim() || null;
  const numeroId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || null;
  return {
    ativo: process.env.WHATSAPP_ATIVO === "1" && Boolean(token && numeroId),
    token,
    numeroId,
    modelo: process.env.WHATSAPP_TEMPLATE?.trim() || "hello_world",
    /**
     * Modelo para os comunicados de texto livre (envio manual). Precisa ser
     * aprovado na Meta com duas variáveis: {{1}} título e {{2}} mensagem.
     * Sem ele, os comunicados não vão por WhatsApp.
     */
    modeloComunicado: process.env.WHATSAPP_TEMPLATE_COMUNICADO?.trim() || null,
    idioma: process.env.WHATSAPP_TEMPLATE_IDIOMA?.trim() || "en_US",
    versaoApi: process.env.WHATSAPP_API_VERSION?.trim() || "v21.0",
  };
}
