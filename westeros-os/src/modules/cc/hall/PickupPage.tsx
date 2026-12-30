/**
 * شاشة الزبون /p/:orderId (QR على فاتورة الخدمة الذاتية, Saqr 2026-11-29). Full screen on the customer's phone:
 * asks for notifications first, shows the order's stages, rings and notifies when ready, then after pickup an optional
 * 3-question survey (its reward is a one-use code for the next order) and a Google review button (no reward on that).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Bell, BellRing, Check, ChefHat, Copy, Download, Gamepad2, Gift, PartyPopper, Play, Star, Trophy, X } from "lucide-react";
import { useRepo } from "@/data/hooks";
import { QrSvg } from "@/modules/guest/qr/QrSvg";
import { cn } from "@/lib/cn";
import { askNotify, buzz, keepAwake, notify, notifyState, ring, unlockAudio } from "./alert";
import { fetchGameBoard, fetchPickup, qrOf, sendGameScore, subscribePickup, submitPickupSurvey, type GameBoard, type PickupInfo, type PickupReward } from "./pickup";
import { gameOf, GameView } from "./games";
import { isStandalone } from "@/lib/pwa";
import { listenPickupCall } from "./PushRelay";
import type { PickupStage } from "./setup";

const STEPS: { stage: PickupStage; label: string }[] = [
  { stage: "received", label: "استلمنا طلبك" },
  { stage: "preparing", label: "بيتحضر" },
  { stage: "ready", label: "جاهز، اتفضل استلمه" },
  { stage: "picked", label: "استلمته" },
];
const RANK: Record<PickupStage, number> = { received: 0, preparing: 1, ready: 2, picked: 3 };
const SHORT: Record<PickupStage, string> = { received: "استلمنا", preparing: "بيتحضر", ready: "جاهز", picked: "استلمته" };

/** عداد الوقت الدايري (تصميم 1): الدقايق الفاضلة، والدايرة بتتملى من وقت فتح الطلب لحد الوقت المتوقع */
function TimeRing({ info, rank, mins }: { info: PickupInfo; rank: number; mins: number | null }) {
  const R = 40;
  const C = 2 * Math.PI * R;
  const start = Date.parse(info.openedAt);
  const due = info.dueAt ? Date.parse(info.dueAt) : NaN;
  const frac = rank >= 2 ? 1 : Number.isFinite(due) && due > start ? Math.min(1, Math.max(0.04, (Date.now() - start) / (due - start))) : 0.15;
  return (
    <span className="grid shrink-0 justify-items-center gap-1">
    <span className="relative grid size-[104px] place-items-center">
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={R} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="8" />
        <circle cx="50" cy="50" r={R} fill="none" stroke="#f5c518" strokeWidth="8" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} style={{ transition: "stroke-dashoffset 1s ease" }} />
      </svg>
      <span className="grid text-center leading-tight">
        {rank >= 2 ? <BellRing className="size-8 text-[#f5c518]" /> : <><span className="num text-[24px] font-black text-white">{mins ? `~${mins}` : "…"}</span><span className="text-[11px] text-white/55">{mins ? "دقيقة" : "بنحسب"}</span></>}
      </span>
    </span>
    {rank < 2 ? <span className="text-[11.5px] font-semibold text-white/55">وقت تقديري للطلب</span> : null}
    </span>
  );
}

