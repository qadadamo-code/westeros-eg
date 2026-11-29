/** صوت واهتزاز وإشعار للصالة (شاشة الزبون، شاشة الكيو، الويتر والخدمات). No dependencies; every call is safe to fail. */

export type Sound = "bell" | "chime" | "none";

/** loud enough to hear in a busy hall: three tones, repeated `times` */
export function ring(sound: Sound = "bell", times = 2) {
  if (sound === "none") return;
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes = sound === "bell" ? [1320, 990, 1320] : [660, 880, 1100];
    const tone = (f: number, at: number) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = sound === "bell" ? "triangle" : "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.6, ctx.currentTime + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.45);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + at);
      o.stop(ctx.currentTime + at + 0.5);
    };
    for (let t = 0; t < times; t++) notes.forEach((f, i) => tone(f, t * 1.2 + i * 0.22));
    setTimeout(() => void ctx.close(), times * 1200 + 800);
  } catch {
    /* no audio */
  }
}

export function buzz() {
  try {
    navigator.vibrate?.([400, 150, 400, 150, 600]);
  } catch {
    /* no vibration */
  }
}

export const notifyState = (): NotificationPermission | "unsupported" => (typeof Notification === "undefined" ? "unsupported" : Notification.permission);

export async function askNotify(): Promise<NotificationPermission | "unsupported"> {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission !== "default") return Notification.permission;
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/** a phone notification (shows on a paired watch or band too); through the service worker when there is one */
export async function notify(title: string, body: string, tag: string, url = location.href) {
  if (notifyState() !== "granted") return;
  const opts: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = { body, tag, icon: `${import.meta.env.BASE_URL}icons/icon-192.png`, data: { url }, vibrate: [400, 150, 400, 150, 600], renotify: true, requireInteraction: true };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return void (await reg.showNotification(title, opts));
  } catch {
    /* fall back below */
  }
  try {
    new Notification(title, opts);
  } catch {
    /* not allowed here */
  }
}
