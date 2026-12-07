/* Service worker do app do celular: só notificações. Não guarda páginas em
 * cache (sem handler de fetch); o app continua indo à rede como no sistema. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (evento) => evento.waitUntil(self.clients.claim()));

self.addEventListener("push", (evento) => {
  let dados = {};
  try {
    dados = evento.data ? evento.data.json() : {};
  } catch {
    dados = { corpo: evento.data ? evento.data.text() : "" };
  }
  evento.waitUntil(
    Promise.all([
      self.registration.showNotification(dados.titulo || "Terrano", {
        body: dados.corpo || "",
        tag: dados.tag,
        icon: "/pwa/icone-192.png",
        badge: "/pwa/icone-192.png",
        data: { url: dados.url || "/financeiro" },
      }),
      // Com o app aberto, o sininho do topo atualiza o número na hora.
      self.clients.matchAll({ type: "window", includeUncontrolled: true })
        .then((janelas) => janelas.forEach((j) => j.postMessage({ tipo: "terrano:nova-notificacao" }))),
    ]),
  );
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const destino = new URL((evento.notification.data && evento.notification.data.url) || "/financeiro", self.location.origin);
  if (destino.origin !== self.location.origin) return;
  evento.waitUntil(
    (async () => {
      const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const janela = janelas.find((j) => new URL(j.url).origin === self.location.origin);
      if (janela) {
        await janela.focus();
        janela.postMessage({ tipo: "terrano:abrir", url: destino.pathname + destino.search });
        return;
      }
      await self.clients.openWindow(destino.href);
    })(),
  );
});
