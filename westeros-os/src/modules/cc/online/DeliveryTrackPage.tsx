/** متابعة طلب التوصيل للزبون /r/:slug/d/:orderId (Saqr 2026-12-11، التوصيل مرحلة 2): المرحلة، الوقت المتوقع، المندوب ومكانه، كود التسليم، والتقييم. */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bike, Check, ChefHat, Home, MapPin, Phone, ShoppingBag, Star, Store, X } from "lucide-react";
import { useRepo } from "@/data/hooks";
import { cn } from "@/lib/cn";
import { formatMoney, type Units } from "@/lib/money";
import { EmptyState, Spinner } from "@/ui";
import { deliveryTrack, rateDelivery, type TrackInfo, type TrackStage } from "../dispatch/track";

const nm = (n: unknown) => (typeof n === "string" ? n : (n as { ar?: string } | null)?.ar || (n as { en?: string } | null)?.en || "");
const STEPS: { stages: TrackStage[]; label: string; icon: typeof Check }[] = [
  { stages: ["received"], label: "اتسجل طلبك", icon: Check },
  { stages: ["kitchen"], label: "بيتحضر في المطبخ", icon: ChefHat },
  { stages: ["ready"], label: "جاهز ومستني المندوب", icon: ShoppingBag },
  { stages: ["on_way"], label: "المندوب في الطريق ليك", icon: Bike },
  { stages: ["arrived"], label: "المندوب وصل عندك", icon: Home },
  { stages: ["delivered"], label: "اتسلم، بالهنا والشفا", icon: Store },
];

