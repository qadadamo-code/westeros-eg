/**
 * شاشة المندوب «زر واحد» (Saqr 2026-12-11، المرحلة 1 من تطوير التوصيل): كل طلباته في لستة بيرتبها حسب طريقه، والطلب المختار قدامه، وزرار كبير بالخطوة الجاية بس
 * (استلمت ← وصلت للزبون ← سلّمت وخدت الفلوس)، بالصور والألوان والأرقام الكبيرة، وصوت عربي واهتزاز. المبلغ المطلوب تحصيله
 * بخط كبير، ومحفظة الكاش اللي معاه وحدها، وبدله النهارده، ووقت الوصول المتوقع، وزر «مشكلة» بيبلغ المشرف فورًا.
 * «استلمت» من الفرع و«وصلت» عند الزبون في حدود المسافة اللي في اعدادات التشغيل > التوصيل (من 2026-12-02).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Bike, Home, Satellite, Volume2, VolumeX } from "lucide-react";
import { useDb, useLive, useRepo } from "@/data/hooks";
import { useSession } from "@/auth/session";
import { cn } from "@/lib/cn";
import { formatMoney, type Units } from "@/lib/money";
import { Badge, Dialog, EmptyState, useToast } from "@/ui";
import { useRiderGps } from "@/modules/delivery/useRiderGps";
import { driverOf, methodOfOrder, methodsOf, driverKeeps, feeBasis } from "../finance/delivery";
import { canAt, customerPoint, metersBetween } from "./rules";
import { useDispatch, type DRow } from "./useDispatch";
import { arrive, deliver, navUrl, pickUp, PROBLEMS, reportProblem, waUrl, type ProblemKind } from "./ops";
import { allowanceFor, allowanceOf, cashLevel, minsLeft, walletOf } from "./wallet";
import { say, setVoiceOn, unlockAudio, useDriverAlerts, voiceOn } from "./voice";
import { TrackButton } from "./TrackButton";
import { driverPoints } from "./reports";
import { driverRateMaps, rateSetupOf } from "../ratings/model";
import { onlineOf } from "../online/setup";
import { listsOf } from "../lib";
import { uploadHallMedia } from "../hall/media";
import { ring } from "../hall/alert";
import { RoadAlarm } from "./RoadAlarm";

const GPS_TEXT = { off: "الموقع مقفول", waiting: "بيدور على الموقع…", sharing: "متصل", denied: "اسمح للموقع من إعدادات الموبايل", unavailable: "الموقع مش متاح" } as const;
const money = (u: number) => formatMoney(u as Units, { lang: "ar" });
const STEPS = [{ icon: "🏪", label: "المطبخ" }, { icon: "📦", label: "استلمت" }, { icon: "🛵", label: "في الطريق" }, { icon: "🏠", label: "وصلت" }, { icon: "💵", label: "سلّمت" }];
/** رقم الخطوة الحالية: 0 في المطبخ، 1 جاهز، 2 في الطريق، 3 وصل للزبون */
const stepOf = (r: DRow) => (r.stage === "road" ? (r.o.dispatch?.arrivedAt ? 3 : 2) : r.stage === "pass" ? 1 : 0);
const rank = (r: DRow) => (r.stage === "road" ? 0 : r.stage === "pass" ? 1 : 2);

