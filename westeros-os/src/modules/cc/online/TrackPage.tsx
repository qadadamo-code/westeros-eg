/**
 * متابعة الطلب أونلاين /r/:slug/o/:id: مستني المطعم يقبل → اتقبل (رقم الطلب) → بيتحضر → جاهز → مع المندوب → وصل.
 * Saqr 2026-12-19: نفس شكل الموقع (لون البراند)، الوقت التقديري، لوكيشن الفرع على الخريطة للاستلام، متابعة المندوب، والتقييم بنقاط.
 */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bell, Bike, Check, ChefHat, Clock, Gift, Hand, MapPin, Navigation, Phone, Receipt, RotateCcw, ShoppingBag, Star, Store, UtensilsCrossed, X } from "lucide-react";
import { loadJSON, saveJSON } from "@/lib/storage";
import { ME_KEY } from "./shopKit";
import { formatMoney, type Units } from "@/lib/money";
import { pickupUrl } from "../hall/setup";
import { useRepo } from "@/data/hooks";
import { cn } from "@/lib/cn";
import { EmptyState, Spinner } from "@/ui";
import { followOnlineReady, onlineStatus, rateOnline, type OnlineStage, type OnlineStatus } from "./setup";
import { useShopTheme } from "./shopTheme";

const nm = (n: unknown) => (typeof n === "string" ? n : (n as { ar?: string } | null)?.ar || (n as { en?: string } | null)?.en || "");

export default function TrackPage() {
  const { restaurantSlug: slug = "", orderId = "" } = useParams();
  return <TrackedOrder key={JSON.stringify([slug, orderId])} slug={slug} orderId={orderId} />;
}

