/**
 * طرق الدفع (Mohammed 2026-11-24): تعريف طرق الدفع في البيع (بتظهر في دفع الكاشير) وفي الشراء والمصاريف،
 * وكل طريقة مربوطة بحساب خزينة أو بنك، وتتفعل أو تتقفل.
 */
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { Plus, Trash2 } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import { useSession } from "@/auth/session";
import type { PayMethodDef } from "@/data/financeTypes";
import { uuid } from "@/lib/id";
import { Button, Card, IconButton, Input, Segmented, Select, Switch, useToast } from "@/ui";
import { saveSettings } from "./ops";
import { BASE_LABEL, opensDrawer, payMethodProblem, payMethodsOf, tenderOf, type PaySide } from "./payMethods";
import { MONEY_LABEL, moneyAccounts } from "./treasury";
import { useFinance } from "./useFinance";
import { BranchChips, fmt, fromText, toText } from "./ui";
import { channelsOf } from "@/data/channels";
import { waitingAccounts } from "./sales";

/** قنوات البيع (Saqr 2026-12-04): chips that tick channels; none ticked = `none` label */
function ChannelChips({ ids, onChange, disabled, none }: { ids?: string[]; onChange: (ids: string[]) => void; disabled?: boolean; none: string }) {
  const settings = useLive("settings").data[0];
  const chans = channelsOf(settings);
  const o = ids ?? [];
  if (!chans.length) return <span className="text-[12.5px] text-muted">{none}</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {chans.map((c) => {
        const on = o.includes(c.id);
        return (
          <button key={c.id} type="button" disabled={disabled} aria-pressed={on} onClick={() => onChange(on ? o.filter((x) => x !== c.id) : [...o, c.id])}
            className={on ? "h-8 rounded-lg border border-primary bg-primary-soft px-2.5 text-[12.5px] font-semibold" : "h-8 rounded-lg border border-line px-2.5 text-[12.5px] text-muted"}>
            {on ? "✓ " : ""}{c.name}
          </button>
        );
      })}
      {!o.length ? <span className="self-center text-[11.5px] text-muted">({none})</span> : null}
    </div>
  );
}

const err = (e: unknown) => String((e as Error)?.message ?? e);

