/**
 * From the user menu, for every user (Saqr 2026-11-24): change your own PIN (type the current one first), and pick
 * after how long this device locks its screen when nobody touches it.
 */
import { useEffect, useState } from "react";
import { Bell, Fingerprint } from "lucide-react";
import { bioSupported, dropBio, enrollBio, hasBio } from "@/auth/biometric";
import { notifyMembers, pushSupported, staffSubscribed, subscribeStaff } from "@/modules/cc/hall/staffPush";
import { cn } from "@/lib/cn";
import { useSession } from "@/auth/session";
import { useRepo, useLive } from "@/data/hooks";
import { loadRaw, saveRaw } from "@/lib/storage";
import { Button, Dialog, Input, PIN_RULE, PinPad, Select, Switch, useToast } from "@/ui";

const LOCK_KEY = "westeros-os.autoLockMinutes";

/** minutes this device waits before locking: its own choice, else the restaurant's; 0 = never */
export function deviceLockMinutes(restaurantDefault: number): number {
  const v = loadRaw(LOCK_KEY);
  return v === null || v === "" ? restaurantDefault : Math.max(0, Number(v) || 0);
}

export function ChangePinDialog({ onClose }: { onClose: () => void }) {
  const s = useSession();
  const repo = useRepo();
  const { toast } = useToast();
  const [oldPin, setOld] = useState("");
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rid = s.restaurant?.id;
  const ok = /^\d{4,6}$/.test(oldPin) && PIN_RULE.test(pin) && pin === again;
  const save = async () => {
    if (!rid || !s.staff || !repo.auth.changeMyPin) return;
    setBusy(true);
    setError(null);
    try {
      await repo.auth.changeMyPin(rid, s.staff.id, oldPin, pin);
      dropBio(rid, s.staff.id); // the saved face/fingerprint held the old PIN: turn it on again with the new one
      toast({ tone: "success", title: "تم تغيير الـPIN", description: "من دلوقتي ادخل بالـPIN الجديد." });
      onClose();
    } catch (e) {
      const msg = String((e as Error).message ?? e);
      setError(/old_pin_wrong/.test(msg) ? "الـPIN الحالي غلط" : /pin_taken/.test(msg) ? "الـPIN ده مستخدم مع موظف تاني، اختار غيره" : "معرفناش نغيّره دلوقتي، جرّب تاني");
    } finally {
      setBusy(false);
    }
  };
  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 6);
  return (
    <Dialog open onClose={onClose} title="تغيير الـPIN" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!ok} onClick={save}>حفظ</Button></>}>
      <div className="grid gap-3">
        <Input label="الـPIN الحالي" type="password" inputMode="numeric" dir="ltr" autoComplete="current-password" value={oldPin} onChange={(e) => setOld(digits(e.target.value))} error={error} />
        <Input label="الـPIN الجديد (6 أرقام)" type="password" inputMode="numeric" dir="ltr" autoComplete="new-password" value={pin} onChange={(e) => setPin(digits(e.target.value))} hint="ممنوع يتكرر مع موظف تاني" />
        <Input label="اكتب الـPIN الجديد تاني" type="password" inputMode="numeric" dir="ltr" autoComplete="new-password" value={again} onChange={(e) => setAgain(digits(e.target.value))} error={again && again !== pin ? "مش زي الـPIN الجديد" : undefined} />
      </div>
    </Dialog>
  );
}

export function LockTimeDialog({ onClose }: { onClose: () => void }) {
  const settings = useLive("settings").data[0];
  const def = settings?.autoLockMinutes ?? 0;
  const { toast } = useToast();
  const [v, setV] = useState(() => loadRaw(LOCK_KEY) ?? "");
  const label = (m: number) => (m === 0 ? "أبداً" : m === 1 ? "دقيقة" : m === 2 ? "دقيقتين" : m <= 10 ? `${m} دقايق` : `${m} دقيقة`);
  const save = () => {
    saveRaw(LOCK_KEY, v);
    toast({ tone: "success", title: "تم حفظ وقت قفل الشاشة" });
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title="وقت قفل الشاشة" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={save}>حفظ</Button></>}>
      <div className="grid gap-3">
        <p className="text-[14px] text-muted">الشاشة بتتقفل لوحدها لو محدش لمس الجهاز المدة دي، وترجع بالـPIN. الاختيار ده للجهاز ده بس.</p>
        <Select
          label="اقفل الشاشة بعد"
          value={v}
          onChange={(e) => setV(e.target.value)}
          options={[{ value: "", label: `زي إعداد المطعم (${label(def)})` }, ...[1, 2, 3, 5, 10, 15, 30, 60].map((m) => ({ value: String(m), label: label(m) })), { value: "0", label: "أبداً" }]}
        />
      </div>
    </Dialog>
  );
}

