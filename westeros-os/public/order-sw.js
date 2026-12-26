// موقع الطلب /order/ (Saqr 2026-12-26 «تفعيل الإشعارات أخد وقت وبالآخر ما اتفعلش»): service worker صغير للتنبيه بس،
// من غير كاش السيستم. بيتقدم على /order/sw.js (vercel.json) عشان نطاقه يبقى /order/.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "طلبك جاهز", {
    body: d.body || "",
    tag: d.tag || "pickup",
    renotify: true,
    requireInteraction: true,
    vibrate: [500, 200, 500, 200, 800],
    icon: "/app/icons/icon-192.png",
    badge: "/app/icons/icon-192.png",
    data: { url: d.url || self.registration.scope },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url.startsWith(self.registration.scope) && "focus" in c) return c.navigate(url).then((w) => (w || c).focus()).catch(() => c.focus());
    return self.clients.openWindow(url);
  }));
});
