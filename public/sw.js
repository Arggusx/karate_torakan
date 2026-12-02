/*
 * Service worker do portal Torakan: só notificações (Web Push).
 * Não faz cache de nada: o site continua funcionando exatamente como antes.
 */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (evento) => evento.waitUntil(self.clients.claim()));

self.addEventListener("push", (evento) => {
  let dados = {};
  try {
    dados = evento.data ? evento.data.json() : {};
  } catch {
    dados = { corpo: evento.data ? evento.data.text() : "" };
  }
  const titulo = dados.titulo || "Torakan Dojo";
  evento.waitUntil(
    self.registration.showNotification(titulo, {
      body: dados.corpo || "",
      icon: "/icon.png",
      badge: "/icon.png",
      lang: "pt-BR",
      data: { url: dados.url || "/portal/aluno" },
    }),
  );
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const destino = new URL(evento.notification.data?.url || "/portal/aluno", self.location.origin).href;
  evento.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((janelas) => {
      for (const janela of janelas) {
        if (janela.url === destino && "focus" in janela) return janela.focus();
      }
      return self.clients.openWindow(destino);
    }),
  );
});
