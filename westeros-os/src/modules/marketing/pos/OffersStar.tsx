/**
 * نجمة العروض جنب اسم الزبون (Saqr 2026-12-20): لما شروط عرض تلقائي تتحقق (الوقت، القناة، نوع الطلب، الزبون) بتظهر نجمة
 * لامعة؛ الضغط عليها بيعرض العروض المتحققة. العرض اللي على أصناف: الضغط عليه بيضيف أصنافه للفاتورة (والعرض بينزل لحاله)،
 * والعرض الجاهز بيتطبق بزر.
 */
import { useEffect, useState } from "react";
import { BadgePercent, Check as CheckIcon, Plus, Sparkles, Star } from "lucide-react";
import { useDb } from "@/data/hooks";
import type { MenuItem, Order } from "@/data/types";
import { useT } from "@/i18n/i18n";
import { formatMoney } from "@/lib/money";
import { Badge, Dialog, useToast } from "@/ui";
import { cn } from "@/lib/cn";
import { applyToCheck, inputFromApplied, offersFor, type OfferNow } from "../ops";

const norm = (t: string) => t.trim().replace(/\s+/g, " ").toLowerCase();

export function OffersStar({ checkId, customerId, mode, sig, menuItems, onAddItems }: {
  checkId: string | null;
  customerId: string | null;
  mode: Order["mode"];
  /** changes whenever the bill, customer or offers change */
  sig: string;
  /** this branch's menu (an offer made on another branch's copy of a dish finds it by name) */
  menuItems: MenuItem[];
  onAddItems: (lines: { item: MenuItem; qty: number }[]) => Promise<void> | void;
}) {
  const db = useDb();
  const { L, lang, loc } = useT();
  const { toast } = useToast();
  const [offers, setOffers] = useState<OfferNow[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  // بيتحسب تاني مع أي تغيير، وكل دقيقة (العروض اللي ليها وقت بتبدأ وتخلص)، وأول ما الكاشير يفتحها
  // (Saqr 2026-12-26: «زر العروض ساعات ما بيشتغل إلا لما أطلع من الفاتورة وأرجع»)
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => setTick((n) => n + 1), 60_000);
    return () => clearInterval(iv);
  }, []);
  useEffect(() => {
    let off = false;
    const t = setTimeout(() => {
      offersFor(db, { checkId, customerId, mode }).then(
        async (list) => {
          if (off) return;
          setOffers(list);
          // names of offer items that are not in this branch's menu (another branch's copy)
          const missing = [...new Set(list.flatMap((o) => o.items.map((i) => i.itemId)))].filter((id) => !menuItems.some((m) => m.id === id) && !names[id]);
          if (missing.length) {
            const rows = await db.list("menuItems", { where: { id: missing } });
            if (!off) setNames((n) => ({ ...n, ...Object.fromEntries(rows.map((r) => [r.id, r.name.ar])) }));
          }
        },
        () => undefined, // a failed read keeps the offers already shown (Saqr 2026-12-22: the star vanished after sending)
      );
    }, 150);
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [sig, tick, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const resolve = (id: string): MenuItem | null => {
    const own = menuItems.find((m) => m.id === id);
    if (own) return own;
    const n = names[id];
    return n ? menuItems.find((m) => m.active !== false && norm(m.name.ar) === norm(n)) ?? null : null;
  };
  const describe = (o: OfferNow) => {
    const p = o.promo;
    if (p.type === "percent") return L(`خصم ${p.value / 100}%`, `${p.value / 100}% off`);
    if (p.type === "amount") return L(`خصم ${formatMoney(p.value, { lang })}`, `${formatMoney(p.value, { lang })} off`);
    if (p.type === "bogo") return L(`اشتري ${p.bogo?.buyQty ?? 1} وخد ${p.bogo?.getQty ?? 1}`, `Buy ${p.bogo?.buyQty ?? 1} get ${p.bogo?.getQty ?? 1}`);
    if (p.type === "free_item") return L("صنف هدية", "Free item");
    if (p.type === "combo") return L(`كومبو بـ ${formatMoney(p.value, { lang })}`, `Combo for ${formatMoney(p.value, { lang })}`);
    return L("توصيل مجاني", "Free delivery");
  };
  const lineText = (o: OfferNow) =>
    o.items
      .map((i) => {
        const it = resolve(i.itemId);
        const name = it?.name.ar ?? names[i.itemId] ?? "";
        return name ? (i.qty > 1 ? `${i.qty}× ${name}` : name) : "";
      })
      .filter(Boolean)
      .join(" + ");

  const take = async (o: OfferNow) => {
    setBusy(o.promo.id);
    try {
      if (o.state === "needs_items") {
        const lines = o.items.map((i) => ({ item: resolve(i.itemId), qty: i.qty })).filter((x): x is { item: MenuItem; qty: number } => !!x.item);
        if (!lines.length) {
          toast({ title: L("أصناف العرض مش في منيو الفرع ده", "The offer's items are not on this branch's menu"), tone: "warn" });
          return;
        }
        await onAddItems(lines);
        toast({ title: L(`اتضافت أصناف «${loc(o.promo.name)}»`, `Added the items of “${loc(o.promo.name)}”`), tone: "success" });
        setOpen(false);
      } else if (o.state === "ready" && checkId) {
        const applied = await db.list("promoRedemptions", { where: { checkId, status: "applied" } });
        const s = await applyToCheck(db, checkId, inputFromApplied(applied));
        toast({ title: s.result.applied.length ? L(`اتطبق خصم ${formatMoney(s.result.discount + s.result.deliveryDiscount, { lang })}`, `Applied ${formatMoney(s.result.discount + s.result.deliveryDiscount, { lang })} off`) : L("مفيش عروض اتطبقت", "No offers applied"), tone: s.result.applied.length ? "success" : "default" });
        setOpen(false);
      }
    } finally {
      setBusy(null);
    }
  };

  // النجمة بتفضل موجودة على الفاتورة لحد ما تتدفع (Saqr 2026-12-22)، حتى لو مفيش عرض متحقق دلوقتي
  if (!offers.length && !checkId) return null;
  const waiting = offers.filter((o) => o.state !== "applied").length;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title={L("عروض متاحة", "Offers available")} aria-label={L("عروض متاحة", "Offers available")}
        className={cn("relative grid w-12 shrink-0 place-items-center rounded-xl border-2 border-brass bg-brass-soft text-brass-text shadow-[0_0_14px_rgba(212,175,55,0.55)] hover:brightness-110", waiting && "animate-pulse", !offers.length && "opacity-60 shadow-none")}>
        <Star className="size-6 fill-current" />
        {offers.length ? <span className="num absolute -top-1.5 -end-1.5 grid size-5 place-items-center rounded-full bg-brass text-[11px] font-black text-white">{offers.length}</span> : null}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} size="md" title={L("العروض المتحققة", "Offers that apply now")} description={L("العروض التلقائية بتنزل لحالها؛ العرض اللي على أصناف اضغطه يضيف أصنافه للفاتورة", "Automatic offers apply by themselves; tap an item offer to add its items")}>
        <ul className="grid gap-2 pb-1">
          {!offers.length ? <li className="rounded-2xl bg-surface-2 p-3 text-[13.5px] font-semibold text-muted">{L("مفيش عرض متحقق على الفاتورة دي دلوقتي.", "No offer applies to this bill right now.")}</li> : null}
          {offers.map((o) => {
            const txt = lineText(o);
            return (
              <li key={o.promo.id}>
                <button type="button" disabled={o.state === "applied" || !!busy || (o.state === "ready" && !checkId)} onClick={() => void take(o)}
                  className={cn("flex w-full items-center gap-3 rounded-2xl border p-3 text-start transition", o.state === "applied" ? "border-ok/40 bg-ok-soft" : "border-brass/50 bg-surface hover:border-brass hover:bg-brass-soft")}>
                  <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", o.state === "applied" ? "bg-ok text-white" : "bg-brass-soft text-brass-text")}>
                    {o.state === "applied" ? <CheckIcon className="size-5" /> : o.state === "needs_items" ? <Plus className="size-5" /> : <BadgePercent className="size-5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[15px] font-bold">{loc(o.promo.name)}</span>
                    <span className="block text-[12.5px] text-muted">{describe(o)}{txt ? ` · ${txt}` : ""}</span>
                  </span>
                  {o.state === "applied" ? <Badge tone="ok" size="sm">{L("مطبّق", "Applied")}</Badge>
                    : o.state === "needs_items" ? <span className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-brass px-3 text-[13px] font-bold text-white">{busy === o.promo.id ? "…" : <Plus className="size-4" />}{L("ضيف الأصناف", "Add items")}</span>
                    : <span className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-brass px-3 text-[13px] font-bold text-white">{busy === o.promo.id ? "…" : <Sparkles className="size-4" />}{L("طبّق", "Apply")}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </Dialog>
    </>
  );
}