export default function PickupPage() {
  const { orderId = "" } = useParams();
  const repo = useRepo();
  const [info, setInfo] = useState<PickupInfo | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "missing">("loading");
  const [perm, setPerm] = useState(notifyState());
  const [dismissed, setDismissed] = useState(false);
  // «مش دلوقتي» بيرجع يسأل كل 3 دقايق لحد ما الزبون يفعّل التنبيه (Saqr 2026-12-15 16:00)
  useEffect(() => {
    if (!dismissed) return;
    const t = window.setTimeout(() => setDismissed(false), 3 * 60_000);
    return () => window.clearTimeout(t);
  }, [dismissed]);
  // armed = the customer tapped «فعّل التنبيه» on this visit: the sound is open and the screen stays on
  const [armed, setArmed] = useState(false);
  const [calling, setCalling] = useState(false);
  // the phone is subscribed to the restaurant's push: it is called even with the screen locked
  const [pushed, setPushed] = useState(false);
  const last = useRef<PickupStage | null>(null);

  const load = useCallback(async () => {
    try {
      const v = await fetchPickup(repo, orderId);
      setInfo(v);
      setState(v ? "ok" : "missing");
    } catch {
      setState((s) => (s === "loading" ? "missing" : s));
    }
  }, [repo, orderId]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 5000);
    const vis = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", vis);
    return () => (clearInterval(t), document.removeEventListener("visibilitychange", vis));
  }, [load]);

  // the call: sound + vibration + a notification (works with the screen locked once allowed)
  useEffect(() => {
    if (!info) return;
    const prev = last.current;
    last.current = info.stage;
    void prev;
  }, [info]);
  // the phone rings only when the pickup staff press «نادي الزبون» (Saqr 2026-12-14 19:21), not when the kitchen finishes
  const infoRef = useRef(info);
  infoRef.current = info;
  useEffect(
    () =>
      listenPickupCall(repo, orderId, () => {
        const v = infoRef.current;
        setCalling(true);
        if (v) void notify(`طلبك رقم ${v.number} جاهز`, v.pager ? `اتفضل استلمه (بيجر ${v.pager})` : "اتفضل استلمه من الاستلام", `pickup-${v.orderId}`);
        void load();
      }),
    [repo, orderId], // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    if (notifyState() === "granted") void subscribePickup(repo, orderId).then((ok) => ok && (setPushed(true), setArmed(true)));
  }, [repo, orderId]);

  // keeps ringing and vibrating until the customer taps «تمام» (at most 3 minutes)
  useEffect(() => {
    if (!calling) return;
    const go = () => (ring("bell", 2), buzz());
    go();
    const t = setInterval(go, 4000);
    const stop = setTimeout(() => setCalling(false), 180_000);
    return () => (clearInterval(t), clearTimeout(stop));
  }, [calling]);
  useEffect(() => {
    if (info && info.stage === "picked") setCalling(false);
  }, [info?.stage]); // eslint-disable-line react-hooks/exhaustive-deps

  // the screen stays on while waiting, so the page stays awake to call (phones stop a page's work when they lock)
  const waiting = !!info && RANK[info.stage] < 2;
  useEffect(() => (armed && waiting ? keepAwake() : undefined), [armed, waiting]);

  useEffect(() => {
    document.title = info ? `طلب ${info.number}` : "طلبك";
  }, [info]);

  if (state === "loading") return <Shell><div className="grid flex-1 place-items-center text-white/60">جاري التحميل…</div></Shell>;
  if (state === "missing" || !info) return <Shell><div className="grid flex-1 place-items-center px-6 text-center text-white/70">الطلب ده مش موجود أو اتلغى.</div></Shell>;

  const qr = qrOf(info);
  const rank = RANK[info.stage];
  const showAsk = !armed && !dismissed && rank < 2;
  const arm = async () => {
    unlockAudio();
    setArmed(true);
    ring("chime", 1);
    buzz();
    const p = perm === "default" ? await askNotify() : perm;
    setPerm(p);
    if (p === "granted") setPushed(await subscribePickup(repo, orderId));
  };
  const mins = info.dueAt ? Math.max(1, Math.round((Date.parse(info.dueAt) - Date.now()) / 60_000)) : null;

  return (
    <Shell>
      {/* تصميم 1 «التذكرة الحية» (Saqr 2026-12-15/16): لوجو واسم النشاط، رقم كبير + عداد الوقت + المراحل، وتحت اللعبة */}
      <header className="flex items-center justify-between gap-3 px-5 pt-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={`grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl text-[20px] font-black ${qr.logo ? "bg-black text-white" : "bg-[#f5c518] text-black"}`}>
            {qr.logo ? <img src={qr.logo} alt="" className="size-full object-contain p-1" /> : (info.restaurant || "؟").trim().charAt(0)}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[19px] font-black text-white">{info.restaurant}</span>
            {qr.title ? <span className="block truncate text-[12px] text-white/55">{qr.title}</span> : null}
          </span>
        </div>
        <span className="flex shrink-0 items-center gap-1.5 text-[12.5px] font-semibold text-[#3ddc84]"><span className="size-2 animate-pulse rounded-full bg-[#3ddc84]" /> مباشر</span>
      </header>

      {armed && rank < 2 ? <p className="mx-4 mt-3 flex items-center justify-center gap-1.5 text-[12.5px] text-[#f5c518]"><BellRing className="size-4" /> {pushed ? "التنبيه شغال، هنبلغك حتى لو قفلت الموبايل" : "التنبيه شغال، سيب الصفحة مفتوحة"}</p> : null}
      {calling ? (
        <button type="button" onClick={() => setCalling(false)} className="fixed inset-0 z-50 grid place-items-center bg-[#f5c518] p-6 text-center text-black">
          <span className="grid gap-3">
            <BellRing className="mx-auto size-20 animate-bounce" />
            <span className="text-[26px] font-black">طلبك جاهز!</span>
            <span className="num text-[96px] font-black leading-none">{info.number}</span>
            {info.pager ? <span className="text-[18px] font-bold">بيجر {info.pager}</span> : null}
            <span className="mt-4 rounded-2xl bg-black px-8 py-4 text-[18px] font-bold text-[#f5c518]">تمام، جاي أستلمه</span>
          </span>
        </button>
      ) : null}
      {showAsk ? (
        <div className="mx-4 mt-4 rounded-2xl border border-[#f5c518]/50 bg-[#f5c518]/10 p-4 text-center">
          <Bell className="mx-auto size-7 text-[#f5c518]" />
          <p className="mt-2 text-[15px] font-bold text-white">فعّل التنبيه علشان نناديك بصوت واهتزاز أول ما طلبك يجهز</p>
          <p className="mt-1 text-[12.5px] text-white/60">سيب الصفحة دي مفتوحة، والشاشة هتفضل منورة لحد ما طلبك يجهز</p>
          <div className="mt-3 flex justify-center gap-2">
            <button type="button" onClick={() => void arm()} className="h-11 rounded-xl bg-[#f5c518] px-5 text-[15px] font-bold text-black">فعّل التنبيه</button>
            <button type="button" onClick={() => setDismissed(true)} className="h-11 rounded-xl px-4 text-[14px] text-white/60">مش دلوقتي</button>
          </div>
        </div>
      ) : null}


      <section className={cn("mx-4 mt-4 rounded-[28px] border p-5", rank === 2 ? "border-[#f5c518] bg-[#f5c518]/10" : "border-white/10 bg-white/[0.04]")}>
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <span className="text-[13px] text-white/60">رقم طلبك</span>
            <span className={cn("num block font-black leading-none", rank === 2 ? "animate-pulse text-[84px] text-[#f5c518]" : "text-[76px] text-[#f5c518]")}>{info.number}</span>
            {info.pager ? <span className="mt-2 inline-block rounded-full bg-white/10 px-3 py-1 text-[13px] text-white/80">بيجر {info.pager}</span> : null}
          </div>
          <TimeRing info={info} rank={rank} mins={mins} />
        </div>
        <div className="mt-4 grid grid-cols-4 gap-1.5">
          {STEPS.map((s) => {
            const done = RANK[s.stage] < rank || (s.stage === "picked" && rank === 3);
            const now = RANK[s.stage] === rank && s.stage !== "picked";
            return (
              <span key={s.stage} className={cn("flex h-9 items-center justify-center gap-1 rounded-xl px-1 text-[12.5px] font-bold", done ? "bg-[#f5c518] text-black" : now ? "border-2 border-[#f5c518] text-[#f5c518]" : "bg-white/[0.06] text-white/35")}>
                {done ? <Check className="size-3.5 shrink-0" /> : null}<span className="truncate">{SHORT[s.stage]}</span>
              </span>
            );
          })}
        </div>
        <p className={cn("mt-3 flex items-center justify-center gap-1.5 text-center text-[14px]", rank === 2 ? "font-black text-[#f5c518]" : "text-white/75")}>
          {rank === 2 ? <><BellRing className="size-5" /> طلبك جاهز، اتفضل استلمه</> : rank < 2 ? <><ChefHat className="size-4 shrink-0 text-[#f5c518]" /> {qr.welcome}</> : <><Check className="size-4 text-[#f5c518]" /> استلمت طلبك، بالهنا والشفا</>}
        </p>
      </section>

      {qr.on && qr.game?.on ? <Game info={info} onDone={load} /> : null}
      {rank >= 2 ? <After info={info} onDone={load} /> : null}
      <div className="h-10" />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div dir="rtl" onPointerDown={unlockAudio} className="flex min-h-dvh flex-col bg-[#0b0b0c] font-sans">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">{children}</div>
    </div>
  );
}