export default function DeliveryTrackPage() {
  const { restaurantSlug: slug = "", orderId = "" } = useParams();
  const repo = useRepo();
  const [s, setS] = useState<TrackInfo | null | undefined>(undefined);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let on = true;
    const load = () => deliveryTrack(repo, slug, orderId).then((v) => on && setS(v)).catch(() => on && setS((x) => x ?? null));
    void load();
    const t = setInterval(() => { void load(); setNow(Date.now()); }, 10000);
    return () => { on = false; clearInterval(t); };
  }, [repo, slug, orderId]);

  if (s === undefined) return <div className="grid min-h-dvh place-items-center bg-bg"><Spinner /></div>;
  if (!s) return <div className="grid min-h-dvh place-items-center bg-bg p-6" dir="rtl"><EmptyState icon={<ShoppingBag />} title="الطلب مش موجود" body="اتأكد من اللينك" /></div>;

  const at = Math.max(0, STEPS.findIndex((x) => x.stages.includes(s.stage)));
  const done = s.stage === "delivered";
  const moving = s.stage === "on_way" || s.stage === "arrived";
  const left = s.etaAt && moving ? Math.max(1, Math.round((new Date(s.etaAt).getTime() - now) / 60000)) : null;
  const where = s.position ? `https://www.google.com/maps/search/?api=1&query=${s.position.lat},${s.position.lng}` : null;

  return (
    <div className="min-h-dvh bg-bg px-4 py-8 text-ink" dir="rtl">
      <div className="mx-auto grid max-w-md gap-4">
        <header className="text-center">
          <p className="text-[13px] font-semibold text-muted">رقم طلبك</p>
          <p className="num text-[44px] font-black leading-none text-brass">{s.number}</p>
          {s.branch ? <p className="mt-2 text-[14px] text-muted">{nm(s.branch.name)}</p> : null}
        </header>

        {s.stage === "void" ? (
          <div className="grid gap-2 rounded-3xl border border-danger/40 bg-danger-soft p-5 text-center">
            <X className="mx-auto size-10 text-danger" />
            <p className="text-[18px] font-black">الطلب اتلغى</p>
          </div>
        ) : (
          <>
            {left != null && s.stage === "on_way" ? (
              <div className="rounded-3xl bg-brass/15 p-4 text-center">
                <p className="text-[14px] font-semibold">يوصلك في حوالي</p>
                <p className="num text-[40px] font-black leading-tight">{left} <span className="text-[18px]">دقيقة</span></p>
              </div>
            ) : null}
            {s.otp ? (
              <div className="rounded-3xl border-2 border-dashed border-brass p-4 text-center">
                <p className="text-[14px] font-semibold">قول الكود ده للمندوب وانت بتستلم</p>
                <p className="num text-[42px] font-black tracking-[0.3em]" dir="ltr">{s.otp}</p>
              </div>
            ) : null}
            <ol className="grid gap-0 rounded-3xl border border-line bg-surface p-5">
              {STEPS.map((st, i) => {
                const ok = i < at || done;
                const cur = i === at && !done;
                const Icon = st.icon;
                return (
                  <li key={st.label} className="flex items-center gap-3 py-2">
                    <span className={cn("grid size-10 shrink-0 place-items-center rounded-full border-2", ok ? "border-ok bg-ok text-white" : cur ? "border-brass bg-brass/15 text-brass" : "border-line text-muted")}>
                      {ok ? <Check className="size-5" strokeWidth={3} /> : <Icon className={cn("size-5", cur && "animate-pulse")} />}
                    </span>
                    <span className={cn("text-[15.5px]", cur ? "font-black" : ok ? "font-semibold" : "text-muted")}>{st.label}</span>
                  </li>
                );
              })}
            </ol>
            {s.due > 0 && !done ? <p className="text-center text-[15px]">المطلوب عند الاستلام: <b className="num">{formatMoney(s.due as Units, { lang: "ar" })}</b></p> : null}
            {s.driver ? (
              <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4">
                <Bike className="size-7 shrink-0 text-brass" />
                <span className="flex-1 font-bold">المندوب: {s.driver.name}</span>
                {s.driver.phone ? <a href={`tel:${s.driver.phone}`} aria-label="كلّم المندوب" className="grid size-11 place-items-center rounded-full bg-ok text-white"><Phone className="size-5" /></a> : null}
              </div>
            ) : null}
            {/* الخريطة جوه الصفحة (Saqr 2026-12-26 «شاشة التتبع ما بتفتحش الخريطة»): مكان المندوب، ولو لسه ما بعتهوش عنوان الزبون */}
            {!done && (s.position || s.door) ? (
              <div className="overflow-hidden rounded-2xl border border-line bg-surface">
                <iframe title="الخريطة" loading="lazy" className="block h-64 w-full border-0" referrerPolicy="no-referrer-when-downgrade"
                  src={`https://maps.google.com/maps?q=${(s.position ?? s.door)!.lat},${(s.position ?? s.door)!.lng}&z=15&output=embed`} />
                <p className="px-3 py-2 text-[12.5px] text-muted">{s.position ? `مكان المندوب · اتحدّث ${Math.max(0, Math.round((now - Date.parse(s.position.at)) / 60000))} دقيقة` : "ده عنوانك، ومكان المندوب بيظهر أول ما يطلع"}</p>
              </div>
            ) : null}
            {where ? <a href={where} target="_blank" rel="noreferrer" className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-info font-bold text-white"><MapPin className="size-5" />شوف المندوب فين دلوقتي</a> : null}
            {done ? <Rate slug={slug} orderId={orderId} rated={s.rated} /> : null}
          </>
        )}

        {s.branch?.phone ? (
          <a href={`tel:${s.branch.phone}`} className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface font-bold"><Phone className="size-5" />كلّم الفرع {s.branch.phone}</a>
        ) : null}
        <Link to={`/r/${slug}`} className="text-center text-[14px] font-semibold text-muted underline">اطلب تاني</Link>
      </div>
    </div>
  );
}

function Rate({ slug, orderId, rated }: { slug: string; orderId: string; rated: boolean }) {
  const repo = useRepo();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(rated);
  const [busy, setBusy] = useState(false);
  if (sent) return <div className="rounded-3xl bg-ok/15 p-4 text-center font-bold">شكرًا على تقييمك 💛</div>;
  const send = async () => {
    if (!stars || busy) return;
    setBusy(true);
    try { await rateDelivery(repo, slug, orderId, stars, comment.trim()); setSent(true); } catch { setBusy(false); }
  };
  return (
    <div className="grid gap-3 rounded-3xl border border-line bg-surface p-4">
      <p className="text-center text-[16px] font-black">قيّم التوصيل</p>
      <div className="flex justify-center gap-1" dir="ltr">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-label={`${n} نجوم`} onClick={() => setStars(n)} className="p-1">
            <Star className={cn("size-9", n <= stars ? "fill-brass text-brass" : "text-line-strong")} />
          </button>
        ))}
      </div>
      <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={2} placeholder="عايز تقول حاجة؟ (اختياري)" className="rounded-2xl border border-line bg-bg p-3 text-[15px]" />
      <button type="button" disabled={!stars || busy} onClick={() => void send()} className="h-12 rounded-2xl bg-brass font-black text-black disabled:opacity-50">ابعت التقييم</button>
    </div>
  );
}