function TrackedOrder({ slug, orderId }: { slug: string; orderId: string }) {
  const repo = useRepo();
  const [notify, setNotify] = useState<"" | "busy" | "on" | "denied" | "failed">("");
  const [s, setS] = useState<OnlineStatus | null | undefined>(undefined);
  const brand = loadJSON<{ color?: string; ratePoints?: number } | null>(`westeros.online.brand.${slug}`, null);
  useShopTheme(brand?.color);
  useEffect(() => {
    let on = true;
    const load = () => onlineStatus(repo, slug, orderId).then((v) => on && setS(v)).catch(() => on && setS((x) => x ?? null));
    void load();
    const t = setInterval(load, 8000);
    return () => { on = false; clearInterval(t); };
  }, [repo, slug, orderId]);

  // طلب من الترابيزة (Saqr 2026-12-18): svc = نظام الصالة، pk = شاشة الاستدعاء شغالة
  const q = new URLSearchParams(location.search);
  const svc = q.get("svc") as "self" | "semi" | "full" | null;
  const pk = q.get("pk") === "1";
  const toPickup = svc === "self" && pk && !!s?.orderId && s.stage !== "new" && s.status === "accepted";
  useEffect(() => { if (toPickup && s?.orderId) location.replace(pickupUrl(s.orderId)); }, [toPickup, s?.orderId]);
  // رقم الطلب بيتحفظ مع موبايل الزبون، فصفحة «نقاطي» بتفتح الكارت لوحدها من غير ما يكتب رقم الطلب (Saqr 2026-12-19)
  useEffect(() => {
    const phone = loadJSON<{ phone?: string }>(ME_KEY, {}).phone;
    if (s?.number && phone) saveJSON(`westeros.online.proof.${slug}`, { phone, number: String(s.number) });
  }, [s?.number, slug]);
  const bill = svc ? loadJSON<{ id: string; total: number; names: string }[]>(`westeros.online.hist.${slug}`, []).find((h) => h.id === orderId) : undefined;

  if (s === undefined || toPickup) return <div className="grid min-h-dvh place-items-center bg-bg"><Spinner /></div>;
  if (!s) return <div className="grid min-h-dvh place-items-center bg-bg p-6" dir="rtl"><EmptyState icon={<ShoppingBag />} title="الطلب مش موجود" body="اتأكد من اللينك" /></div>;

  const canFollow = repo.kind !== "local" && s.id === orderId && ["new", "accepted", "preparing"].includes(s.stage);
  const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const available = typeof Notification !== "undefined" && "serviceWorker" in navigator && "PushManager" in window;
  async function follow() {
    setNotify("busy");
    try {
      // iOS requires the permission request directly in the tap handler.
      const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
      if (permission !== "granted") { setNotify("denied"); return; }
      setNotify(await followOnlineReady(repo, slug, orderId) ? "on" : "failed");
    } catch { setNotify("failed"); }
  }
  const delivery = s.mode === "delivery";
  const steps: { stage: OnlineStage[]; label: string; icon: typeof Check }[] = [
    { stage: ["new"], label: svc === "full" ? "الجرسون جاي يأكد طلبك" : svc ? "الكاشير بيراجع طلبك" : "مستني المطعم يأكد", icon: svc === "full" ? Hand : Clock },
    { stage: ["accepted"], label: svc ? "طلبك اتأكد واتبعت للمطبخ" : "المطعم أكد طلبك", icon: Check },
    { stage: ["preparing"], label: "بيتحضر", icon: ChefHat },
    { stage: ["ready"], label: delivery ? "جاهز ومستني المندوب" : svc === "semi" || svc === "full" ? "جاهز، الجرسون جايبه لترابيزتك" : "جاهز، تعالى استلمه", icon: ShoppingBag },
    ...(delivery ? [{ stage: ["on_way"] as OnlineStage[], label: "مع المندوب في الطريق", icon: Bike }] : []),
    { stage: ["done"], label: delivery || svc === "semi" || svc === "full" ? "وصل، بالهنا والشفا" : "اتسلم، بالهنا والشفا", icon: Store },
  ];
  const stopped = s.stage === "rejected" || s.stage === "cancelled" || s.stage === "void";
  const at = Math.max(0, steps.findIndex((x) => x.stage.includes(s.stage)));

  return (
    <div className="min-h-dvh bg-bg px-4 py-8 text-ink" dir="rtl">
      <div className="mx-auto grid max-w-md gap-5">
        <header className="text-center">
          <p className="text-[13px] font-semibold text-muted">{s.number ? "رقم طلبك" : "كود طلبك"}</p>
          <p className="num text-[44px] font-black leading-none text-brass-text">{s.number ?? s.code}</p>
          {s.branch ? <p className="mt-2 text-[14px] text-muted">{nm(s.branch.name)}</p> : null}
        </header>

        {stopped ? (
          <div className="grid gap-2 rounded-3xl border border-danger/40 bg-danger-soft p-5 text-center">
            <X className="mx-auto size-10 text-danger" />
            <p className="text-[18px] font-black">{s.stage === "rejected" ? "المطعم مقدرش ياخد الطلب" : "الطلب اتلغى"}</p>
            {s.reason ? <p className="text-[14px]">{s.reason}</p> : null}
          </div>
        ) : (
          <ol className="grid gap-0 rounded-3xl border border-line bg-surface p-5">
            {steps.map((st, i) => {
              const done = i < at || s.stage === "done";
              const now = i === at && s.stage !== "done";
              const Icon = st.icon;
              return (
                <li key={st.label} className="flex items-center gap-3 py-2.5">
                  <span className={cn("grid size-10 shrink-0 place-items-center rounded-full border-2", done ? "border-ok bg-ok text-white" : now ? "border-brass bg-brass-soft text-brass-text" : "border-line text-muted")}>
                    {done ? <Check className="size-5" strokeWidth={3} /> : <Icon className={cn("size-5", now && "animate-pulse")} />}
                  </span>
                  <span className={cn("text-[15.5px]", now ? "font-black" : done ? "font-semibold" : "text-muted")}>{st.label}</span>
                </li>
              );
            })}
          </ol>
        )}

        {!stopped && !svc && s.stage !== "done" ? <EtaCard s={s} /> : null}

        {!stopped && !svc && !delivery && s.branch ? (
          <a href={mapUrl(s)} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brass-soft text-brass-text"><MapPin className="size-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{nm(s.branch.name)}</span>
              <span className="block truncate text-[12.5px] text-muted">{nm(s.branch.address) || "افتح مكان الفرع على الخريطة"}</span>
            </span>
            <span className="inline-flex h-10 items-center gap-1.5 rounded-full bg-brass px-3.5 text-[13px] font-bold text-brass-ink"><Navigation className="size-4" />الاتجاهات</span>
          </a>
        ) : null}

        {!stopped && delivery && s.orderId && ["ready", "on_way"].includes(s.stage) ? (
          <Link to={`/r/${slug}/d/${s.orderId}`} className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-brass font-bold text-brass-ink"><Bike className="size-5" />تابع المندوب على الخريطة</Link>
        ) : null}

        {!stopped && s.status === "accepted" && (s.stage === "done" || (!delivery && s.stage === "ready")) ? <RateCard slug={slug} id={s.id} points={brand?.ratePoints ?? 10} /> : null}

        {svc && !stopped && s.stage !== "new" && bill ? (
          <section className="grid gap-2 rounded-3xl border border-line bg-surface p-5">
            <h2 className="flex items-center gap-2 text-[16px] font-black"><Receipt className="size-5 text-brass" />فاتورتك</h2>
            <p className="text-[14.5px] leading-relaxed">{bill.names}</p>
            <p className="flex justify-between border-t border-line pt-2 text-[16px] font-black"><span>الإجمالي</span><span className="num">{formatMoney(bill.total as Units, { lang: "ar" })}</span></p>
            <p className="rounded-2xl bg-brass/15 p-3 text-center text-[15px] font-bold">{svc === "self" ? "استنى رقم طلبك يتنادى واستلمه من الكاشير" : "انتظر طلبك، الجرسون هيجيبهولك على ترابيزتك"}</p>
          </section>
        ) : null}

        {canFollow ? (
          <section className="grid gap-2 rounded-2xl border border-line bg-surface p-4 text-sm">
            <h2 className="flex items-center gap-2 font-bold"><Bell className="size-4" aria-hidden="true" /> تنبيه جاهزية الطلب</h2>
            {appleMobile && !installed ? <p>على الآيفون: أضف التطبيق للشاشة الرئيسية وافتح لينك الطلب من التطبيق لتفعيل التنبيه.</p>
              : !available ? <p>التنبيهات مش متاحة هنا. تابع حالة الطلب من الصفحة دي.</p>
              : notify === "on" ? <p role="status">اتفعّل التنبيه للطلب ده على الجهاز ده.</p>
              : <>
                <button type="button" onClick={() => void follow()} disabled={notify === "busy"} className="rounded-xl border border-line px-4 py-2 font-bold">
                  {notify === "busy" ? "جاري التفعيل…" : "نبّهني لما الطلب يجهز"}
                </button>
                {notify === "denied" && <p role="status">فعّل الإشعارات للتطبيق من إعدادات جهازك، أو تابع الطلب هنا.</p>}
                {notify === "failed" && <p role="status">ما قدرناش نفعّل التنبيه دلوقتي. جرّب تاني أو تابع الطلب هنا.</p>}
              </>}
          </section>
        ) : null}

        {s.branch?.phone ? (
          <a href={`tel:${s.branch.phone}`} className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface font-bold"><Phone className="size-5" />كلّم الفرع {s.branch.phone}</a>
        ) : null}
        <Link to={`/r/${slug}/me`} className="flex items-center gap-3 rounded-2xl border border-dashed border-brass bg-brass-soft p-4 font-semibold">
          <Gift className="size-6 shrink-0 text-brass-text" />
          <span className="flex-1">اشترك في نادي العملاء واكسب نقاط على كل طلب</span>
        </Link>
        <Link to={`/r/${slug}`} className="text-center text-[14px] font-semibold text-muted underline">اطلب تاني</Link>
      </div>
    </div>
  );
}

