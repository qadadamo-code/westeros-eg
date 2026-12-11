/**
 * ترحيل بدل التوصيل للمرتبات (Saqr 2026-12-11): لكل مندوب موظف، البدل عن طلبات الشهر اللي سلّمها بيتسجل «حافز» على كشف رواتب الشهر
 * (حركات الموظفين). مرة واحدة لكل شهر ومندوب: لو اتسجل قبل كده ما بيتكررش.
 */
import { useEffect, useState } from "react";
import { useDb, useLive } from "@/data/hooks";
import type { FinDoc } from "@/data/financeTypes";
import { formatMoney, type Units } from "@/lib/money";
import { Button, Segmented, useToast } from "@/ui";
import { driverOf } from "../finance/delivery";
import { useActor } from "../finance/perms";
import { moveOf, saveMove, STAFF_MOVE } from "../finance/staffMoves";
import { customerPoint } from "./rules";
import { allowanceFor, allowanceOf } from "./wallet";

const money = (u: number) => formatMoney(u as Units, { lang: "ar" });
const monthOf = (back: number) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const memoOf = (month: string) => `بدل توصيل ${month}`;

export function AllowancePost({ drivers, shop }: { drivers: FinDoc[]; shop: { lat: number; lng: number } | null }) {
  const db = useDb();
  const actor = useActor();
  const { toast } = useToast();
  const [back, setBack] = useState<"0" | "1">("1");
  const month = monthOf(Number(back));
  const [sums, setSums] = useState<Map<string, number> | null>(null);
  const moves = useLive("finDocs", { where: { kind: STAFF_MOVE } }).data.filter((d) => d.status !== "cancelled" && moveOf(d).memo === memoOf(month));
  const paid = new Set(moves.map((d) => moveOf(d).employeeId));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let off = false;
    setSums(null);
    const start = new Date(`${month}-01T00:00:00`);
    const end = new Date(start);
    end.setMonth(end.getMonth() + 1);
    void db.list("orders", { where: { mode: "delivery", deliveryStatus: "delivered" }, gte: { openedAt: new Date(start.getTime() - 86_400_000).toISOString() } }).then((list) => {
      if (off) return;
      const m = new Map<string, number>();
      for (const d of drivers) {
        const a = allowanceOf(driverOf(d).allowance);
        const mine = list.filter((o) => o.driverId === d.id && o.dispatch?.deliveredAt && Date.parse(o.dispatch.deliveredAt) >= start.getTime() && Date.parse(o.dispatch.deliveredAt) < end.getTime());
        const v = allowanceFor(a, mine.map((o) => ({ deliveredAt: o.dispatch!.deliveredAt!, to: customerPoint(o) })), shop);
        if (v) m.set(d.id, v);
      }
      setSums(m);
    }).catch(() => !off && setSums(new Map()));
    return () => void (off = true);
  }, [db, month, drivers.map((d) => d.id).join(), shop?.lat, shop?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  const due = drivers.filter((d) => sums?.get(d.id) && driverOf(d).employeeId && !paid.has(driverOf(d).employeeId));
  const noEmp = drivers.filter((d) => sums?.get(d.id) && !driverOf(d).employeeId);
  const post = async () => {
    setBusy(true);
    let n = 0;
    try {
      for (const d of due) {
        await saveMove(db, { type: "bonus", employeeId: driverOf(d).employeeId, date: new Date().toISOString().slice(0, 10), amount: sums!.get(d.id)! as Units, month, memo: memoOf(month) }, actor);
        n++;
      }
      toast({ tone: "success", title: `اترحّل بدل ${n} مندوب لمرتبات ${month}` });
    } catch (e) {
      toast({ tone: "error", title: n ? `اترحّل ${n} بس` : "تعذر الترحيل", description: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-2 rounded-2xl border border-line p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold">ترحيل بدل التوصيل للمرتبات</span>
        <Segmented label="الشهر" value={back} onChange={setBack} options={[{ value: "1", label: `الشهر اللي فات (${monthOf(1)})` }, { value: "0", label: `الشهر ده (${monthOf(0)})` }]} />
      </div>
      {!sums ? <p className="text-[13px] text-muted">بيحسب…</p> : !sums.size ? <p className="text-[13px] text-muted">مفيش بدل للشهر ده (حدد بدل التوصيل لكل مندوب من بياناته).</p> : (
        <>
          <div className="grid gap-1 text-[14px]">
            {drivers.filter((d) => sums.get(d.id)).map((d) => <div key={d.id} className="flex justify-between"><span>{d.name}</span><span className="num font-semibold">{money(sums.get(d.id)!)}{paid.has(driverOf(d).employeeId) ? " ✓ اترحّل" : ""}</span></div>)}
          </div>
          {noEmp.length ? <p className="text-[12.5px] text-warn">{noEmp.map((d) => d.name).join("، ")}: مش مربوط بموظف رواتب، فبدله ما بيترحّلش.</p> : null}
          <div><Button size="sm" loading={busy} disabled={!due.length} onClick={() => void post()}>{due.length ? `رحّل بدل ${due.length} مندوب لكشف ${month}` : "اترحّل كله"}</Button></div>
        </>
      )}
    </div>
  );
}
