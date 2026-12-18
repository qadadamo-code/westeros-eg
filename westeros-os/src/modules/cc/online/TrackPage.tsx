/** متابعة الطلب أونلاين /r/:slug/o/:id: مستني المطعم يقبل → اتقبل (رقم الطلب) → بيتحضر → جاهز → مع المندوب → وصل. */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bell, Bike, Check, ChefHat, Clock, Gift, Hand, Phone, Receipt, ShoppingBag, Store, X } from "lucide-react";
import { loadJSON } from "@/lib/storage";
import { formatMoney, type Units } from "@/lib/money";
import { pickupUrl } from "../hall/setup";
import { useRepo } from "@/data/hooks";
import { cn } from "@/lib/cn";
import { EmptyState, Spinner } from "@/ui";
import { followOnlineReady, onlineStatus, type OnlineStage, type OnlineStatus } from "./setup";

const nm = (n: unknown) => (typeof n === "string" ? n : (n as { ar?: string } | null)?.ar || (n as { en?: string } | null)?.en || "");

export default function TrackPage() {
  const { restaurantSlug: slug = "", orderId = "" } = useParams();
  return <TrackedOrder key={JSON.stringify([slug, orderId])} slug={slug} orderId={orderId} />;
}

function TrackedOrder({ slug, orderId }: { slug: string; orderId: string }) {
  const repo = useRepo();
  const [notify, setNotify] = useState<"" | "busy" | "on" | "denied" | "failed">("");
  const [s, setS] = useState<OnlineStatus | null | undefined>(undefined);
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
  const bill = svc ? loadJSON<{ id: string; total: number; names: string }[]>(`westeros.online.hist.${slug}`, []).find((h) => h.id === orderId) : undefined;

  if (s === undefined || toPickup) return <div className="grid min-h-dvh place-items-center bg-bg"><Spinner /></div>;
  if (!s) return <div className="grid min-h-dvh place-items-center bg-bg p-6" dir="rtl"><EmptyState icon={<ShoppingBag />} title="الطلب مش موجود" body="اتأكد من اللينك" /></div>;

  const canFollow = repo.kind !== "local" && s.id === orderId && ["new", "accepted", "preparing"].includes(s.stage);
  const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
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
          <p className="num text-[44px] font-black leading-none text-brass">{s.number ?? s.code}</p>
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
                  <span className={cn("grid size-10 shrink-0 place-items-center rounded-full border-2", done ? "border-ok bg-ok text-white" : now ? "border-brass bg-brass/15 text-brass" : "border-line text-muted")}>
                    {done ? <Check className="size-5" strokeWidth={3} /> : <Icon className={cn("size-5", now && "animate-pulse")} />}
                  </span>
                  <span className={cn("text-[15.5px]", now ? "font-black" : done ? "font-semibold" : "text-muted")}>{st.label}</span>
                </li>
              );
            })}
          </ol>
        )}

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
        <Link to={`/r/${slug}/me`} className="flex items-center gap-3 rounded-2xl bg-brass/15 p-4 font-semibold">
          <Gift className="size-6 shrink-0 text-brass" />
          <span className="flex-1">اشترك في نادي العملاء واكسب نقاط على كل طلب</span>
        </Link>
        <Link to={`/r/${slug}`} className="text-center text-[14px] font-semibold text-muted underline">اطلب تاني</Link>
      </div>
    </div>
  );
}
