/**
 * صوت عربي واهتزاز لشاشة المندوب (Saqr 2026-12-11): «عندك طلب جديد»، «الطلب جاهز في المطبخ»، «اتأخرت، كلم المشرف».
 * صوت الموبايل نفسه (من غير أي خدمة بفلوس)؛ لو الجهاز مفيهوش صوت عربي بيرن جرس بدل الكلام.
 */
import { useEffect, useRef } from "react";
import { ring } from "../hall/alert";

const KEY = "cc.driver.voice";
export const voiceOn = () => {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
};
export const setVoiceOn = (on: boolean) => {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode */
  }
};

let ctx: AudioContext | null = null;
function bell() {
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const t = ctx.currentTime;
    for (const [i, f] of [880, 1175, 880].entries()) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.22);
      g.gain.exponentialRampToValueAtTime(0.4, t + i * 0.22 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.22 + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(t + i * 0.22);
      o.stop(t + i * 0.22 + 0.21);
    }
  } catch {
    /* no audio */
  }
}

/** يقول الجملة بالعربي ويهز الموبايل */
export function say(text: string, buzz = true) {
  if (buzz) navigator.vibrate?.([300, 120, 300]);
  if (!voiceOn()) return;
  const s = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  const ar = s?.getVoices().find((v) => v.lang.toLowerCase().startsWith("ar"));
  if (!s || !ar) return bell();
  try {
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = ar;
    u.lang = ar.lang;
    u.rate = 0.95;
    s.speak(u);
  } catch {
    bell();
  }
}
/** أول لمسة على الشاشة بتفتح الصوت (الموبايلات بتمنعه قبلها) */
export function unlockAudio() {
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    void ctx.resume();
    window.speechSynthesis?.getVoices();
  } catch {
    /* ignore */
  }
}

/** بيتابع طلبات المندوب ويتكلم لما يجيله طلب جديد، أو طلب يجهز، أو يتأخر. أول تحميل ساكت */
export function useDriverAlerts(rows: { id: string; stage: string; late: string | null; number?: number }[], onAlert?: (msg: string) => void) {
  const prev = useRef<Map<string, { stage: string; late: string | null }> | null>(null);
  const key = rows.map((r) => `${r.id}:${r.stage}:${r.late ?? ""}`).join("|");
  useEffect(() => {
    const now = new Map(rows.map((r) => [r.id, { stage: r.stage, late: r.late }]));
    const before = prev.current;
    prev.current = now;
    if (!before) return;
    let msg = "";
    for (const r of rows) {
      const b = before.get(r.id);
      if (!b) msg ||= r.number ? `اتعينلك طلب جديد رقم ${r.number}` : "عندك طلب جديد";
      else if (r.late === "pickup" && !b.late) msg = r.number ? `اتأخرت على استلام طلب رقم ${r.number} من المطعم` : "اتأخرت على استلام الطلب من المطعم";
      else if (r.late === "road" && !b.late) msg = r.number ? `طلب رقم ${r.number} تأخر في الطريق، سلّمه أو بلّغ عن مشكلة` : "الطلب تأخر في الطريق";
      else if (r.late && !b.late) msg = "اتأخرت، كلم المشرف";
      else if (r.stage === "pass" && b.stage !== "pass") msg ||= "الطلب جاهز في المطبخ";
    }
    if (!msg) return;
    // تنبيه واضح (Saqr 2026-12-22): جرس واهتزاز ورسالة على الشاشة، مع الصوت
    ring("bell", 3);
    navigator.vibrate?.([600, 200, 600, 200, 600]);
    onAlert?.(msg);
    say(msg);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
