/** اعدادات التشغيل ← المخازن ← خصم البيع (Saqr 2026-12-30): البيع بيخصم مكونات الصنف من أنهي مخزن في الفرع */
import { useDb, useLive } from "@/data/hooks";
import type { MfgSettings } from "@/data/types";
import { Card, Segmented, Select } from "@/ui";
import { listsOf } from "../lib";

export default function SaleDeductSettings({ settings, readOnly }: { settings: MfgSettings; readOnly: boolean }) {
  const db = useDb();
  const lists = listsOf(settings);
  const cfg = lists.saleDeduct ?? {};
  const from = cfg.from ?? "home";
  const branches = useLive("branches").data;
  const locs = useLive("storageLocations").data.filter((l) => l.active);
  const set = (p: Partial<NonNullable<typeof cfg>>) => void db.update("mfgSettings", settings.id, { lists: { ...lists, saleDeduct: { ...cfg, ...p } } });
  const help = "text-[12.5px] text-muted";
  return (
    <Card className="grid gap-4 p-4">
      <div className="grid gap-2">
        <span className="text-[14px] font-bold">البيع بيخصم مكونات الصنف من</span>
        <Segmented label="البيع بيخصم مكونات الصنف من" value={from} onChange={(v) => !readOnly && set({ from: v })}
          options={[{ value: "home", label: "المخزن التلقائي للخامة" }, { value: "stock", label: "أي مخزن في الفرع فيه رصيد" }]} />
        <p className={help}>{from === "home"
          ? "كل خامة بتنخصم من مخزنها التلقائي في الفرع (من كارت المادة الخام)، حتى لو رصيدها في مخزن تاني، والرصيد ممكن ينزل بالسالب."
          : "الخامة بتنخصم من مخزنها التلقائي لو فيه رصيد، ولو مش كفاية بيكمّل من باقي مخازن الفرع اللي فيها رصيد بترتيب المخازن. لو الرصيد كله خلص، الباقي بينخصم من المخزن التلقائي بالسالب."}</p>
      </div>
      <div className="grid gap-2">
        <span className="text-[14px] font-bold">مخزن البيع لكل فرع</span>
        <p className={help}>للخامات اللي ما لهاش مخزن تلقائي في الفرع. لو ما اخترتش، بيتاخد أول مخزن في ترتيب مخازن الفرع.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {branches.map((b) => {
            const mine = locs.filter((l) => l.branchId === b.id).sort((x, y) => (x.sort ?? 0) - (y.sort ?? 0) || (x.code ?? 0) - (y.code ?? 0));
            return (
              <Select key={b.id} label={b.name.ar} disabled={readOnly || !mine.length} value={cfg.store?.[b.id] ?? ""}
                onChange={(e) => { const store = { ...(cfg.store ?? {}) }; if (e.target.value) store[b.id] = e.target.value; else delete store[b.id]; set({ store }); }}
                options={[{ value: "", label: mine.length ? `تلقائي (${mine[0].name.ar})` : "ما فيه مخازن في الفرع ده" }, ...mine.map((l) => ({ value: l.id, label: l.name.ar }))]} />
            );
          })}
        </div>
      </div>
    </Card>
  );
}
