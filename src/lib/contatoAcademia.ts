/**
 * WhatsApp da academia, só com dígitos e o 55 do Brasil (ex.: 5582999990000).
 *
 * Vem de NEXT_PUBLIC_WHATSAPP_ACADEMIA. Sem a variável, os botões "falar no
 * WhatsApp" simplesmente não aparecem — nada quebra enquanto o número novo
 * não existe.
 */
export const WHATSAPP_ACADEMIA = (process.env.NEXT_PUBLIC_WHATSAPP_ACADEMIA ?? "").replace(/\D/g, "");

/** Link wa.me com a mensagem pronta, ou null sem número configurado. */
export function linkWhatsapp(mensagem: string): string | null {
  if (!WHATSAPP_ACADEMIA) return null;
  return `https://wa.me/${WHATSAPP_ACADEMIA}?text=${encodeURIComponent(mensagem)}`;
}
