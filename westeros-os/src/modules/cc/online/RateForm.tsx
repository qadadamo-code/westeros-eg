/** تقييم الزبون بأكتر من سؤال (Saqr 2026-12-27): سطر نجوم لكل سؤال (جودة الأكل، الخدمة، المندوب...) + تعليق، ولما كله 5 نجوم لينك تقييم جوجل */
import { useState, type ReactNode } from "react";
import { Star, X } from "lucide-react";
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

const WORD = ["", "سيء", "مش أحسن حاجة", "كويس", "حلو جداً", "ممتاز"];
const WORD_EN = ["", "Poor", "Not great", "Good", "Very good", "Excellent"];
function Stars({ v, onPick, size = "size-9", label }: { v: number; onPick: (n: number) => void; size?: string; label: string }) {
  return (
    <span className="flex justify-center gap-1.5" role="radiogroup" aria-label={label} dir="ltr">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={v === n} aria-label={`${label} ${n}`} onClick={() => onPick(n)} className="grid place-items-center p-0.5 transition-transform active:scale-90">
          <Star className={cn(size, "transition-colors", n <= v ? (v <= 2 ? "fill-[#e5484d] text-[#e5484d]" : v === 3 ? "fill-[#f5b400] text-[#f5b400]" : "fill-[#1f9d55] text-[#1f9d55]") : "text-line-strong")} strokeWidth={1.6} />
        </button>
      ))}
    </span>
  );
}

/** تقييم آخر طلب أول ما الموقع يفتح (Saqr 2026-12-28، زي الصور، بدل شاشة العناوين):
 *  ١) سؤال الأكل لوحده بنجوم «سيء … ممتاز»، ٢) لما يختار بتفتح باقي الأسئلة والأول متعبّي، والتقييم السيء لازم تعليق،
 *  ٣) رسالة شكر بالنقاط، أو اعتذار وإن خدمة العملاء هتكلمه */
