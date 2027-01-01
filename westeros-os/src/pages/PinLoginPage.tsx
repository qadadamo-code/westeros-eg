import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { Fingerprint, KeyRound, Mail, Smartphone, UserPlus, WifiOff } from "lucide-react";
import { bioRecords, bioSupported, bioUnlock, dropBio } from "@/auth/biometric";
import { useSession } from "@/auth/session";
import { useRepo } from "@/data/hooks";
import type { Restaurant } from "@/data/types";
import { WESTEROS_STAFF as DEMO_STAFF } from "@/data/westeros/staff";
import { useT } from "@/i18n/i18n";
import { Badge, Button, Dialog, EmptyState, Input, PinPad, spring, useReduced, useToast } from "@/ui";
import { Mark } from "@/shell/Logo";
import { AuthToggles, StarPattern } from "./AuthChrome";

const MAX_TRIES = 5;
const COOLDOWN_S = 30;

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function PinLoginPage() {
  const s = useSession();
  const repo = useRepo();
  const { t, loc, lang } = useT();
  const nav = useNavigate();
  const location = useLocation();
  const reduced = useReduced();
  const now = useClock();
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [tries, setTries] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const { toast } = useToast();
  const [bio, setBio] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [newcomer, setNewcomer] = useState(false);

  useEffect(() => {
    const rid = s.deviceRestaurantId;
    if (!rid || !bioRecords(rid).length) return setBio(false);
    void bioSupported().then(setBio);
  }, [s.deviceRestaurantId]);

  // face / fingerprint: the device unlocks the saved PIN, then the normal PIN sign-in runs
  const tryBio = async () => {
    const rid = s.deviceRestaurantId;
    if (!rid || bioBusy || cooldown) return;
    setBioBusy(true);
    try {
      const got = await bioUnlock(rid);
      if (!got) return;
      if (await s.pinSignIn(got.memberId, got.pin)) return;
      dropBio(rid, got.memberId);
      setBio(bioRecords(rid).length > 0);
      toast({ tone: "error", title: t("pin.bioStale") });
    } catch (e) {
      if ((e as { code?: string }).code === "shift_locked") return void shiftLocked(e as Error);
      toast({ tone: "error", title: t("pin.bioStale") });
    } finally {
      setBioBusy(false);
    }
  };

  useEffect(() => {
    if (s.status !== "ready" || !s.staff) return;
    // a link opened before signing in (a scanned batch sticker) continues to its page
    const from = (location.state as { from?: string } | null)?.from;
    // "/" lets RoleHome pick: the phone home on a personal phone, else the last or the role's screen
      nav(from && from !== "/" ? from : "/", { replace: true });
  }, [s.status, s.staff, s.role, nav, location.state]);

  useEffect(() => {
    const rid = s.deviceRestaurantId;
    if (!rid) return;
    repo.list("restaurants", { where: { id: rid } }).then((r) => setRestaurant(r[0] ?? null), () => {});
  }, [repo, s.deviceRestaurantId, s.user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const shiftLocked = (e: Error) => {
    const [head, ...rest] = e.message.split(". ");
    toast({ tone: "error", title: head, description: rest.join(". ") || undefined, duration: 7000 });
  };

  // PIN only (Mohammed 2026-11-24): no names to pick; the PIN says who the person is, then the welcome greets them
  const tryPin = async (pin: string) => {
    if (cooldown) return false;
    try {
      if (await s.pinSignIn(null, pin)) return true;
    } catch (e) {
      if ((e as { code?: string }).code === "pin_locked") {
        setTries(0);
        setCooldown(COOLDOWN_S);
        return false;
      }
      if ((e as { code?: string }).code === "shift_locked") {
        shiftLocked(e as Error);
        return "quiet" as const;
      }
      if ((e as { code?: string }).code === "pin_shared") {
        toast({ tone: "error", title: lang === "ar" ? "الرقم السري ده متسجل لأكتر من مستخدم" : "This PIN belongs to more than one user", description: lang === "ar" ? "ادخل بالإيميل وكلمة السر، وغيّر الرقم السري من قائمة المستخدمين." : "Sign in with email and change the PIN in the users list." });
        return false;
      }
      // the real reason, not always "no internet" (Saqr 2026-12-08: the owner's PIN said the net was down while it worked)
      const msg = String((e as { message?: string }).message ?? "");
      const net = !navigator.onLine || /fetch|network|timeout|offline/i.test(msg);
      toast({ tone: "error", title: net ? (lang === "ar" ? "النت بطيء أو مقطوع، جرّب تاني" : "Connection problem, try again") : (lang === "ar" ? "تعذر الدخول" : "Sign-in failed"), description: net ? undefined : msg.slice(0, 160) });
      console.error("pin sign-in", e);
      return false;
    }
    const n = tries + 1;
    setTries(n);
    if (n >= MAX_TRIES) {
      setTries(0);
      setCooldown(COOLDOWN_S);
    }
    return false;
  };

  const time = now.toLocaleTimeString(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { hour: "numeric", minute: "2-digit" });
  const date = now.toLocaleDateString(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-bg">
      <div className="pointer-events-none absolute inset-0 overflow-hidden text-primary" aria-hidden>
        <StarPattern className="absolute" opacity={0.09} />
      </div>
      <div className="pointer-events-none absolute -top-56 start-1/2 size-[760px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--sf-primary)_14%,transparent),transparent_62%)] rtl:translate-x-1/2" aria-hidden />

      <header className="relative flex items-center gap-3 p-4 sm:p-6">
        <Mark className="size-10" />
        <div className="min-w-0 leading-tight">
          <p className="truncate font-display text-[18px] font-semibold">{restaurant ? loc(restaurant.name) : t("app.name")}</p>
          <p className="truncate text-[12.5px] text-muted">{date}</p>
        </div>
        <p className="num ms-auto hidden text-[26px] font-medium text-ink-2 sm:block" dir="ltr">
          {time}
        </p>
        <AuthToggles />
      </header>

      <main className="relative flex flex-1 flex-col items-center px-4 pb-10 sm:px-6">
        {!s.deviceRestaurantId && repo.kind !== "local" ? (
          <LinkDevice />
        ) : !s.deviceRestaurantId ? (
          <EmptyState
            className="mt-16"
            icon={<Mail />}
            title={t("pin.needsDevice")}
            action={
              <Link to="/login" className="font-semibold text-primary underline-offset-4 hover:underline">
                {t("pin.emailInstead")}
              </Link>
            }
          />
        ) : (
          <motion.section
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reduced ? { duration: 0 } : spring.soft}
            className="flex w-full max-w-sm flex-col items-center"
          >
            <h1 className="mt-4 text-center text-[34px] leading-tight sm:text-[40px]">{t("pin.title")}</h1>
            <p className="mt-2 mb-8 text-center text-[15.5px] text-muted">{t("pin.subtitle")}</p>
            {!s.user && repo.kind !== "local" ? (
              s.offline ? (
                <EmptyState icon={<WifiOff />} title={t("pin.offline")} body={t("pin.offlineHint")} />
              ) : (
                <LinkDevice bare />
              )
            ) : (
              <>
                {bio ? (
                  <Button size="lg" variant="secondary" className="mb-6" icon={<Fingerprint />} loading={bioBusy} disabled={cooldown > 0} onClick={tryBio}>
                    {t("pin.bio")}
                  </Button>
                ) : null}
                <PinPad onComplete={tryPin} disabled={cooldown > 0} error={cooldown ? t("pin.cooldown", { s: cooldown }) : null} />
                {repo.kind !== "local" && lang === "ar" ? (
                  <button type="button" onClick={() => setNewcomer(true)} className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[14.5px] font-semibold text-primary hover:bg-surface-3">
                    <UserPlus className="size-4" aria-hidden /> موظف جديد؟ أول دخول
                  </button>
                ) : null}
                {newcomer && s.deviceRestaurantId ? <FirstPinOnDevice restaurantId={s.deviceRestaurantId} onClose={() => setNewcomer(false)} onDone={(pin) => { setNewcomer(false); void tryPin(pin); }} /> : null}
              </>
            )}
            {repo.kind === "local" ? (
              <Badge tone="brass" className="mt-6">
                {t("pin.demoHint", { pin: DEMO_STAFF[0].pin })}
              </Badge>
            ) : null}
            <div className={!s.user && repo.kind !== "local" && !s.offline ? "hidden" : "mt-8 text-center"}>
              <Link to="/login" className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[14px] font-semibold text-muted transition-colors hover:bg-surface-3 hover:text-ink">
                <Mail className="size-4" aria-hidden />
                {t("pin.emailInstead")}
              </Link>
            </div>
          </motion.section>
        )}
      </main>
    </div>
  );
}

/**
 * A device that isn't linked yet (an employee's own phone): the employee's mobile number as saved on their user card,
 * then their own PIN, once. After that the device stays linked and asks only for the PIN (or face / fingerprint).
 * (Saqr 2026-11-24)
 */
function LinkDevice({ bare }: { bare?: boolean }) {
  const s = useSession();
  const [phone, setPhone] = useState("");
  const [step, setStep] = useState<"phone" | "pin" | "secret">("phone");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailOf, setEmailOf] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const digits = phone.replace(/\D/g, "");
  const phoneOk = digits.length >= 10;
  const tryPin = async (pin: string) => {
    setError(null);
    try {
      const r = await s.linkDevice(phone, pin);
      if (r.ok) return true;
      if (r.reason === "email") setEmailOf(r.email ?? "");
      else setError(step === "secret" ? "رقم الموبايل أو كلمة السر / رقم البطاقة غلط. رقم البطاقة بيشتغل أول مرة بس." : "رقم الموبايل أو الـPIN غلط. اتأكد إن رقمك متسجل في بياناتك عند الإدارة.");
    } catch (e) {
      if ((e as { code?: string }).code === "link_locked") setLocked(true);
      else setError("معرفناش نوصل للسيرفر. اتأكد من النت وجرّب تاني.");
    }
    return false;
  };
  if (locked) return <EmptyState className={bare ? "" : "mt-16"} icon={<Smartphone />} title="محاولات غلط كتير" body="الدخول من جهاز جديد اتقفل 10 دقايق. استنى وجرّب تاني." />;
  if (emailOf !== null)
    return (
      <EmptyState
        className={bare ? "" : "mt-16"}
        icon={<Mail />}
        title="إنت ليك حساب بالإيميل"
        body={emailOf ? `ادخل بالإيميل ${emailOf} وكلمة السر بتاعتك.` : "ادخل بالإيميل وكلمة السر بتاعتك."}
        action={<Link to="/login" className="font-semibold text-primary underline-offset-4 hover:underline">الدخول بالإيميل</Link>}
      />
    );
  return (
    <section className={bare ? "flex w-full max-w-sm flex-col items-center" : "mt-6 flex w-full max-w-sm flex-col items-center"}>
      {!bare ? <h1 className="text-center text-[30px] leading-tight sm:text-[36px]">أول دخول على الجهاز ده</h1> : null}
      <p className="mt-2 mb-6 text-center text-[15px] text-muted">
        {step === "phone" ? "اكتب رقم موبايلك المتسجل في بياناتك. ده أول مرة بس." : step === "secret" ? "أول مرة: اكتب رقم البطاقة أو الجواز اللي في ملفك. بعد كده: كلمة السر بتاعتك." : "اكتب الـPIN بتاعك. بعد كده الجهاز هيطلب الـPIN بس أو البصمة."}
      </p>
      {step === "phone" ? (
        <form
          className="grid w-full gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (phoneOk) {
              setError(null);
              setStep("pin");
            }
          }}
        >
          <Input label="رقم الموبايل" type="tel" inputMode="tel" dir="ltr" autoComplete="tel" maxLength={18} icon={<Smartphone />} size="lg" value={phone} onChange={(e) => setPhone(e.target.value)} error={error} placeholder="01xxxxxxxxx" />
          <Button type="submit" size="lg" block disabled={!phoneOk}>التالي</Button>
        </form>
      ) : step === "secret" ? (
        <form
          className="grid w-full gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (secret.trim().length < 4 || busy) return;
            setBusy(true);
            await tryPin(secret.trim());
            setBusy(false);
          }}
        >
          <p className="-mt-3 mb-1 text-center text-[13.5px] font-semibold num" dir="ltr">{phone}</p>
          <Input label="رقم البطاقة (أول مرة) أو كلمة السر" type="password" autoComplete="current-password" dir="ltr" icon={<KeyRound />} size="lg" value={secret} onChange={(e) => setSecret(e.target.value)} error={error} />
          <Button type="submit" size="lg" block loading={busy} disabled={secret.trim().length < 4}>دخول</Button>
          <button type="button" onClick={() => { setStep("pin"); setError(null); }} className="mt-2 text-[14px] font-semibold text-muted hover:text-ink">الدخول بالـPIN</button>
        </form>
      ) : (
        <>
          <p className="-mt-3 mb-4 text-[13.5px] font-semibold num" dir="ltr">{phone}</p>
          <PinPad onComplete={tryPin} error={error} />
          <button type="button" onClick={() => { setStep("secret"); setError(null); }} className="mt-5 text-[14px] font-semibold text-primary hover:underline">أول مرة؟ ادخل برقم البطاقة، أو بكلمة السر</button>
          <button type="button" onClick={() => { setStep("phone"); setError(null); }} className="mt-6 text-[14px] font-semibold text-muted hover:text-ink">تغيير رقم الموبايل</button>
        </>
      )}
      <Link to="/login" className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[14px] font-semibold text-muted transition-colors hover:bg-surface-3 hover:text-ink">
        <Mail className="size-4" aria-hidden />
        الدخول بالإيميل (للإدارة)
      </Link>
    </section>
  );
}