export function PayMethods({ side, can }: { side: PaySide; can: boolean }) {
  const db = useDb();
  const fin = useFinance();
  const { toast } = useToast();
  const list = payMethodsOf(fin.settings, side);
  const money = useMemo(() => moneyAccounts(fin.ix.ordered()), [fin.ix]);
  const [d, setD] = useState({ name: "", base: "cash" as NonNullable<PayMethodDef["base"]>, accountId: "" });
  const save = async (next: PayMethodDef[]) => {
    try {
      await saveSettings(db, { payMethods: { ...(fin.settings.payMethods ?? {}), [side]: next } });
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: err(e) });
    }
  };
  const edit = (m: PayMethodDef, p: Partial<PayMethodDef>) => {
    const n = { ...m, ...p };
    const problem = payMethodProblem(n, list, m.id);
    if (problem) return toast({ tone: "error", title: problem });
    void save(list.map((x) => (x.id === m.id ? n : x)));
  };
  const problem = payMethodProblem(d, list);
  const add = () => {
    if (problem) return toast({ tone: "error", title: problem });
    void save([...list, { id: uuid(), name: d.name.trim(), ...(side === "sales" ? { base: d.base } : {}), accountId: d.accountId, active: true }]);
    setD({ ...d, name: "" });
  };
  // البيع: كمان الحسابات تحت التسوية (طلبات): الفاتورة بتتسجل دين على الشركة
  const waiting = useMemo(() => (side === "sales" ? waitingAccounts(fin.ix.ordered()).filter((a) => !money.some((m) => m.id === a.id)) : []), [fin.ix, money, side]);
  const accountOptions = [{ value: "", label: side === "sales" ? "اختر الخزينة أو البنك أو حساب التسوية" : "اختر الخزينة أو البنك" }, ...money.map((a) => ({ value: a.id, label: `${a.name.ar} (${MONEY_LABEL[a.kind]})` })), ...waiting.map((a) => ({ value: a.id, label: `${a.name.ar} (تحت التسوية)` }))];
  const baseOptions = (Object.keys(BASE_LABEL) as NonNullable<PayMethodDef["base"]>[]).map((k) => ({ value: k, label: BASE_LABEL[k] }));
  return (
    <Card className="grid gap-3 p-4">
      <p className="text-[14px] font-semibold">{side === "sales" ? "طرق الدفع في البيع" : "طرق الدفع في الشراء والمصاريف"}</p>
      <p className="text-[12.5px] text-muted">
        {side === "sales"
          ? "الطرق المفعلة بتظهر في شاشة الدفع في الكاشير، وفلوس كل طريقة بتروح على الخزينة أو البنك المربوط بيها. حدد فروع كل طريقة من عمود الفروع."
          : "الطرق المفعلة بتظهر في فواتير الشراء النقدية وسداد الموردين والمصروفات، واختيار الطريقة بيختار الخزينة أو البنك بتاعها. حدد فروع كل طريقة من عمود الفروع."}
      </p>
      {list.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-[13.5px]">
            <thead>
              <tr className="border-b border-line text-[12.5px] text-muted">
                <th className="p-2 text-start">الطريقة</th>{side === "sales" ? <th className="p-2 text-start">نوعها في الكاشير</th> : null}{side === "sales" ? <th className="p-2 text-start">يفتح الدرج</th> : null}{side === "sales" ? <th className="p-2 text-start">قنوات البيع</th> : null}{side === "sales" ? <th className="p-2 text-start">متحددة أول ما الدفع يفتح في</th> : null}<th className="p-2 text-start">الخزينة أو البنك</th>{side === "buying" ? <th className="p-2 text-start">التلقائية</th> : null}<th className="p-2 text-start">مفعلة</th><th className="p-2 text-start">الفروع</th><th />
              </tr>
            </thead>
            <tbody>
              {list.map((m) => (
                <tr key={m.id} className="border-b border-line/60">
                  <td className="p-2"><Input aria-label="اسم الطريقة" disabled={!can} defaultValue={m.name} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== m.name) edit(m, { name: v }); }} /></td>
                  {side === "sales" ? <td className="p-2"><Select aria-label="النوع" disabled={!can} value={m.base ?? "card"} onChange={(e) => edit(m, { base: e.target.value as PayMethodDef["base"] })} options={baseOptions} /></td> : null}
                  {side === "sales" ? <td className="p-2"><Switch checked={opensDrawer(m, tenderOf(m))} disabled={!can} onChange={(v) => edit(m, { openDrawer: v })} label="يفتح الدرج عند الدفع" /></td> : null}
                  {side === "sales" ? <td className="p-2 min-w-[160px]"><ChannelChips ids={m.channelIds} none="كل القنوات" disabled={!can} onChange={(ids) => edit(m, { channelIds: ids, defaultFor: (m.defaultFor ?? []).filter((x) => !ids.length || ids.includes(x)) })} /></td> : null}
                  {side === "sales" ? <td className="p-2 min-w-[160px]"><ChannelChips ids={m.defaultFor} none="مش افتراضي" disabled={!can} onChange={(ids) => {
                    // a channel has one default: ticking it here unticks it on the other methods
                    const added = ids.filter((x) => !(m.defaultFor ?? []).includes(x));
                    void save(list.map((x) => (x.id === m.id ? { ...x, defaultFor: ids, channelIds: x.channelIds?.length ? [...new Set([...x.channelIds, ...ids])] : x.channelIds } : added.length ? { ...x, defaultFor: (x.defaultFor ?? []).filter((c) => !added.includes(c)) } : x)));
                  }} /></td> : null}
                  <td className="p-2"><Select aria-label="الحساب" disabled={!can} value={m.accountId} onChange={(e) => edit(m, { accountId: e.target.value })} options={accountOptions} /></td>
                  {/* الطريقة التلقائية في فواتير الشراء والمصاريف (Saqr 2026-12-11 19:48): واحدة بس */}
                  {side === "buying" ? <td className="p-2"><Switch checked={!!m.isDefault} disabled={!can} onChange={(v) => void save(list.map((x) => ({ ...x, isDefault: x.id === m.id ? v : v ? false : x.isDefault })))} label="الطريقة التلقائية" /></td> : null}
                  <td className="p-2"><Switch checked={m.active} disabled={!can} onChange={(v) => edit(m, { active: v })} label="مفعلة" /></td>
                  <td className="p-2"><BranchChips off={m.offBranches} disabled={!can} onChange={(off) => edit(m, { offBranches: off })} /></td>
                  <td className="p-2 text-end">{can ? <IconButton size="sm" label="حذف الطريقة" onClick={() => void save(list.filter((x) => x.id !== m.id))}><Trash2 /></IconButton> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="rounded-xl border border-dashed border-line p-3 text-[13px] text-muted">{side === "sales" ? "مفيش طرق دفع متعرفة لسه، فالكاشير بيعرض الطرق العادية (كاش، فيزا، محفظة، انستاباي)." : "مفيش طرق دفع متعرفة لسه، فبتختار الخزينة أو البنك بإيدك."}</p>}
      {can ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <Input wrapClassName="min-w-48 flex-1" label="طريقة جديدة" placeholder={side === "sales" ? "مثلاً: كاش، فيزا البنك الأهلي، فودافون كاش" : "مثلاً: نقدي من الخزينة، تحويل بنكي"} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
          {side === "sales" ? <Select label="نوعها في الكاشير" value={d.base} onChange={(e) => setD({ ...d, base: e.target.value as typeof d.base })} options={baseOptions} /> : null}
          <Select label="الخزينة أو البنك" value={d.accountId} onChange={(e) => setD({ ...d, accountId: e.target.value })} options={accountOptions} />
          <Button type="submit" variant="outline" icon={<Plus />}>إضافة</Button>
        </form>
      ) : null}
    </Card>
  );
}