/**
 * من ملف المستخدم (Saqr 2026-12-14 20:20): turn on signing in with this device's fingerprint / face instead of
 * typing the PIN (the PIN is typed once here and kept encrypted on this device, see auth/biometric.ts).
 */
export function BioDialog({ onClose }: { onClose: () => void }) {
  const s = useSession();
  const repo = useRepo();
  const { toast } = useToast();
  const rid = s.restaurant?.id ?? "";
  const mid = s.staff?.id ?? "";
  const [on, setOn] = useState(() => hasBio(rid, mid));
  const [can, setCan] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void bioSupported().then(setCan); }, []);
  const turnOn = async (pin: string) => {
    if (!s.staff) return false;
    setBusy(true);
    setError(null);
    try {
      const m = await repo.auth.verifyPin(rid, mid, pin);
      if (!m) { setError("الـPIN غلط"); return false; }
      await enrollBio(rid, mid, s.staff.name, pin);
      setOn(true);
      toast({ tone: "success", title: "تم تفعيل الدخول بالبصمة", description: "من شاشة الدخول دوس زرار البصمة بدل ما تكتب الـPIN." });
      return true;
    } catch {
      setError("البصمة ما اتفعلتش: اتلغت أو الجهاز رفض، جرّب تاني");
      return false;
    } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title="الدخول بالبصمة" footer={<Button variant="ghost" onClick={onClose}>إغلاق</Button>}>
      <div className="grid gap-4">
        <div className="flex items-center gap-3 rounded-2xl border border-line p-3">
          <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", on ? "bg-ok-soft text-ok" : "bg-surface-3 text-muted")}><Fingerprint className="size-6" aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{on ? "شغال على الجهاز ده" : "مقفول على الجهاز ده"}</p>
            <p className="text-[13px] text-muted">بيستعمل بصمة أو وش الجهاز نفسه، ومفيش حاجة بتطلع منه. فعّله على جهازك الشخصي بس.</p>
          </div>
          {on ? <Button size="sm" variant="outline" onClick={() => { dropBio(rid, mid); setOn(false); toast({ title: "اتقفل الدخول بالبصمة على الجهاز ده" }); }}>إيقاف</Button> : null}
        </div>
        {on ? null : can === false ? (
          <p className="rounded-xl bg-warn-soft px-3 py-2 text-[13px] font-semibold text-warn">الجهاز ده ما فيهوش بصمة أو قفل شاشة يقدر البرنامج يستعمله (أو المتصفح مش بيدعمه). جرّب من الموبايل بعد ما تثبّت البرنامج على الشاشة الرئيسية.</p>
        ) : can ? (
          <div className="grid justify-items-center gap-2">
            <p className="text-[13.5px] font-semibold">اكتب الـPIN بتاعك مرة واحدة عشان نفعّلها</p>
            <PinPad size="md" disabled={busy} error={error} onComplete={turnOn} />
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}

/** إشعارات الموبايل للمستخدم (Saqr 2026-12-14 20:20): approvals, requests, the walkie-talkie… reach the phone even when it is locked */
export function NotifyDialog({ onClose }: { onClose: () => void }) {
  const s = useSession();
  const repo = useRepo();
  const { toast } = useToast();
  const [state, setState] = useState<"loading" | "on" | "off" | "blocked" | "no">("loading");
  const [busy, setBusy] = useState(false);
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const standalone = window.matchMedia?.("(display-mode: standalone), (display-mode: fullscreen)").matches || (navigator as { standalone?: boolean }).standalone === true;
  const check = async () => {
    if (!pushSupported()) return setState("no");
    if (Notification.permission === "denied") return setState("blocked");
    setState((await staffSubscribed(repo, "radio")) ? "on" : "off");
  };
  useEffect(() => { void check(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const turnOn = async () => {
    if (!s.restaurant || !s.staff) return;
    setBusy(true);
    try {
      const ok = await subscribeStaff(repo, s.restaurant.id, s.branchId, s.staff.id, "radio");
      await check();
      if (ok) toast({ tone: "success", title: "الإشعارات اشتغلت", description: "هتوصلك حتى والموبايل مقفول." });
      else if (Notification.permission === "denied") toast({ tone: "error", title: "الإشعارات مقفولة من المتصفح", description: "افتحها من إعدادات الموقع في المتصفح وجرّب تاني." });
      else toast({ tone: "error", title: "معرفناش نشغّلها", description: repo.kind === "local" ? "مش متاحة في النسخة التجريبية." : "جرّب تاني بعد شوية." });
    } finally { setBusy(false); }
  };
  const test = async () => {
    if (!s.restaurant || !s.staff) return;
    setBusy(true);
    try {
      await notifyMembers(repo, s.restaurant.id, [s.staff.id], { title: "وستروس", body: "الإشعارات شغالة على الجهاز ده ✅", url: location.pathname, tag: `test-${s.staff.id}` });
      toast({ title: "اتبعت إشعار تجربة", description: "لو ماوصلش خلال ثواني، اقفل البرنامج وافتحه وجرّب تاني." });
    } finally { setBusy(false); }
  };
  const text = { loading: "بنشوف…", on: "شغالة على الجهاز ده", off: "مقفولة على الجهاز ده", blocked: "مقفولة من المتصفح", no: "الجهاز أو المتصفح ده مش بيدعمها" }[state];
  return (
    <Dialog open onClose={onClose} title="الإشعارات" footer={<Button variant="ghost" onClick={onClose}>إغلاق</Button>}>
      <div className="grid gap-4">
        <div className="flex items-center gap-3 rounded-2xl border border-line p-3">
          <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", state === "on" ? "bg-ok-soft text-ok" : "bg-surface-3 text-muted")}><Bell className="size-6" aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{text}</p>
            <p className="text-[13px] text-muted">الموافقات والطلبات والووكي توكي بتوصلك على الموبايل حتى وهو مقفول.</p>
          </div>
          {state === "off" ? <Button size="sm" loading={busy} onClick={turnOn}>فعّل</Button> : state === "on" ? <Button size="sm" variant="outline" loading={busy} onClick={test}>جرّب</Button> : null}
        </div>
        <MuteRow />
        {state === "blocked" ? <p className="rounded-xl bg-warn-soft px-3 py-2 text-[13px] font-semibold text-warn">اضغط على القفل جنب عنوان الموقع ← الإشعارات ← سماح، وبعدين ارجع هنا ودوس «فعّل».</p> : null}
        {(state === "no" || state === "off") && ios && !standalone ? <p className="rounded-xl bg-info-soft px-3 py-2 text-[13px] font-semibold text-info">على الآيفون: ثبّت البرنامج الأول (مشاركة ← إضافة للشاشة الرئيسية) وافتحه منها، وبعدين فعّل الإشعارات.</p> : null}
      </div>
    </Dialog>
  );
}

/** كتم التنبيهات على الجهاز ده (Saqr 2026-12-15 16:00): بيوقف طلب «فعّل الصوت والإشعارات» كل 3 دقايق */
export const alertsMuteKey = (staffId: string | null | undefined) => `westeros.alertsMuted.${staffId ?? "device"}`;
function MuteRow() {
  const s = useSession();
  const [muted, setMuted] = useState(() => loadRaw(alertsMuteKey(s.staff?.id)) === "1");
  return (
    <div className="rounded-2xl border border-line px-3 py-1">
      <Switch checked={muted} onChange={(v) => { setMuted(v); saveRaw(alertsMuteKey(s.staff?.id), v ? "1" : "0"); }} label="كتم التنبيهات على الجهاز ده" description="مش هيطلب منك تفعّل الصوت والإشعارات كل شوية." />
    </div>
  );
}
