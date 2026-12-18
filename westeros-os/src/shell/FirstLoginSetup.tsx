/**
 * الدخول أول مرة (Saqr 2026-12-18): someone who got in with their national id / passport number can't use the app until
 * they pick their own password and their own 6-digit PIN (the PIN is also their approval code). After this the id
 * stops working; they sign in with the PIN, the password, or face / fingerprint.
 */
import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { KeyRound, LockKeyhole, ShieldCheck } from "lucide-react";
import { SETUP_KEY, useSession } from "@/auth/session";
import { rememberPin } from "@/auth/biometric";
import { useRepo } from "@/data/hooks";
import { loadRaw, saveRaw } from "@/lib/storage";
import { Button, Input } from "@/ui";

export function FirstLoginSetup() {
  const { staff, restaurant, signOut } = useSession();
  const repo = useRepo();
  const [due, setDue] = useState(() => loadRaw(SETUP_KEY));
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!due || !staff || !restaurant || staff.id !== due) return null;
  const digits = (v: string) => v.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "").slice(0, 6);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pw.length < 6) return setError("كلمة السر لازم 6 حروف أو أرقام على الأقل.");
    if (pw !== pw2) return setError("كلمتين السر مش زي بعض.");
    if (!/^\d{6}$/.test(pin)) return setError("الـPIN لازم 6 أرقام.");
    if (pin !== pin2) return setError("الـPIN مش زي بعض في المرتين.");
    if (!repo.auth.finishFirstLogin) return setError("الخدمة دي لسه بتتجهز، جرّب كمان شوية.");
    setBusy(true);
    try {
      await repo.auth.finishFirstLogin(restaurant.id, staff.id, pw, pin);
      rememberPin(restaurant.id, staff.id, staff.name, pin);
      saveRaw(SETUP_KEY, "");
      setDue("");
    } catch (err) {
      const code = (err as { code?: string }).code;
      setError(code === "pin_taken" ? "الـPIN ده مستخدم عند حد تاني، اختار رقم تاني." : code === "password_short" ? "كلمة السر قصيرة." : "معرفناش نحفظ. اتأكد من النت وجرّب تاني.");
    } finally {
      setBusy(false);
    }
  };
  return createPortal(
    <div className="fixed inset-0 z-[120] grid place-items-center overflow-y-auto bg-bg/95 p-4 backdrop-blur" dir="rtl" role="dialog" aria-modal="true" aria-labelledby="fls-title">
      <form onSubmit={(e) => void save(e)} className="grid w-full max-w-sm gap-4 rounded-3xl border border-line bg-surface p-6 shadow-sf">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-brass/15 text-brass-text"><ShieldCheck className="size-7" /></span>
        <div className="text-center">
          <h1 id="fls-title" className="text-[22px] font-bold">أهلاً {staff.name}</h1>
          <p className="mt-1 text-[14px] leading-relaxed text-muted">دي أول مرة تدخل. اختار كلمة سر وPIN خاصين بيك. رقم البطاقة مش هيشتغل تاني للدخول.</p>
        </div>
        <Input label="كلمة السر الجديدة" type="password" autoComplete="new-password" icon={<LockKeyhole />} size="lg" value={pw} onChange={(e) => setPw(e.target.value)} />
        <Input label="اكتب كلمة السر تاني" type="password" autoComplete="new-password" icon={<LockKeyhole />} size="lg" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        <Input label="الـPIN (6 أرقام، وهو كود الموافقات)" type="password" inputMode="numeric" autoComplete="off" dir="ltr" icon={<KeyRound />} size="lg" value={pin} onChange={(e) => setPin(digits(e.target.value))} />
        <Input label="اكتب الـPIN تاني" type="password" inputMode="numeric" autoComplete="off" dir="ltr" icon={<KeyRound />} size="lg" value={pin2} onChange={(e) => setPin2(digits(e.target.value))} error={error} />
        <Button type="submit" size="lg" block loading={busy}>احفظ وادخل</Button>
        <button type="button" onClick={() => void signOut()} className="text-[13.5px] font-semibold text-muted hover:text-ink">خروج</button>
      </form>
    </div>,
    document.body,
  );
}
