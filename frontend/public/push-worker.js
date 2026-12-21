self.addEventListener("push", event => {
  let payload = {};
  try { payload = event.data?.json() ?? {}; } catch { /* Display a generic notification for malformed payloads. */ }
  const title = typeof payload.title === "string" ? payload.title.slice(0, 100) : "NearEarth";
  const body = typeof payload.body === "string" ? payload.body.slice(0, 300) : "Open NearEarth to view your notifications.";
  const tag = typeof payload.tag === "string" ? payload.tag.slice(0, 80) : "nearearth";
  event.waitUntil(self.registration.showNotification(title, {
    body,
    tag,
    icon: "/android-chrome-192x192.png",
    data: { url: "/#/alerts" },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const destination = new URL("/#/alerts", self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (existing) {
      await existing.navigate(destination);
      await existing.focus();
    } else await self.clients.openWindow(destination);
  })());
});