/**
 * طريقة الدفع في الشراء والمصاريف: the active methods of الحسابات > المشتريات > طرق الدفع; picking one picks its till or bank.
 * Without methods defined it falls back to the plain list (or nothing when `fallback` is not given).
 */
export function BuyMethodSelect({ settings, value, onPick, fallback, label = "طريقة الدفع" }: { settings: Partial<import("@/data/financeTypes").FinSettingsData>; value: string; onPick: (name: string, accountId: string | null) => void; fallback?: string[]; label?: string }) {
  const { branchId } = useSession();
  // طرق الدفع لكل فرع لوحده (Saqr 2026-12-02)
  const list = payMethodsOf(settings, "buying").filter((m) => m.active && (!branchId || !m.offBranches?.includes(branchId)));
  if (!list.length) return fallback ? <Select label={label} value={value} onChange={(e) => onPick(e.target.value, null)} options={fallback.map((m) => ({ value: m, label: m }))} /> : null;
  const cur = list.find((m) => m.name === value);
  return <Select label={label} value={cur?.id ?? ""} onChange={(e) => { const m = list.find((x) => x.id === e.target.value); if (m) onPick(m.name, m.accountId); }} options={[...(cur ? [] : [{ value: "", label: "اختر طريقة الدفع" }]), ...list.map((m) => ({ value: m.id, label: m.name }))]} />;
}

/**
 * طرق الدفع بالشراء كأزرار زي شاشة دفع الكاشير (Saqr 2026-12-10): فواتير الشراء والمصروفات بتاخد طرق الدفع اللي
 * متعرفة في «طرق الدفع بالشراء»، الكاش هو التلقائي، و«توزيع» يقسم المبلغ على أكتر من طريقة. Returns null when no
 * buying method is defined, so the caller keeps its plain treasury list.
 */
export function useBuyMethods(settings: Partial<import("@/data/financeTypes").FinSettingsData>, accounts: { id: string; kind: string }[]) {
  const { branchId } = useSession();
  return useMemo(() => {
    const list = payMethodsOf(settings, "buying").filter((m) => m.active && m.accountId && (!branchId || !m.offBranches?.includes(branchId)));
    const kind = (m: PayMethodDef) => accounts.find((a) => a.id === m.accountId)?.kind;
    const cash = list.find((m) => m.isDefault) ?? list.find((m) => /كاش|نقد/.test(m.name) && kind(m) === "cash") ?? list.find((m) => kind(m) === "cash") ?? list[0] ?? null;
    return { list, cash };
  }, [settings, accounts, branchId]);
}

/**
 * طريقة الدفع في فواتير الشراء والمصاريف. «توزيع على أكتر من طريقة» (Saqr 2026-12-11) بيفتح مربع زي مربع الدفع في الكاشير:
 * كل الطرق قدامك ولكل واحدة خانة مبلغ وزرار «الباقي»، والأولى اللي فيها مبلغ هي الطريقة الأساسية والباقي توزيع.
 */
