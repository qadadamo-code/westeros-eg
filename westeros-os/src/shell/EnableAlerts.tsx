/**
 * «فعّل الصوت والإشعارات» (Saqr 2026-12-15 16:00): any screen that rings or notifies asks again every 3 minutes while the
 * sound is locked or the notifications are off on this device, unless the user muted it from their profile
 * (القائمة > الإشعارات > كتم التنبيهات على الجهاز ده).
 */
import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { useSession } from "@/auth/session";
import { useRepo } from "@/data/hooks";
import { loadRaw } from "@/lib/storage";
import { audioReady, unlockAudio } from "@/lib/service-calls/sound";
import { pushSupported, staffSubscribed, subscribeStaff } from "@/modules/cc/hall/staffPush";
import { Button, useToast } from "@/ui";
import { alertsMuteKey } from "./AccountDialogs";

const EVERY = 3 * 60_000;

export function EnableAlerts() {
  const s = useSession();
  const repo = useRepo();
  const { toast } = useToast();
  const [push, setPush] = useState<"on" | "off" | "blocked" | "no">("no");
  const [sound, setSound] = useState(audioReady());
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const muted = loadRaw(alertsMuteKey(s.staff?.id)) === "1";

  // the first tap anywhere opens the sound
  useEffect(() => {
    const on = () => { unlockAudio(); window.setTimeout(() => setSound(audioReady()), 300); };
    document.addEventListener("pointerdown", on);
    return () => document.removeEventListener("pointerdown", on);
  }, []);
  useEffect(() => {
    let off = false;
    const check = async () => {
      if (!pushSupported() || repo.kind === "local") return !off && setPush("no");
      if (Notification.permission === "denied") return !off && setPush("blocked");
      const ok = Notification.permission === "granted" && (await staffSubscribed(repo, "radio").catch(() => false));
      if (!off) setPush(ok ? "on" : "off");
    };
    void check();
    return () => { off = true; };
  }, [repo, s.staff?.id]);
  const needed = !muted && !!s.staff && (!sound || push === "off" || push === "blocked");
  useEffect(() => {
    if (!needed) return setShow(false);
    const first = window.setTimeout(() => setShow(true), 8_000);
    const t = window.setInterval(() => setShow(true), EVERY);
    return () => { window.clearTimeout(first); window.clearInterval(t); };
  }, [needed]);

  const turnOn = async () => {
    unlockAudio();
    window.setTimeout(() => setSound(audioReady()), 300);
    if (push === "off" && s.restaurant && s.staff) {
      setBusy(true);
      try {
        const ok = await subscribeStaff(repo, s.restaurant.id, s.branchId, s.staff.id, "radio");
        setPush(ok ? "on" : Notification.permission === "denied" ? "blocked" : "off");
        if (ok) toast({ tone: "success", title: "الصوت والإشعارات اشتغلوا" });
      } finally { setBusy(false); }
    } else toast({ tone: "success", title: "الصوت اشتغل" });
    setShow(false);
  };
  if (!show || !needed) return null;
  return (
    <div role="dialog" aria-label="فعّل الصوت والإشعارات" className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-[70] mx-auto max-w-md rounded-2xl border border-brass/40 bg-surface p-3 shadow-sf-lg md:bottom-6">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brass-soft text-brass-text"><BellRing className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">فعّل الصوت والإشعارات</p>
          <p className="text-[13px] text-muted">
            {push === "blocked" ? "الإشعارات مقفولة من المتصفح: اضغط على القفل جنب عنوان الموقع ← الإشعارات ← سماح." : "عشان توصلك الطلبات والموافقات والنداءات بصوت، حتى والموبايل مقفول."}
          </p>
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setShow(false)}>بعدين</Button>
        <Button size="sm" loading={busy} onClick={() => void turnOn()}>فعّل</Button>
      </div>
    </div>
  );
}