/** after the order is ready: the survey (optional), then the reward code, then the Google review button */
function After({ info, onDone }: { info: PickupInfo; onDone: () => void }) {
  const repo = useRepo();
  const qr = qrOf(info);
  const questions = qr.survey.questions.slice(0, 3);
  const [answers, setAnswers] = useState<number[]>(questions.map(() => 0));
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [reward, setReward] = useState<PickupReward | null>(info.reward);
  const [sent, setSent] = useState(info.surveyDone);
  useEffect(() => setReward((r) => r ?? info.reward), [info.reward]);

  const survey = qr.on && qr.survey.on && questions.length > 0;
  const send = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await submitPickupSurvey(repo, info.orderId, answers.map((a) => a || 5), comment);
      setReward(r);
      setSent(true);
      onDone();
    } catch (e) {
      setErr(String((e as Error).message).includes("not_ready") ? "الاستطلاع بيفتح بعد ما طلبك يجهز" : "حصلت مشكلة، جرب تاني");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-4 mt-6 grid gap-4">
      {survey && !sent ? (
        <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
          <h2 className="text-[16px] font-bold text-white">رأيك يهمنا</h2>
          <p className="text-[12.5px] text-white/55">{qr.reward.on ? `جاوب على ${questions.length} أسئلة سريعة وخد ${rewardText(qr.reward)} على طلبك الجاي` : "اختياري، ثواني بس"}</p>
          <div className="mt-3 grid gap-3">
            {questions.map((q, i) => (
              <div key={i} className="grid gap-1">
                <span className="text-[14px] text-white/90">{q}</span>
                <div className="flex gap-1.5" role="radiogroup" aria-label={q}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={answers[i] === n} aria-label={`${n} من 5`} onClick={() => setAnswers((a) => a.map((x, j) => (j === i ? n : x)))} className="p-0.5">
                      <Star className={cn("size-8", n <= answers[i] ? "fill-[#f5c518] text-[#f5c518]" : "text-white/25")} />
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} maxLength={500} placeholder="ملاحظة (اختياري)" className="rounded-xl border border-white/10 bg-black/30 p-3 text-[14px] text-white outline-none placeholder:text-white/35 focus:border-[#f5c518]" />
            {err ? <p className="text-[13px] text-red-400">{err}</p> : null}
            <button type="button" disabled={busy || answers.some((a) => !a)} onClick={() => void send()} className="h-12 rounded-xl bg-[#f5c518] text-[16px] font-bold text-black disabled:opacity-40">ابعت</button>
          </div>
        </section>
      ) : null}

      {sent && survey ? <p className="flex items-center justify-center gap-2 text-[14px] text-white/80"><PartyPopper className="size-5 text-[#f5c518]" /> شكرًا على رأيك</p> : null}

      {reward ? <RewardCard reward={reward} /> : null}

      {qr.on && qr.googleUrl && (sent || !survey) ? (
        <a href={qr.googleUrl} target="_blank" rel="noopener noreferrer" className="flex h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white text-[15px] font-bold text-black">
          <Star className="size-5 fill-[#f4b400] text-[#f4b400]" /> قيّمنا على جوجل
        </a>
      ) : null}
    </div>
  );
}

const rewardText = (r: { kind: "pct" | "amount"; value: number }) => (r.kind === "pct" ? `خصم ${r.value}%` : `خصم ${r.value} جنيه`);

function RewardCard({ reward }: { reward: PickupReward }) {
  const [copied, setCopied] = useState(false);
  const exp = new Date(reward.expiresAt);
  return (
    <section className="rounded-3xl border-2 border-dashed border-[#f5c518] bg-[#f5c518]/10 p-5 text-center">
      <Gift className="mx-auto size-8 text-[#f5c518]" />
      <p className="mt-1 text-[18px] font-black text-white">{rewardText(reward)}</p>
      {reward.note ? <p className="text-[13px] text-white/70">{reward.note}</p> : null}
      <button type="button" onClick={() => void navigator.clipboard?.writeText(reward.code).then(() => setCopied(true), () => undefined)} className="num mx-auto mt-3 flex items-center gap-2 rounded-xl bg-black/40 px-5 py-2 text-[30px] font-black tracking-[0.3em] text-[#f5c518]" dir="ltr">
        {reward.code} <Copy className="size-5 opacity-60" />
      </button>
      {reward.usedAt ? null : <div className="mx-auto mt-3 w-fit rounded-2xl bg-white p-2"><QrSvg value={reward.code} fg="#000" className="size-28" /></div>}
      <p className="mt-2 text-[12.5px] text-white/60">{copied ? "اتنسخ" : "ورّي الكود أو الـQR للكاشير في طلبك الجاي"} · مرة واحدة · لحد {exp.toLocaleDateString("ar-EG", { day: "numeric", month: "long" })}</p>
      {reward.usedAt ? <p className="mt-1 text-[12.5px] font-bold text-red-300">الكود ده اتستخدم</p> : null}
    </section>
  );
}

const MEDAL = ["🥇", "🥈", "🥉"];

/**
 * لعبة وقت الانتظار (Saqr 2026-12-15 17:45): الشكل العام من تصميم 1، والنقاط المطلوبة للكوبون من تصميم 2. الزبون المسجل
 * بيترحب بيه باسمه وآخر سكور ليه ومن غير ما نطلب منه ينزل التطبيق. أحسن 3 في الشهر تحت.
 */
function Game({ info, onDone }: { info: PickupInfo; onDone: () => void }) {
  const repo = useRepo();
  const qr = qrOf(info);
  const game = qr.game!;
  const [board, setBoard] = useState<GameBoard | null>(null);
  const [playing, setPlaying] = useState(false);
  const [result, setResult] = useState<number | null>(null);
  const [won, setWon] = useState<PickupReward | null>(null);
  useEffect(() => {
    void fetchGameBoard(repo, info.orderId).then(setBoard);
  }, [repo, info.orderId]);

  const known = board?.name ?? null;
  const best = Math.max(board?.mine ?? 0, result ?? 0);
  const prize = game.coupon ?? qr.reward;
  const hasReward = !!(info.reward || won);
  const need = Math.max(0, game.target - best);
  const end = async (score: number) => {
    setPlaying(false);
    setResult(score);
    const r = await sendGameScore(repo, info.orderId, score, "");
    setBoard(r.board);
    if (r.reward) (setWon(r.reward), onDone());
  };
  const showInstall = !!qr.appUrl && !known && !isStandalone();
  const g = gameOf(game.kind);
  const start = () => {
    unlockAudio();
    setPlaying(true);
  };

  return (
    <div className="mx-4 mt-6 grid gap-4">
      {known ? (
        <section className="rounded-3xl border border-[#f5c518]/40 bg-[#f5c518]/10 p-4 text-center">
          <p className="text-[18px] font-black text-white">أهلًا {known} 👋</p>
          <p className="mt-1 text-[13.5px] text-white/70">{board?.lastScore != null ? <>آخر سكور ليك <span className="num font-bold text-[#f5c518]">{board.lastScore}</span>، تقدر تكسره المرة دي؟</> : "العب وانت مستني طلبك"}</p>
        </section>
      ) : null}

      <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex min-w-0 items-center gap-2 text-[16px] font-bold text-white"><Gamepad2 className="size-5 shrink-0 text-[#f5c518]" /> <span className="truncate">لعبة «{g.name}»</span></h2>
          {board?.top[0] ? <span className="shrink-0 text-[12px] text-white/50">أعلى سكور الشهر <span className="num font-bold text-white/80">{board.top[0].score}</span></span> : null}
        </div>
        {game.couponOn && !hasReward ? (
          <div className="mt-3 grid gap-1.5">
            <div className="flex justify-between text-[13px]">
              <span className="text-white/80">{need > 0 ? <>كمان <span className="num font-bold text-[#f5c518]">{need}</span> نقطة وتاخد {rewardText(prize)}</> : "وصلت للكوبون!"}</span>
              <span className="num text-white/50">{best}/{game.target}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-[#f5c518] transition-all" style={{ width: `${Math.min(100, (best / Math.max(1, game.target)) * 100)}%` }} /></div>
          </div>
        ) : null}

        {/* اللعبة بتظهر واقفة، وأول ما الزبون يضغط عليها بتكبر لملء الشاشة وتشتغل (Saqr 2026-12-17) */}
        <button type="button" onClick={start} className="group relative mt-3 grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-2xl border border-white/10 bg-[radial-gradient(circle_at_50%_35%,#2a2410,#0b0b0c_70%)]" aria-label={`ابدأ لعبة ${g.name}`}>
          <span className="pointer-events-none absolute inset-0 grid place-items-center text-[120px] opacity-25 blur-[2px] transition-transform duration-500 group-active:scale-110" aria-hidden>{g.icon}</span>
          <span className="relative grid justify-items-center gap-2 px-4 text-center">
            <span className="grid size-16 place-items-center rounded-full bg-[#f5c518] text-black shadow-[0_0_40px_#f5c51866]"><Play className="ms-1 size-8 fill-black" /></span>
            <span className="text-[16px] font-black text-white">{result != null ? "العب تاني" : "اضغط والعب"}</span>
            <span className="text-[12.5px] text-white/60">{g.about}</span>
            {result != null ? <span className="text-[14px] text-white">جبت <span className="num text-[20px] font-black text-[#f5c518]">{result}</span> نقطة{result >= best && result > 0 ? " 🔥" : ""}</span> : null}
          </span>
        </button>
        {playing ? (
          <div className="fixed inset-0 z-50 flex flex-col bg-[#0b0b0c] p-3 animate-[pgzoom_.25s_ease-out]">
            <style>{"@keyframes pgzoom{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:none}}"}</style>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="truncate text-[15px] font-bold text-white">لعبة «{g.name}»</span>
              <button type="button" onClick={() => setPlaying(false)} className="grid size-10 place-items-center rounded-full bg-white/10 text-white" aria-label="اقفل اللعبة"><X className="size-5" /></button>
            </div>
            <div className="mx-auto grid w-full max-w-md flex-1 content-center">
              <GameView kind={g.id} logo={qr.logo} onEnd={(sc) => void end(sc)} />
            </div>
          </div>
        ) : null}
        {won && RANK[info.stage] < 2 ? <div className="mt-3"><RewardCard reward={won} /></div> : null}
        {won && RANK[info.stage] >= 2 ? <p className="mt-3 text-center text-[14px] font-bold text-[#f5c518]">🎉 كسبت الكوبون، تحت</p> : null}
      </section>

      {board && board.top.length ? (
        <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
          <h2 className="flex items-center gap-2 text-[15px] font-bold text-white"><Trophy className="size-5 text-[#f5c518]" /> أحسن 3 الشهر ده</h2>
          <ol className="mt-2 grid gap-1.5">
            {board.top.map((t, i) => (
              <li key={i} className="flex items-center justify-between rounded-xl bg-black/25 px-3 py-2 text-[14px]">
                <span className="text-white"><span className="me-2">{MEDAL[i]}</span>{t.name}</span>
                <span className="num font-bold text-[#f5c518]">{t.score}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {showInstall ? (
        <a href={qr.appUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-[24px] bg-[#f5c518] p-4 text-black">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-black/10"><Download className="size-5" /></span>
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="text-[15px] font-black">نزّل تطبيق {info.restaurant} أو اطلب من موقعنا</span>
            <span className="text-[12.5px] font-semibold text-black/70">{qr.appOffer || "اتسجل مرة واحدة، واسمك هيظهر في ترتيب أحسن 3 وهنعرفك في كل طلب"}</span>
          </span>
          <span className="shrink-0 rounded-full bg-black px-4 py-2 text-[14px] font-bold text-[#f5c518]">نزّله</span>
        </a>
      ) : null}
    </div>
  );
}
