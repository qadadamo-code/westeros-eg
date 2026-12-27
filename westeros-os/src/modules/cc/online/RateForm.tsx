/** تقييم الزبون بأكتر من سؤال (Saqr 2026-12-27): سطر نجوم لكل سؤال (جودة الأكل، الخدمة، المندوب...) + تعليق، ولما كله 5 نجوم لينك تقييم جوجل */
import { useState, type ReactNode } from "react";
import { Star } from "lucide-react";
import { useRepo } from "@/data/hooks";
import { cn } from "@/lib/cn";
import { loadJSON, saveJSON } from "@/lib/storage";
import { questionsFor, rateSetupOf, type RateMode, type RateSetup } from "../ratings/model";
import { rateOrder } from "./setup";

export const rateSetupFor = (slug: string): RateSetup => rateSetupOf(loadJSON<{ ratings?: Partial<RateSetup> | null } | null>(`westeros.online.brand.${slug}`, null)?.ratings);

export function RateForm({ slug, mode, onlineId, orderId, points = 0, title, doneKey, rated, children }: {
  slug: string; mode: RateMode; onlineId?: string | null; orderId?: string | null; points?: number; title?: string;
  /** localStorage key that remembers it was sent */
  doneKey: string; rated?: boolean; children?: ReactNode;
}) {
  const repo = useRepo();
  const setup = rateSetupFor(slug);
  const qs = questionsFor(setup, mode);
  const [done, setDone] = useState<null | { points: number; five: boolean }>(() => loadJSON<{ points: number; five: boolean } | null>(doneKey, null) ?? (rated ? { points: 0, five: false } : null));
  const [v, setV] = useState<Record<string, number>>({});
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const all = qs.length > 0 && qs.every((q) => v[q.k]);
  const send = async () => {
    if (!all) return setErr("قيّم كل سطر بالنجوم");
    setBusy(true);
    setErr("");
    try {
      const scores = qs.map((q) => ({ k: q.k, t: q.text, s: v[q.k] }));
      const r = await rateOrder(repo, slug, { onlineId, orderId }, scores, comment.trim());
      const d = { points: r.points, five: scores.every((x) => x.s === 5) };
      setDone(d);
      saveJSON(doneKey, d);
    } catch (e) {
      setErr(String((e as Error)?.message) === "not_ready" ? "التقييم هيشتغل خلال ساعات، جرّب بعدين" : "حصلت مشكلة، جرّب تاني");
    } finally {
      setBusy(false);
    }
  };
  if (done) return (
    <section className="grid gap-2 rounded-3xl border border-ok/40 bg-ok-soft p-5 text-center">
      <p className="text-[18px] font-black">شكراً على تقييمك 💛</p>
      {done.points > 0 ? <p className="text-[14px]">اتضافلك <b className="num">{done.points}</b> نقطة 🎉</p> : null}
      {done.five && setup.googleUrl ? (
        <a href={setup.googleUrl} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-line bg-surface font-bold">
          <Star className="size-4 fill-[#f5b400] text-[#f5b400]" />قيّمنا على جوجل كمان
        </a>
      ) : null}
      {children}
    </section>
  );
  return (
    <section className="grid gap-3 rounded-3xl border border-line bg-surface p-5">
      <p className="text-center text-[16px] font-black">{title ?? "قيّم طلبك"}{points > 0 ? <> واكسب <span className="num text-brass-text">{points}</span> نقطة</> : null}</p>
      <div className="grid gap-2">
        {qs.map((q) => (
          <div key={q.k} className="flex items-center justify-between gap-2 rounded-2xl bg-surface-2 px-3 py-2">
            <span className="min-w-0 text-[14.5px] font-bold">{q.emoji ? <span className="me-1">{q.emoji}</span> : null}{q.text}</span>
            <span className="flex shrink-0" role="radiogroup" aria-label={q.text} dir="ltr">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={v[q.k] === n} aria-label={`${q.text} ${n}`} onClick={() => setV({ ...v, [q.k]: n })} className="grid size-9 place-items-center">
                  <Star className={cn("size-7 transition-transform", n <= (v[q.k] ?? 0) ? "scale-105 fill-[#f5b400] text-[#f5b400]" : "text-line-strong")} />
                </button>
              ))}
            </span>
          </div>
        ))}
      </div>
      <textarea value={comment} onChange={(e) => setComment(e.target.value.slice(0, 300))} placeholder="عايز تقولنا حاجة؟ (اختياري)" className="min-h-20 rounded-2xl border border-line bg-surface-2 p-3 text-[14px]" />
      {err ? <p className="text-center text-[13px] font-semibold text-danger">{err}</p> : null}
      <button type="button" onClick={() => void send()} disabled={busy} className={cn("h-12 rounded-2xl bg-brass font-bold text-brass-ink disabled:opacity-60", !all && "opacity-70")}>{busy ? "بنبعت…" : "ابعت التقييم"}</button>
      {points > 0 ? <p className="text-center text-[12px] text-muted">النقاط للأعضاء في نادي العملاء (برقم موبايلك)</p> : null}
      {children}
    </section>
  );
}