export function RateSheet({ slug, setup, mode, onlineId, points, photos, lang = "ar", onClose }: {
  slug: string; setup: RateSetup; mode: RateMode; onlineId: string; points: number; photos: string[]; lang?: "ar" | "en"; onClose: () => void;
}) {
  const repo = useRepo();
  const en = lang === "en";
  const T = (ar: string, e: string) => (en ? e : ar);
  const qs = questionsFor(setup, mode);
  const [v, setV] = useState<Record<string, number>>({});
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [res, setRes] = useState<{ points: number; bad: boolean; five: boolean } | null>(null);
  const first = qs[0];
  const bad = qs.some((q) => (v[q.k] ?? 5) <= 2);
  const all = qs.length > 0 && qs.every((q) => v[q.k]);
  const pickFirst = (n: number) => { if (!first) return; setV({ [first.k]: n }); setStep(2); };
  const send = async () => {
    if (!all) return setErr(T("قيّم كل سطر بالنجوم", "Rate every line"));
    if (bad && comment.trim().length < 3) return setErr(T("احكيلنا إيه اللي ماعجبكش عشان نصلّحه", "Tell us what went wrong so we can fix it"));
    setBusy(true); setErr("");
    try {
      const scores = qs.map((q) => ({ k: q.k, t: q.text, s: v[q.k] }));
      const r = await rateOrder(repo, slug, { onlineId }, scores, comment.trim());
      const d = { points: r.points, five: scores.every((x) => x.s === 5) };
      saveJSON(`westeros.online.rated2.${onlineId}`, d);
      setRes({ ...d, bad });
      setStep(3);
    } catch (e) {
      setErr(String((e as Error)?.message) === "not_ready" ? T("التقييم هيشتغل خلال ساعات، جرّب بعدين", "Ratings open in a few hours") : T("حصلت مشكلة، جرّب تاني", "Something went wrong, try again"));
    } finally { setBusy(false); }
  };
  const close = () => { if (step < 3) saveJSON(`westeros.online.rateSkip.${onlineId}`, Date.now()); onClose(); };
  if (!first) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45 backdrop-blur-[2px]" dir={en ? "ltr" : "rtl"} onClick={close}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal aria-label={T("قيّم طلبك", "Rate your order")}
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-surface px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-3 shadow-sf-lg animate-[sheetUp_.32s_cubic-bezier(.16,1,.3,1)]">
        <style>{"@keyframes sheetUp{from{transform:translateY(40px);opacity:.4}to{transform:none;opacity:1}}"}</style>
        <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-line" />
        <div className="flex items-center justify-between">
          <button type="button" onClick={close} aria-label={T("اقفل", "Close")} className="grid size-9 place-items-center rounded-full text-muted"><X className="size-5" /></button>
          <p className="text-[16.5px] font-black">{step === 3 ? "" : T("طلبك كان عامل إزاي؟", "How was your order?")}</p>
          <span className="size-9" />
        </div>
        {step === 3 && res ? (
          <div className="grid justify-items-center gap-3 py-4 text-center">
            <span className="grid size-20 place-items-center rounded-full text-[40px]" style={{ background: res.bad ? "color-mix(in srgb, #e5484d 14%, transparent)" : "color-mix(in srgb, #1f9d55 14%, transparent)" }}>{res.bad ? "🙏" : "💛"}</span>
            <p className="text-[20px] font-black">{res.bad ? T("حقك علينا، وآسفين جداً", "We're really sorry") : T("شكراً إنك قيّمتنا!", "Thanks for rating us!")}</p>
            <p className="max-w-[30ch] text-[14.5px] leading-relaxed text-muted">
              {res.bad
                ? T("التجربة دي مش اللي بنحبها ليك. فريق خدمة العملاء هيتواصل معاك قريب عشان نعرف اللي حصل ونصلّحه.", "This isn't the experience we want for you. Our customer care team will contact you soon to make it right.")
                : T("رأيك بيفرق معانا وبيخلينا نتحسن كل يوم. مستنيينك في الطلب الجاي 😋", "Your feedback helps us get better every day. See you on your next order 😋")}
            </p>
            {res.points > 0 ? <p className="rounded-full bg-brass/15 px-4 py-1.5 text-[14px] font-bold text-brass-text">🎉 {T("اتضافلك", "You earned")} <span className="num">{res.points}</span> {T("نقطة", "points")}</p> : null}
            {res.five && setup.googleUrl ? (
              <a href={setup.googleUrl} target="_blank" rel="noreferrer" className="flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl border border-line bg-surface font-bold">
                <Star className="size-4 fill-[#f5b400] text-[#f5b400]" />{T("قيّمنا على جوجل كمان", "Rate us on Google too")}
              </a>
            ) : null}
            <button type="button" onClick={onClose} className="mt-1 h-12 w-full rounded-2xl bg-brass font-black text-brass-ink">{T("تمام", "Done")}</button>
          </div>
        ) : (
          <div className="grid gap-4 pt-2">
            {photos.length ? (
              <div className="flex justify-center -space-x-3 rtl:space-x-reverse">
                {photos.slice(0, 3).map((p, i) => <img key={i} src={p} alt="" className="size-16 rounded-full border-[3px] border-surface bg-surface-2 object-cover shadow-sf" />)}
              </div>
            ) : null}
            {step === 1 ? (
              <div className="grid gap-2 pb-2">
                <p className="text-center text-[14.5px] font-bold">{first.emoji ? `${first.emoji} ` : ""}{first.text}</p>
                <Stars v={0} onPick={pickFirst} size="size-11" label={first.text} />
                <span className="flex justify-between px-3 text-[12.5px] text-muted" dir="ltr"><span>{T("سيء", "Poor")}</span><span>{T("ممتاز", "Excellent")}</span></span>
                {points > 0 ? <p className="text-center text-[12.5px] text-muted">{T("قيّم واكسب", "Rate and earn")} <b className="num text-brass-text">{points}</b> {T("نقطة", "points")}</p> : null}
              </div>
            ) : (
              <>
                {qs.map((q, k) => (
                  <div key={q.k} className={cn("grid gap-1.5", k > 0 && "border-t border-line pt-4")}>
                    <p className="text-center text-[14.5px] font-bold">{q.emoji ? `${q.emoji} ` : ""}{q.text}</p>
                    <Stars v={v[q.k] ?? 0} onPick={(n) => setV({ ...v, [q.k]: n })} label={q.text} />
                    <p className={cn("h-5 text-center text-[13px] font-bold", (v[q.k] ?? 0) <= 2 ? "text-[#e5484d]" : (v[q.k] ?? 0) === 3 ? "text-[#b88600]" : "text-[#1f9d55]")}>{v[q.k] ? (en ? WORD_EN : WORD)[v[q.k]] : ""}</p>
                  </div>
                ))}
                {bad ? <p className="rounded-xl bg-[#e5484d]/10 px-3 py-2 text-center text-[13px] font-semibold text-[#c2333a]">{T("زعلانين إن في حاجة ماعجبتكش 😔 احكيلنا حصل إيه", "Sorry something wasn't right 😔 Tell us what happened")}</p> : null}
                <textarea value={comment} onChange={(e) => setComment(e.target.value.slice(0, 300))} placeholder={bad ? T("اكتب اللي حصل (مطلوب)", "What happened? (required)") : T("عايز تقولنا حاجة؟ (اختياري)", "Anything to add? (optional)")}
                  className={cn("min-h-20 rounded-2xl border bg-surface-2 p-3 text-[14px]", bad && !comment.trim() ? "border-[#e5484d]/60" : "border-line")} />
                {err ? <p className="text-center text-[13px] font-semibold text-danger">{err}</p> : null}
                <button type="button" onClick={() => void send()} disabled={busy} className={cn("h-12 rounded-2xl font-black transition-colors disabled:opacity-60", all && (!bad || comment.trim()) ? "bg-brass text-brass-ink" : "bg-surface-3 text-muted")}>{busy ? T("بنبعت…", "Sending…") : T("ابعت التقييم", "Send rating")}</button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
