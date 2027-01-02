/* Sufra OS service worker: app shell offline, static assets cache-first. Data lives in IndexedDB / Supabase. */
const VERSION = "sufra-os-v1"; // 2027-01-02: a slow page request opens the saved copy after 6 s // 2026-12-23: answered approvals close everywhere // 2026-12-22: item photos kept on the device // 2026-12-21: approval close push // 2026-12-08: approvals ring with sound and open /approvals // v2 2026-11-29: push; v3 2026-12-03: radio push
const SHELL = "/app/index.html";
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll([SHELL, "/app/manifest.webmanifest", "/app/icons/icon-192.png"])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== IMG && k !== "sw-auth").map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("message", (e) => {
  if (e.data === "skip-waiting") self.skipWaiting();
  // موافقة من الإشعار (Saqr 2026-12-08 13:40): the open app hands its sign-in to the worker so a notification button can answer
  if (e.data && e.data.type === "sb-auth") e.waitUntil(caches.open("sw-auth").then((c) => c.put("/__sb-auth", new Response(JSON.stringify(e.data)))));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // صور الأصناف (Saqr 2026-12-22): photos from other sites (the menu photos, uploaded pictures) are kept on the device and
  // shown from there next time, so the cashier doesn't download them again every day. Asked with CORS so the stored copy
  // is a real one (an opaque copy fills the device's storage); a site that refuses is just loaded as before.
  if (req.destination === "image" && url.origin !== location.origin && url.protocol === "https:") {
    e.respondWith(caches.open(IMG).then((c) => c.match(req.url).then((hit) => hit || fetch(req.url, { mode: "cors", credentials: "omit" }).then((res) => {
      if (res.ok) { c.put(req.url, res.clone()).then(trimImages); return res; }
      return fetch(req);
    }, () => fetch(req)))));
    return;
  }
  if (url.origin !== location.origin || !url.pathname.startsWith("/app/")) return;
  // Pages: network first so updates show immediately; offline → cached shell.
  if (req.mode === "navigate") {
    // شاشة بيضا على تابلت التصنيع (Saqr 2027-01-02): on a weak connection the page request could hang with nothing on
    // screen. After 6 s the saved copy opens (if there is one) while the network answer still refreshes it for next time.
    const net = fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(SHELL, copy)); } return res; });
    const slow = new Promise((ok) => setTimeout(ok, 6000)).then(() => caches.match(SHELL)).then((hit) => hit || net);
    e.respondWith(Promise.race([net, slow]).catch(() => caches.match(SHELL).then((hit) => hit || net)));
    return;
  }
  // Hashed assets, icons, images: cache first.
  if (/\/app\/(assets|icons|img)\//.test(url.pathname)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)).then(trim); } return res; })));
  }
});
// Every update of the app brings new file names; without a limit the old ones piled up on the device forever.
// Keep the newest files only (the cache lists entries oldest first).
const IMG = "sufra-img-v1";
const MAX_IMAGES = 1500;
let trimmingImg = false;
function trimImages() {
  if (trimmingImg) return;
  trimmingImg = true;
  caches.open(IMG).then((c) => c.keys().then((keys) => Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_IMAGES)).map((k) => c.delete(k))))).finally(() => { trimmingImg = false; });
}
const MAX_FILES = 600; // a little over one whole build (about 420 files)
let trimming = false;
function trim() {
  if (trimming) return;
  trimming = true;
  caches.open(VERSION).then((c) => c.keys().then((keys) => {
    const files = keys.filter((k) => /\/app\/(assets|icons|img)\//.test(new URL(k.url).pathname));
    return Promise.all(files.slice(0, Math.max(0, files.length - MAX_FILES)).map((k) => c.delete(k)));
  })).finally(() => { trimming = false; });
}
self.addEventListener("activate", () => trim());
// اللاسلكي (2026-11-25): a tap on a radio notification opens the radio screen of the app
function openUrl(url) {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url.startsWith(self.registration.scope) && "focus" in c) return c.navigate(url).then((w) => (w || c).focus()).catch(() => c.focus());
    return self.clients.openWindow(url);
  });
}
/** زرار «موافقة» / «رفض» في الإشعار نفسه: answers the request with the app's sign-in; false = open the app instead */
async function decide(d, action) {
  const hit = await (await caches.open("sw-auth")).match("/__sb-auth");
  if (!hit) return false;
  const a = await hit.json();
  if (!a.url || !a.key || !a.token) return false;
  const h = { apikey: a.key, authorization: "Bearer " + a.token, "content-type": "application/json" };
  // the request and who answers, read together (Saqr 2026-12-09: faster approvals)
  const [rows, ms] = await Promise.all([
    fetch(a.url + "/rest/v1/staff_requests?id=eq." + d.approval.id + "&select=id,status,data,restaurant_id", { headers: h }).then((r) => r.json()),
    fetch(a.url + "/rest/v1/memberships?id=eq." + d.approval.member + "&select=id,name,role", { headers: h }).then((r) => r.json()),
  ]);
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) return false;
  if (row.status !== "pending") {
    await self.registration.showNotification("الطلب اتقفل قبل كده", { body: row.status === "approved" ? "حد وافق عليه" : row.status === "declined" ? "حد رفضه" : "اتلغى", tag: "approval-" + row.id, silent: true });
    await new Promise((r) => setTimeout(r, 2500));
    (await self.registration.getNotifications({ tag: "approval-" + row.id })).forEach((n) => n.close());
    return true;
  }
  const m = Array.isArray(ms) ? ms[0] : null;
  if (!m) return false;
  const now = new Date().toISOString();
  const data = action === "approve" ? Object.assign({}, row.data, { approvedBy: { id: m.id, name: m.name, role: m.role }, decidedBy: m.name, decidedAt: now, fromNotification: true }) : Object.assign({}, row.data, { decidedBy: m.name, decidedAt: now, fromNotification: true });
  const res = await fetch(a.url + "/rest/v1/staff_requests?id=eq." + row.id + "&status=eq.pending", { method: "PATCH", headers: Object.assign({ prefer: "return=representation" }, h), body: JSON.stringify({ status: action === "approve" ? "approved" : "declined", data }) });
  if (!res.ok) return false;
  const out = await res.json().catch(() => []);
  if (!Array.isArray(out) || !out.length) return false;
  const act = row.data && row.data.action && row.data.action.kind ? row.data.action.kind : "action";
  fetch(a.url + "/rest/v1/audit_log", { method: "POST", headers: h, body: JSON.stringify({ restaurant_id: row.restaurant_id, actor_id: m.id, action: action === "approve" ? "approval." + act : "approval.declined", entity: "approval", data: { action: row.data.action, label: row.data.label, remote: true, notification: true, requestedBy: row.data.by, reason: row.data.reason } }) }).catch(() => undefined);
  await self.registration.showNotification(action === "approve" ? "✅ اتوافق على الطلب" : "❌ اترفض الطلب", { body: (row.data && row.data.label) || "", tag: "approval-" + row.id, silent: true });
  // the answer shows a moment and goes away by itself (Saqr 2026-12-23)
  await new Promise((r) => setTimeout(r, 2500));
  (await self.registration.getNotifications({ tag: "approval-" + row.id })).forEach((n) => n.close());
  return true;
}
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const nd = e.notification.data || {};
  if ((e.action === "approve" || e.action === "decline") && nd.approval) {
    e.waitUntil(decide(nd, e.action).catch(() => false).then((ok) => (ok ? undefined : openUrl((nd.url || self.registration.scope) + (String(nd.url || "").includes("?") ? "&" : "?") + "act=" + e.action))));
    return;
  }
  const url = nd.url || self.registration.scope;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if (c.url.startsWith(self.registration.scope) && "focus" in c) return c.navigate(url).then((w) => (w || c).focus()).catch(() => c.focus());
      return self.clients.openWindow(url);
    }),
  );
});
// تنبيه الزبون والموبايل مقفول (Saqr 2026-11-29): Web Push from the restaurant when the order is ready
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: e.data ? e.data.text() : "" }; }
  const title = d.title || "طلبك جاهز";
  // اللاسلكي: the open screen already rang and showed it
  const radio = String(d.tag || "").startsWith("radio-");
  const approval = String(d.tag || "").startsWith("approval-");
  // الطلب اترد عليه (Saqr 2026-12-21): the ringing notification turns quiet and goes away
  if (d.close) {
    const gone = () => self.registration.getNotifications({ tag: d.tag }).then((l) => l.forEach((n) => n.close()));
    e.waitUntil(gone().then(() => self.registration.showNotification(title, { body: d.body || "", tag: d.tag, silent: true })).then(() => new Promise((r) => setTimeout(r, 2500))).then(gone));
    return;
  }
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    // the open screen rings and shows the request itself
    if ((radio || approval) && list.some((c) => c.visibilityState === "visible")) return;
    return self.registration.showNotification(title, {
    body: d.body || "",
    tag: d.tag || "pickup",
    renotify: true,
    silent: false,
    requireInteraction: true,
    vibrate: [500, 200, 500, 200, 800, 200, 500],
    icon: "/app/icons/icon-192.png",
    badge: "/app/icons/icon-192.png",
    data: { url: d.url || self.registration.scope, approval: d.approval || null },
    actions: d.approval ? [{ action: "approve", title: "✅ موافقة" }, { action: "decline", title: "❌ رفض" }] : [],
    });
  }));
});