/**
 * موظف جديد على جهاز مسجّل (Saqr 2027-01-01): a shared device (manufacturing, cashier) shows only the PIN pad. A new
 * employee types the mobile number and the national id / passport number from their file, picks their own PIN, and is in.
 * The device keeps its own account; this works once, for someone who has no PIN yet.
 */
function FirstPinOnDevice({ restaurantId, onClose, onDone }: { restaurantId: string; onClose: () => void; onDone: (pin: string) => void }) {
  const repo = useRepo();
  const [phone, setPhone] = useState("");
  const [nid, setNid] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const phoneOk = phone.replace(/\D/g, "").length >= 10;
  const pinOk = /^\d{6}$/.test(pin) && pin === pin2;
  const save = async () => {
    if (!repo.auth.deviceFirstPin || !phoneOk || nid.trim().length < 6 || !pinOk) return;
    setBusy(true);
    setError(null);
    try {
      const r = await repo.auth.deviceFirstPin(restaurantId, phone, nid, pin);
      if (r.ok) return onDone(pin);
      setError("رقم الموبايل أو رقم البطاقة مش مطابق لملفك، أو عندك PIN من قبل. لو نسيته اطلب من الإدارة.");
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(code === "pin_taken" ? "الـPIN ده مستخدم عند حد تاني، اختار رقم تاني." : code === "link_locked" ? "محاولات غلط كتير، استنى 10 دقايق وجرّب تاني." : code === "not_ready" ? "الخدمة دي بتشتغل بعد إقفال الليلة. لحد هداك الإدارة بتحطلك PIN من بطاقة المستخدم." : "تعذر الحفظ. اتأكد من النت وجرّب تاني.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} title="موظف جديد: أول دخول على الجهاز"
      footer={<div className="flex items-center justify-end gap-2"><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} disabled={!phoneOk || nid.trim().length < 6 || !pinOk} onClick={save}>احفظ وادخل</Button></div>}>
      <div className="grid gap-3">
        <p className="text-[13.5px] text-muted">اكتب رقم موبايلك ورقم البطاقة أو الجواز زي ما هم في ملفك، واختار PIN خاص فيك (6 أرقام). بعد هيك بتدخل بالـPIN بس.</p>
        <Input label="رقم الموبايل" type="tel" inputMode="tel" dir="ltr" icon={<Smartphone />} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01xxxxxxxxx" />
        <Input label="رقم البطاقة أو الجواز" type="password" dir="ltr" icon={<KeyRound />} value={nid} onChange={(e) => setNid(e.target.value)} />
        <Input label="الـPIN (6 أرقام)" type="password" inputMode="numeric" dir="ltr" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
        <Input label="اكتب الـPIN تاني" type="password" inputMode="numeric" dir="ltr" maxLength={6} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))} error={pin2.length === 6 && pin !== pin2 ? "الـPIN مش زي بعض في المرتين." : error} />
      </div>
    </Dialog>
  );
}