export function BuyPayTiles({ methods, method, moneyId, onPick, splits, onSplits, total, hint, onExtra, extraText, onPaid, creditText, initial }: {
  methods: { list: PayMethodDef[]; cash: PayMethodDef | null };
  method: string; moneyId: string; onPick: (name: string, accountId: string) => void;
  splits: { moneyId: string; amount: string }[]; onSplits: (rows: { moneyId: string; amount: string }[]) => void;
  total: number; hint?: import("react").ReactNode;
  /** المدفوع أكتر من الفاتورة (Saqr 2026-12-11 19:31): الفاتورة تاخد قيمتها، والزيادة من كل طريقة بترجع هنا (سند صرف على حساب المورد) */
  onExtra?: (rows: { moneyId: string; amount: number }[]) => void; extraText?: string;
  /**
   * الطريقة التلقائية بس (Saqr 2026-12-11 19:48): خانة واحدة فيها قيمة الفاتورة كاملة، و«توزيع طرق الدفع» يفتح كل الطرق.
   * كل المدفوع بالطريقة بيرجع هنا؛ أقل من الفاتورة = الباقي آجل (creditText بيوصفه).
   */
  onPaid?: (rows: { moneyId: string; amount: number }[]) => void; creditText?: string;
  /** تعديل مستند مسجل (Saqr 2026-12-14): اللي اتدفع بكل طريقة وقتها */
  initial?: Record<string, string>;
}) {
  const [spread, setSpread] = useState(() => !onPaid || splits.length > 0 || Object.keys(initial ?? {}).length > 1);
  const cur = methods.list.find((m) => m.name === method && m.accountId === moneyId) ?? methods.list.find((m) => m.accountId === moneyId) ?? null;
  // المبالغ بالطريقة (بالحساب)، والأساسية خانتها = الإجمالي ناقص الباقيين لحد ما حد يكتب فيها
  const [amt, setAmt] = useState<Record<string, string>>(() => initial ?? Object.fromEntries(splits.map((r) => [r.moneyId, r.amount])));
  const others = (acc: string, a = amt) => Object.entries(a).filter(([k]) => k !== acc).reduce((x, [, v]) => x + fromText(v), 0);
  const shown = (m: PayMethodDef) => (m.accountId in amt ? amt[m.accountId] : m.accountId === moneyId ? toText(Math.max(0, total - others(moneyId))) : "");
  const apply = (next: Record<string, string>) => {
    setAmt(next);
    const used = methods.list.filter((m) => fromText(next[m.accountId] ?? "") > 0);
    const main = used.find((m) => m.accountId === moneyId) ?? used[0] ?? cur ?? methods.list[0];
    if (main && main.accountId !== moneyId) onPick(main.name, main.accountId);
    // الفاتورة بتاخد من الأساسية الأول وبعدين الباقيين لحد ما تكمل، واللي يزيد = سند صرف للمورد
    let left = total;
    const inv: { moneyId: string; amount: string }[] = [];
    const extra: { moneyId: string; amount: number }[] = [];
    for (const m of [main, ...used.filter((x) => x.accountId !== main?.accountId)]) {
      if (!m) continue;
      const a = fromText(next[m.accountId] ?? "");
      const take = onExtra ? Math.min(a, Math.max(0, left)) : a;
      left -= take;
      if (m.accountId !== main?.accountId && take > 0) inv.push({ moneyId: m.accountId, amount: toText(take) });
      if (a - take > 0) extra.push({ moneyId: m.accountId, amount: a - take });
    }
    onSplits(inv);
    onExtra?.(extra);
  };
  const sum = methods.list.reduce((x, m) => x + fromText(shown(m)), 0);
  const paidKey = methods.list.map((m) => `${m.accountId}:${fromText(shown(m))}`).join("|");
  useEffect(() => {
    onPaid?.(methods.list.map((m) => ({ moneyId: m.accountId, amount: fromText(shown(m)) })).filter((x) => x.amount > 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paidKey]);
  const main = cur ?? methods.cash ?? methods.list[0];
  const rows = spread ? methods.list : main ? [main] : [];
  /** الطريقة دي بس بكل المبلغ */
  const only = (m: PayMethodDef) => { setAmt({}); onPick(m.name, m.accountId); onSplits([]); onExtra?.([]); };
  return (
    <div className="grid gap-2 sm:col-span-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-muted">{spread ? "طرق الدفع" : "طريقة الدفع"}</span>
        {onPaid ? <Button type="button" variant={spread ? "ghost" : "outline"} size="sm" onClick={() => { if (spread && main) only(main); setSpread(!spread); }}>{spread ? "طريقة واحدة" : "توزيع طرق الدفع"}</Button> : null}
      </div>
      {/* المربع ظاهر علطول (Saqr 2026-12-11 19:29): حتى الطريقة الواحدة ليها خانة مبلغ، ودوسة على اسم الطريقة = كل المبلغ عليها */}
      <div className="grid gap-1.5 rounded-2xl border border-line bg-surface-2 p-2.5">
          {rows.map((m) => {
            const v = shown(m);
            const on = fromText(v) > 0;
            return (
              <div key={m.id} className={`flex items-center gap-2 rounded-xl px-2 py-1.5 ${on ? "bg-brass-soft" : ""}`}>
                <button type="button" title="الطريقة دي بس بكل المبلغ" disabled={!spread} onClick={() => only(m)} className={`min-w-0 flex-1 break-words text-start text-[14px] font-semibold leading-snug ${on ? "text-brass-text" : ""}`}>{m.name}</button>
                <input aria-label={`مبلغ ${m.name}`} dir="ltr" inputMode="decimal" placeholder="0" value={v} onChange={(e) => apply({ ...Object.fromEntries(methods.list.map((x) => [x.accountId, shown(x)])), [m.accountId]: e.target.value })}
                  // مسافة = باقي المبلغ في الخانة دي (Saqr 2026-12-21)
                  onKeyDown={(e) => { if (e.key !== " ") return; e.preventDefault(); const base = Object.fromEntries(methods.list.map((x) => [x.accountId, shown(x)])); apply({ ...base, [m.accountId]: toText(Math.max(0, total - others(m.accountId, base))) }); }}
                  title="مسافة = باقي المبلغ"
                  className="num h-10 w-24 shrink-0 rounded-lg border border-line bg-surface px-2 text-end text-[15px] outline-none focus:border-brass" />
                {spread ? <Button type="button" variant="ghost" size="sm" className="h-10" onClick={() => { const base = Object.fromEntries(methods.list.map((x) => [x.accountId, shown(x)])); apply({ ...base, [m.accountId]: toText(Math.max(0, total - others(m.accountId, base))) }); }}>الباقي</Button> : null}
              </div>
            );
          })}
          <div className={`flex items-center justify-between gap-2 px-2 pt-1 text-[13px] font-semibold ${sum === total ? "text-ok" : (sum > total && onExtra) || (sum < total && creditText) ? "text-brass-text" : "text-danger"}`}>
            <span>المدفوع <span className="num">{fmt(sum)}</span> من <span className="num">{fmt(total)}</span></span>
            <span>{sum === total ? "تمام ✓" : sum > total ? (onExtra ? `الزيادة ${fmt(sum - total)} ${extraText ?? "تتسجل سند صرف على حساب المورد"}` : `زيادة ${fmt(sum - total)}`) : creditText ? (sum ? `الباقي ${fmt(total - sum)} ${creditText}` : `مفيش مبلغ: الفاتورة كلها ${creditText}`) : `لسه ${fmt(total - sum)} مش موزعين`}</span>
          </div>
        </div>
      {hint ? <div className="text-[12.5px] text-muted">{hint}</div> : null}
    </div>
  );
}

/** طرق الدفع بمكان واحد (Saqr 2026-11-25): البيع والشراء تبويبين؛ من 2026-12-10 جوه «الإعدادات وربط الحسابات» */
export function PayMethodsBoth({ can }: { can: boolean }) {
  const { search } = useLocation();
  const [side, setSide] = useState<"sales" | "buying">(new URLSearchParams(search).get("side") === "buying" ? "buying" : "sales");
  return (
    <div className="grid gap-4">
      <Segmented label="طرق الدفع" value={side} onChange={(v) => setSide(v as typeof side)} options={[{ value: "sales", label: "طرق الدفع بالبيع" }, { value: "buying", label: "طرق الدفع بالشراء" }]} />
      <PayMethods key={side} side={side} can={can} />
    </div>
  );
}