/** لوكيشن الفرع: بالاسم والعنوان على خرايط جوجل */
const mapUrl = (s: OnlineStatus) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([nm(s.branch?.name), nm(s.branch?.address)].filter(Boolean).join(" "))}`;

/** الوقت التقديري: من تعريف الفرع (وقت المطبخ) ومنطقة التوصيل */
function EtaCard({ s }: { s: OnlineStatus }) {
  const delivery = s.mode === "delivery";
  // Saqr 2026-12-25: من وقت تجهيز الفرع / وقت منطقة التوصيل (اتحفظ وقت الطلب)، وإلا 20 / 45
  const mins = loadJSON<number | null>(`westeros.online.eta.${s.id}`, null) || (delivery ? 45 : 20);
  const at = new Date(new Date(s.createdAt).getTime() + mins * 60000);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const left = Math.round((at.getTime() - now) / 60000);
  const time = at.toLocaleTimeString("ar-EG-u-nu-latn", { hour: "numeric", minute: "2-digit" });
  return (
    <section className="grid gap-1 rounded-3xl border border-line bg-surface p-5 text-center">
      <p className="text-[13px] font-semibold text-muted">{delivery ? "الوصول المتوقع" : s.stage === "ready" ? "طلبك جاهز" : "جاهز للاستلام تقريباً"}</p>
      {s.stage === "ready" && !delivery ? <p className="text-[26px] font-black text-ok">تعالى استلمه</p> : (
        <>
          <p className="num text-[34px] font-black leading-tight">{time}</p>
          <p className="text-[13px] text-muted">{left > 0 ? <>خلال <span className="num">{left}</span> دقيقة تقريباً</> : "خلال دقايق"} · وقت تقديري</p>
        </>
      )}
    </section>
  );
}

/** التقييم بعد الاستلام: نجوم + تعليق، والنقاط للزبون العضو */
function RateCard({ slug, id, points }: { slug: string; id: string; points: number }) {
  const repo = useRepo();
  const key = `westeros.online.rated.${id}`;
  const [done, setDone] = useState<null | number>(() => loadJSON<number | null>(key, null));
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const send = async () => {
    if (!stars) return setErr("اختار عدد النجوم");
    setBusy(true);
    setErr("");
    try {
      const r = await rateOnline(repo, slug, id, stars, comment.trim());
      setDone(r.points);
      saveJSON(key, r.points);
    } catch (e) {
      setErr(String((e as Error)?.message) === "not_ready" ? "التقييم هيشتغل خلال ساعات، جرّب بعدين" : "حصلت مشكلة، جرّب تاني");
    } finally {
      setBusy(false);
    }
  };
  if (done != null) return (
    <section className="grid gap-1 rounded-3xl border border-ok/40 bg-ok-soft p-5 text-center">
      <p className="text-[18px] font-black">شكراً على تقييمك</p>
      {done > 0 ? <p className="text-[14px]">اتضافلك <b className="num">{done}</b> نقطة 🎉</p> : null}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Link to={`/r/${slug}?again=${id}`} className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-brass font-bold text-brass-ink"><RotateCcw className="size-4" />اطلب تاني</Link>
        <Link to={`/r/${slug}`} className="flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-line bg-surface font-bold"><UtensilsCrossed className="size-4" />ارجع للمنيو</Link>
      </div>
    </section>
  );
  return (
    <section className="grid gap-3 rounded-3xl border border-line bg-surface p-5">
      <p className="text-center text-[16px] font-black">قيّم طلبك{points > 0 ? <> واكسب <span className="num text-brass-text">{points}</span> نقطة</> : null}</p>
      <div className="flex justify-center gap-1.5" role="radiogroup" aria-label="التقييم" dir="ltr">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n}`} onClick={() => setStars(n)} className="grid size-11 place-items-center">
            <Star className={cn("size-9", n <= stars ? "fill-[#f5b400] text-[#f5b400]" : "text-line-strong")} />
          </button>
        ))}
      </div>
      {stars ? <textarea value={comment} onChange={(e) => setComment(e.target.value.slice(0, 300))} placeholder="عايز تقولنا حاجة؟ (اختياري)" className="min-h-20 rounded-2xl border border-line bg-surface-2 p-3 text-[14px]" /> : null}
      {err ? <p className="text-center text-[13px] font-semibold text-danger">{err}</p> : null}
      <button type="button" onClick={() => void send()} disabled={busy} className="h-12 rounded-2xl bg-brass font-bold text-brass-ink disabled:opacity-60">{busy ? "بنبعت…" : "ابعت التقييم"}</button>
      {points > 0 ? <p className="text-center text-[12px] text-muted">النقاط للأعضاء في نادي العملاء (برقم موبايلك)</p> : null}
      <div className="grid grid-cols-2 gap-2">
        <Link to={`/r/${slug}?again=${id}`} className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-brass font-bold text-brass-ink"><RotateCcw className="size-4" />اطلب تاني</Link>
        <Link to={`/r/${slug}`} className="flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-line bg-surface font-bold"><UtensilsCrossed className="size-4" />ارجع للمنيو</Link>
      </div>
    </section>
  );
}
