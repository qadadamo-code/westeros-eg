/** متابعة الطلب أونلاين /r/:slug/o/:id: مستني المطعم يقبل → اتقبل (رقم الطلب) → بيتحضر → جاهز → مع المندوب → وصل. */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bike, Check, ChefHat, Clock, Gift, Phone, ShoppingBag, Store, X } from "lucide-react";
import { useRepo } from "@/data/hooks";
import { cn } from "@/lib/cn";
import { EmptyState, Spinner } from "@/ui";
import { onlineStatus, type OnlineStage, type OnlineStatus } from "./setup";

const nm = (n: unknown) => (typeof n === "string" ? n : (n as { ar?: string } | null)?.ar || (n as { en?: string } | null)?.en || "");

export default function TrackPage() {
  const { restaurantSlug: slug = "", orderId = "" } = useParams();
  const repo = useRepo();
  const [s, setS] = useState<OnlineStatus | null | undefined>(undefined);
  useEffect(() => {
    let on = true;
    const load = () => onlineStatus(repo, slug, orderId).then((v) => on && setS(v)).catch(() => on && setS((x) => x ?? null));
    void load();
    const t = setInterval(load, 8000);
    return () => { on = false; clearInterval(t); };
  }, [repo, slug, orderId]);

  if (s === undefined) return <div className="grid min-h-dvh place-items-center bg-bg"><Spinner /></div>;
  if (!s) return <div className="grid min-h-dvh place-items-center bg-bg p-6" dir="rtl"><EmptyState icon={<ShoppingBag />} title="الطلب مش موجود" body="اتأكد من اللينك" /></div>;

  const delivery = s.mode === "delivery";
  const steps: { stage: OnlineStage[]; label: string; icon: typeof Check }[] = [
    { stage: ["new"], label: "مستني المطعم يأكد", icon: Clock },
    { stage: ["accepted"], label: "المطعم أكد طلبك", icon: Check },
    { stage: ["preparing"], label: "بيتحضر", icon: ChefHat },
    { stage: ["ready"], label: delivery ? "جاهز ومستني المندوب" : "جاهز، تعالى استلمه", icon: ShoppingBag },
    ...(delivery ? [{ stage: ["on_way"] as OnlineStage[], label: "مع المندوب في الطريق", icon: Bike }] : []),
    { stage: ["done"], label: delivery ? "وصل، بالهنا والشفا" : "اتسلم، بالهنا والشفا", icon: Store },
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