export default function DriverScreen() {
  const db = useDb();
  const { staff, restaurant } = useSession();
  const repo = useRepo();
  const { toast } = useToast();
  const { rows, drivers, rules, shop, now } = useDispatch();
  const me = drivers.find((d) => staff && driverOf(d).memberId === staff.id) ?? null;
  const mine = me ? rows.filter((r) => r.o.driverId === me.id && r.stage !== "new") : [];
  // كل طلبات المندوب قدامه، وهو بيرتبهم حسب طريقه (Saqr 2026-12-15 18:44): الترتيب محفوظ على موبايله
  const routeKey = `westeros.driverRoute.${me?.id ?? ""}`;
  const [route, setRoute] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(routeKey) || "[]") as string[]; } catch { return []; } });
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => { try { setRoute(JSON.parse(localStorage.getItem(routeKey) || "[]") as string[]); } catch { /* private mode */ } }, [routeKey]);
  const byDefault = mine.filter((r) => r.stage !== "delivered").sort((a, b) => rank(a) - rank(b) || a.o.openedAt.localeCompare(b.o.openedAt));
  const pos = (id: string) => { const i = route.indexOf(id); return i < 0 ? 1e6 : i; };
  const active = byDefault.map((r, i) => ({ r, i })).sort((a, b) => pos(a.r.o.id) - pos(b.r.o.id) || a.i - b.i).map((x) => x.r);
  const done = mine.filter((r) => r.stage === "delivered");
  const cur = active.find((r) => r.o.id === focus) ?? active[0] ?? null;
  const moveRoute = (id: string, d: -1 | 1) => {
    const ids = active.map((r) => r.o.id);
    const i = ids.indexOf(id), j = i + d;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setRoute(ids);
    try { localStorage.setItem(routeKey, JSON.stringify(ids)); } catch { /* private mode */ }
  };
  const onRoad = active.some((r) => r.stage === "road");
  const gps = useRiderGps(db, me && staff ? staff.id : null, !!me, onRoad || active.some((r) => r.stage === "pass"));
  const fix = gps.last ? { lat: gps.last.lat, lng: gps.last.lng, accuracy: gps.last.accuracy } : null;
  const methods = methodsOf(useLive("finSettings").data[0]?.data ?? {});
  const share = (o: Pick<DRow["o"], "delivery" | "deliveryFee" | "branchId">) => { const m = methodOfOrder(methods, o); const f = feeBasis(o); return m && f ? driverKeeps(m, f) : 0; };
  const wallet = me ? walletOf(rows, me.id, share) : null;
  const level = wallet ? cashLevel(wallet.cash, rules.maxCash ?? 0) : "ok";
  const today = new Date().toDateString();
  const doneToday = done.filter((r) => r.o.dispatch?.deliveredAt && new Date(r.o.dispatch.deliveredAt).toDateString() === today);
  const allowance = me ? allowanceFor(allowanceOf(driverOf(me).allowance), doneToday.map((r) => ({ deliveredAt: r.o.dispatch!.deliveredAt!, to: customerPoint(r.o) })), shop) : 0;
  const feedback = useLive("guestFeedback").data;
  const mfgRow = useLive("mfgSettings").data[0];
  const rate = useMemo(() => driverRateMaps(feedback as never, rateSetupOf(onlineOf(mfgRow ? listsOf(mfgRow) : null).ratings), () => me?.id), [feedback, mfgRow, me?.id]);
  const points = me ? driverPoints(doneToday.map((r) => r.o), me.id, rules.lateRoadMin + 20, rate.stars, rate.pts).points : 0;
  useDriverAlerts(active.map((r) => ({ id: r.o.id, stage: r.stage, late: r.late, number: r.o.number })), (msg) => toast({ tone: "warn", title: `🔔 ${msg}`, duration: 12000 }));
  // «نادي المندوب» من شاشة التسليم بيرن هنا (Saqr 2026-12-21): طلباته، أو طلب توصيل لسه ما اتحددلوش مندوب
  const calls = me ? rows.filter((r) => r.o.dispatch?.calledAt && r.stage !== "delivered" && (r.o.driverId === me.id || !r.o.driverId)) : [];
  const callKey = calls.map((r) => `${r.o.id}:${r.o.dispatch?.calledAt}`).join("|");
  const heard = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    const seen = heard.current;
    const next = new Map(calls.map((r) => [r.o.id, r.o.dispatch!.calledAt!]));
    heard.current = next;
    if (!seen) return;
    const fresh = calls.find((r) => seen.get(r.o.id) !== r.o.dispatch!.calledAt && Date.now() - Date.parse(r.o.dispatch!.calledAt!) < 120_000);
    if (!fresh) return;
    unlockAudio();
    ring("bell", 4);
    navigator.vibrate?.([500, 200, 500, 200, 500]);
    say(`طلب رقم ${fresh.o.number} جاهز، تعال استلمه`);
    setFocus(fresh.o.id);
    toast({ tone: "warn", title: `📣 طلب #${fresh.o.number} جاهز`, description: "شاشة التسليم بتناديك، تعال استلم الطلب" });
  }, [callKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);
  const [proof, setProof] = useState(false);
  const [code, setCode] = useState("");
  const [shot, setShot] = useState<string | null>(null);
  const [voice, setVoice] = useState(voiceOn());
  const unlocked = useRef(false);

  if (!me)
    return (
      <Full>
        <div className="mx-auto max-w-lg p-4">
          <EmptyState icon={<Bike />} title="حسابك مش مربوط بمندوب" body="المدير يربطه من اعدادات التشغيل > التوصيل > المندوب > «حساب الدخول (شاشة المندوب)»." />
        </div>
      </Full>
    );

  const step = cur ? stepOf(cur) : 0;
  const rule = rules.proof ?? "none";
  const needProof = rule !== "none";
  const codeOk = !!cur?.o.dispatch?.otp && code.trim() === cur.o.dispatch.otp;
  const proofVal = codeOk ? { kind: "otp" as const } : shot ? { kind: "photo" as const, photo: shot } : null;
  const snap = async (f: File | undefined) => {
    if (!f || !restaurant) return;
    setBusy(true);
    const r = await uploadHallMedia(repo, restaurant.id, f);
    setBusy(false);
    if ("error" in r) toast({ tone: "error", title: r.error });
    else setShot(r.url);
  };
  const go = async () => {
    if (!cur || busy) return;
    const kind = step === 1 ? "pickup" : step === 2 ? "drop" : null;
    if (step === 1 && level === "over") return say("ورّد الفلوس للكاشير الأول"), toast({ tone: "error", title: "ورّد الفلوس الأول", description: `معاك ${money(wallet!.cash)}، أكتر من الحد. ورّدهم للكاشير وبعدين خد الطلب.` });
    if (kind) {
      const check = canAt(kind, rules, fix, kind === "pickup" ? shop : customerPoint(cur.o));
      if (!check.ok) return toast({ tone: "error", title: kind === "pickup" ? "مش في الفرع" : "مش عند الزبون", description: check.reason });
    }
    setBusy(true);
    try {
      if (step === 1) await pickUp(db, cur.o, cur.readyAt, cur.road);
      else if (step === 2) await arrive(db, cur.o);
      else if (step === 3) {
        // إثبات التسليم: الكود اللي الزبون شايفه في لينك المتابعة، أو صورة عند الباب
        if (needProof && !proof) { setBusy(false); setCode(""); setShot(null); setProof(true); return; }
        await deliver(db, cur.o, { collected: cur.due, at: fix ? { lat: fix.lat, lng: fix.lng } : null, proof: proofVal });
        setProof(false);
      }
      navigator.vibrate?.(80);
      toast({ tone: "success", title: step === 1 ? "اتسجل الاستلام" : step === 2 ? "اتسجل الوصول" : "اتسجل التسليم" });
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  const flag = async (k: ProblemKind | null) => {
    if (!cur) return;
    setProblem(false);
    try {
      await reportProblem(db, cur.o, k);
      toast({ tone: k ? "warn" : "success", title: k ? "المشرف اتبلّغ" : "تمام، كمّل" });
    } catch (e) {
      toast({ tone: "error", title: "تعذر الإرسال", description: String((e as Error)?.message ?? e) });
    }
  };
  const btn = !cur ? null
    : step === 0 ? { icon: "⏳", text: "الطلب لسه في المطبخ", cls: "bg-surface-2 text-muted", off: true }
    : step === 1 ? { icon: "📦", text: "استلمت الطلب", cls: "bg-brass text-black", off: false }
    : step === 2 ? { icon: "🏠", text: "وصلت للزبون", cls: "bg-info text-white", off: false }
    : { icon: cur.due > 0 ? "💵" : "✅", text: cur.due > 0 ? "سلّمت وخدت الفلوس" : "سلّمت", cls: "bg-ok text-white", off: false };
  const cp = cur ? customerPoint(cur.o) : null;
  const km = cur && cp ? (fix && cur.stage === "road" ? metersBetween(fix, cp) : shop ? metersBetween(shop, cp) : null) : null;
  const left = cur ? minsLeft(cur.eta, now) : null;
  const pr = cur?.o.dispatch?.problem ? PROBLEMS[cur.o.dispatch.problem.kind] : null;

  return (
    <Full>
      <RoadAlarm rows={mine} rules={rules} now={now} role="driver" onOpen={setFocus} />
    <div className="mx-auto grid max-w-lg gap-3 p-3 pb-24" onPointerDown={() => { if (!unlocked.current) { unlocked.current = true; unlockAudio(); } }}>
      <div className="grid gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="min-w-0 truncate text-[22px] font-black">{me.name}</h1>
          <button type="button" aria-label={voice ? "اقفل الصوت" : "شغّل الصوت"} onClick={() => { const v = !voice; setVoice(v); setVoiceOn(v); if (v) say("الصوت شغال", false); }} className="grid size-10 shrink-0 place-items-center rounded-full border border-line">{voice ? <Volume2 className="size-5" /> : <VolumeX className="size-5 text-muted" />}</button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[14px] font-semibold text-muted">✅ {doneToday.length} النهارده{points ? <> · ⭐ <span className="num">{points}</span> نقطة</> : null}{allowance ? <> · بدلك <span className="num">{money(allowance)}</span></> : null}</span>
          <Badge tone={gps.state === "sharing" ? "ok" : gps.state === "waiting" ? "warn" : "danger"} dot pulse={gps.state === "sharing"} icon={<Satellite />}>{GPS_TEXT[gps.state]}</Badge>
        </div>
      </div>

      {/* محفظة المندوب: الكاش اللي معاه دلوقتي، ولو عدّى الحد يورّد قبل ما ياخد طلب جديد */}
      {wallet && (wallet.cash > 0 || wallet.prepaid.length > 0) ? (
        <div className={cn("flex items-center justify-between gap-2 rounded-2xl border-2 px-4 py-3", level === "over" ? "border-danger bg-danger-soft" : level === "near" ? "border-warn bg-warn-soft" : "border-line bg-surface")}>
          <span className="text-[15px] font-bold">💵 معاك</span>
          <span className="text-end">
            <span className="num block text-[24px] font-black leading-none">{money(wallet.cash)}</span>
            {wallet.keep ? <span className="text-[12px] text-muted">{wallet.balance < 0 ? <>ليك من الكاشير <span className="num">{money(-wallet.balance)}</span></> : <>ورّد <span className="num">{money(wallet.net)}</span></>} (خدمة التوصيل ليك <span className="num">{money(wallet.keep)}</span>)</span> : null}
          </span>
        </div>
      ) : null}
      {level === "over" ? <div className="rounded-2xl bg-danger px-4 py-3 text-center text-[17px] font-black text-white">ورّد الفلوس للكاشير قبل ما تاخد طلب جديد</div> : null}

      {active.length > 1 ? (
        <div className="grid gap-2 rounded-3xl border border-line bg-surface p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[17px] font-black">🛵 طلباتك ({active.length})</span>
            <span className="text-[12.5px] text-muted">رتّبهم حسب طريقك بالأسهم</span>
          </div>
          <ol className="grid gap-1.5">
            {active.map((r, i) => {
              const on = r.o.id === cur?.o.id;
              return (
                <li key={r.o.id} className={cn("flex items-center gap-2 rounded-2xl border-2 px-2 py-2", on ? "border-primary bg-primary-soft" : r.late ? "border-danger" : "border-line")}>
                  <span className="num grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-[15px] font-black">{i + 1}</span>
                  <button type="button" onClick={() => setFocus(r.o.id)} className="grid min-w-0 flex-1 text-start">
                    <span className="truncate text-[15px] font-bold">طلب <span className="num">{r.o.number}</span> · {r.o.delivery?.area || r.cust || "زبون"}</span>
                    <span className="truncate text-[12.5px] text-muted">{STEPS[stepOf(r) + 1]?.icon} {r.stage === "road" ? (r.o.dispatch?.arrivedAt ? "عند الزبون" : "في الطريق") : r.stage === "pass" ? "جاهز تستلمه" : "في المطبخ"}{r.due > 0 ? <> · حصّل <span className="num">{money(r.due)}</span></> : " · مدفوع"}</span>
                  </button>
                  <span className="flex shrink-0 flex-col">
                    <button type="button" aria-label="لفوق" disabled={i === 0} onClick={() => moveRoute(r.o.id, -1)} className="grid h-7 w-10 place-items-center rounded-t-xl border border-line text-[16px] disabled:opacity-30">▲</button>
                    <button type="button" aria-label="لتحت" disabled={i === active.length - 1} onClick={() => moveRoute(r.o.id, 1)} className="grid h-7 w-10 place-items-center rounded-b-xl border border-t-0 border-line text-[16px] disabled:opacity-30">▼</button>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}

      {cur && btn ? (
        <div className={cn("grid gap-3 rounded-3xl border-2 bg-surface p-4 shadow-sm", cur.late ? "border-danger" : pr ? "border-warn" : "border-line")}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[26px] font-black">طلب <span className="num">{cur.o.number}</span></span>
            <span className="flex items-center gap-1.5">
              {left != null ? <span className={cn("num rounded-full px-3 py-1 text-[15px] font-bold", cur.late ? "bg-danger text-white" : "bg-surface-2")}>⏱ {left} د</span> : null}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-2xl bg-surface-2 px-2 py-2" aria-label="خطوات الطلب">
            {STEPS.map((s, i) => (
              <span key={s.label} className={cn("grid flex-1 justify-items-center gap-0.5 text-[11px] font-semibold", i < step + 1 ? "text-ok" : i === step + 1 ? "text-ink" : "text-muted opacity-50")}>
                <span className={cn("text-[22px] leading-none", i === step + 1 && "animate-bounce")}>{i <= step ? "✅" : s.icon}</span>
                {s.label}
              </span>
            ))}
          </div>
          <div className="grid justify-items-center rounded-2xl bg-brass-soft px-3 py-3 text-center">
            {cur.due > 0 ? (
              <>
                <span className="text-[16px] font-bold">حصّل من الزبون</span>
                <span className="num text-[44px] font-black leading-tight text-brass-text">{money(cur.due)}</span>
              </>
            ) : <span className="py-2 text-[26px] font-black text-ok">✅ مدفوع، ما تحصّلش حاجة</span>}
          </div>
          <div className="grid gap-1 text-[16px]">
            <span className="font-bold">👤 {cur.cust || "زبون"}</span>
            <span>📍 {[cur.o.delivery?.area, cur.o.delivery?.address].filter(Boolean).join(" · ") || "—"}{km != null ? <span className="num text-muted"> · {(km / 1000).toFixed(1)} كم</span> : null}</span>
            {cur.o.delivery?.notes ? <span className="text-[14px] text-muted">📝 {cur.o.delivery.notes}</span> : null}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <a aria-label="اتصل" className={cn("grid justify-items-center gap-1 rounded-2xl border border-line py-3 text-[14px] font-bold", !cur.phone && "pointer-events-none opacity-40")} href={cur.phone ? `tel:${cur.phone}` : undefined}><span className="text-[28px]">📞</span>اتصل</a>
            <a aria-label="واتساب" className={cn("grid justify-items-center gap-1 rounded-2xl border border-line py-3 text-[14px] font-bold", !cur.phone && "pointer-events-none opacity-40")} href={cur.phone ? waUrl(cur.phone) : undefined} target="_blank" rel="noreferrer"><span className="text-[28px]">💬</span>واتساب</a>
            <a aria-label="الطريق" className="grid justify-items-center gap-1 rounded-2xl border border-line py-3 text-[14px] font-bold" href={navUrl(cur.o)} target="_blank" rel="noreferrer"><span className="text-[28px]">🗺️</span>الطريق</a>
          </div>
          <TrackButton o={cur.o} phone={cur.phone} className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-line text-[16px] font-bold">📲 ابعت للزبون لينك المتابعة</TrackButton>
          {pr ? (
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-warn-soft px-3 py-2 text-[15px] font-bold">
              <span>{pr.icon} {pr.label}: المشرف اتبلّغ</span>
              <button type="button" className="rounded-xl bg-ok px-3 py-1.5 text-[14px] text-white" onClick={() => void flag(null)}>اتحلّت</button>
            </div>
          ) : null}
          <button type="button" disabled={btn.off || busy} onClick={() => void go()} className={cn("flex min-h-[76px] items-center justify-center gap-3 rounded-3xl text-[24px] font-black shadow-md transition active:scale-[0.98] disabled:shadow-none", btn.cls, busy && "opacity-70")}>
            <span className="text-[32px]">{btn.icon}</span>{busy ? "…" : btn.text}
          </button>
          {step >= 2 ? <button type="button" onClick={() => setProblem(true)} className="h-12 rounded-2xl border-2 border-warn text-[17px] font-bold text-warn">⚠ مشكلة</button> : null}
        </div>
      ) : (
        <EmptyState icon={<Bike />} title="مفيش طلبات معاك دلوقتي" body="أول ما يتحطلك طلب هتسمع «عندك طلب جديد»." />
      )}

      <Dialog open={proof} onClose={() => setProof(false)} title="إثبات التسليم">
        <div className="grid gap-3">
          {rule !== "photo" ? (
            <label className="grid gap-1.5 text-[16px] font-bold">
              اكتب الكود اللي مع الزبون
              <input inputMode="numeric" maxLength={4} dir="ltr" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={cn("num h-16 rounded-2xl border-2 text-center text-[34px] font-black tracking-[0.4em]", code.length === 4 ? (codeOk ? "border-ok" : "border-danger") : "border-line")} />
              {code.length === 4 && !codeOk ? <span className="text-[14px] text-danger">الكود غلط، اسأل الزبون تاني</span> : null}
              {!cur?.o.dispatch?.otp ? <span className="text-[13px] font-normal text-muted">الطلب ده ما اتبعتلوش كود، صوّر الطلب بدل الكود</span> : null}
            </label>
          ) : null}
          {rule !== "code" || !cur?.o.dispatch?.otp ? (
            <label className={cn("grid cursor-pointer justify-items-center gap-1 rounded-2xl border-2 border-dashed py-4 text-[17px] font-bold", shot ? "border-ok text-ok" : "border-line")}>
              <span className="text-[34px]">{shot ? "✅" : "📷"}</span>{shot ? "الصورة اتحفظت" : "صوّر الطلب عند الباب"}
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void snap(e.target.files?.[0])} />
            </label>
          ) : null}
          <button type="button" disabled={!proofVal || busy} onClick={() => void go()} className="h-16 rounded-2xl bg-ok text-[22px] font-black text-white disabled:opacity-40">{busy ? "…" : "✅ تأكيد التسليم"}</button>
        </div>
      </Dialog>

      <Dialog open={problem} onClose={() => setProblem(false)} title="إيه المشكلة؟">
        <div className="grid gap-2">
          {(Object.keys(PROBLEMS) as ProblemKind[]).map((k) => (
            <button key={k} type="button" onClick={() => void flag(k)} className="flex items-center gap-3 rounded-2xl border-2 border-line px-4 py-4 text-[20px] font-bold hover:border-warn">
              <span className="text-[34px]">{PROBLEMS[k].icon}</span>{PROBLEMS[k].label}
            </button>
          ))}
        </div>
      </Dialog>
    </div>
    </Full>
  );
}

/** شاشة المندوب بتظهر شاشة كاملة بس (Saqr 2026-12-15 16:00): فوق القوايم، وأول لمسة بتطلب ملء الشاشة من المتصفح */
function Full({ children }: { children: ReactNode }) {
  const nav = useNavigate();
  useEffect(() => {
    const go = () => { if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => undefined); };
    document.addEventListener("pointerdown", go);
    return () => {
      document.removeEventListener("pointerdown", go);
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
    };
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-bg [padding-top:env(safe-area-inset-top)]">
      <button type="button" aria-label="الرئيسية" onClick={() => nav("/")} className="fixed bottom-3 start-3 z-[61] grid size-11 place-items-center rounded-full border border-line bg-surface shadow-sf-sm [margin-bottom:env(safe-area-inset-bottom)]"><Home className="size-5" /></button>
      {children}
    </div>,
    document.body,
  );
}
