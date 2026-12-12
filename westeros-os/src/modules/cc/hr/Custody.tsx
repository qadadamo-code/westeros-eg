/** العهدة (Mohammed 2026-12-12): أصناف العهدة بتتحدد لكل مطعم، كل تسليم ليه مسلّم ومستلم، والعهدة بتفضل على الموظف لحد ما يرجّعها،
 *  ولو خرج من غير ما يرجّعها قيمتها بتتخصم في المخالصة. */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PackageCheck, Plus, Trash2, Undo2 } from "lucide-react";
import type { HrDoc } from "@/data/hrDocTypes";
import { useDb } from "@/data/hooks";
import { Badge, Button, Card, CardHeader, Dialog, IconButton, Input, Table, useToast } from "@/ui";
import { useArea } from "../useAccess";
import { fromText, toText } from "../finance/ui";
import { K, dataOf } from "./model";
import { saveDoc, saveSettings } from "./ops";
import { useHrx, type Hrx } from "./useHrx";
import { dmy, err, MemberSelect, money, Sel } from "./ui";

export interface CustodyData { itemId: string; item: string; qty: number; value: number; givenBy: string; note: string; returnedAt: string | null; returnedTo: string; charged: boolean }
const uid = () => Math.random().toString(36).slice(2, 8);
/** العهدة المفتوحة على موظف وقيمتها */
export function openCustody(hrx: Hrx, memberId: string) {
  const rows = hrx.by(K.custody).filter((d) => d.memberId === memberId && d.status === "open");
  return { rows, value: rows.reduce((a, d) => a + dataOf<CustodyData>(d).value * dataOf<CustodyData>(d).qty, 0) };
}

export default function Custody() {
  const hrx = useHrx();
  const db = useDb();
  const { toast } = useToast();
  const rights = useArea();
  const [give, setGive] = useState(false);
  const [back, setBack] = useState<HrDoc | null>(null);
  const [show, setShow] = useState<"open" | "all">("open");
  const items = hrx.settings.custodyItems ?? [];
  const rows = useMemo(() => hrx.by(K.custody).filter((d) => (show === "all" || d.status === "open") && hrx.visible.some((m) => m.id === d.memberId)).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")), [hrx, show]);
  const setItems = (next: typeof items) => void saveSettings(db, hrx, { custodyItems: next }).catch((e) => toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }));
  const charge = (d: HrDoc) => { if (window.confirm(`قيمة ${dataOf<CustodyData>(d).item} هتتحسب على ${d.name} وتتخصم في المخالصة. أكمل؟`)) void saveDoc(db, d, { kind: K.custody, status: "charged", data: { charged: true } }).then(() => toast({ tone: "success", title: "اتحسبت عليه" }), (e) => toast({ tone: "error", title: "تعذر", description: err(e) })); };
  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader icon={<PackageCheck />} title="أصناف العهدة" subtitle="الحاجات اللي بتتسلم للموظفين (يونيفورم، مفاتيح، موبايل، أدوات…) وقيمة كل واحدة لو ما رجعتش." />
        <div className="grid gap-2 px-5 pb-5">
          {items.map((it, i) => (
            <div key={it.id} className="grid grid-cols-[1fr_8rem_auto] items-end gap-2">
              <Input label="الصنف" disabled={!rights.edit} defaultValue={it.name} onBlur={(e) => e.target.value.trim() && e.target.value !== it.name && setItems(items.map((x, k) => (k === i ? { ...x, name: e.target.value.trim() } : x)))} />
              <Input label="القيمة" dir="ltr" disabled={!rights.edit} defaultValue={toText(it.value)} onBlur={(e) => { const v = fromText(e.target.value); if (v !== it.value) setItems(items.map((x, k) => (k === i ? { ...x, value: v } : x))); }} />
              {rights.edit ? <IconButton label="شيل" onClick={() => setItems(items.filter((_, k) => k !== i))}><Trash2 /></IconButton> : <span />}
            </div>
          ))}
          {rights.edit ? <Button size="sm" variant="ghost" icon={<Plus />} className="justify-self-start" onClick={() => setItems([...items, { id: uid(), name: `صنف ${items.length + 1}`, value: 0 }])}>صنف جديد</Button> : null}
        </div>
      </Card>
      <Card>
        <CardHeader icon={<PackageCheck />} title="العهدة مع الموظفين"
          action={<div className="flex gap-2"><Sel label="" value={show} onChange={(v) => setShow(v as "open" | "all")} options={[{ value: "open", label: "اللي لسه معاهم" }, { value: "all", label: "الكل" }]} />{rights.add ? <Button size="sm" icon={<Plus />} disabled={!items.length} onClick={() => setGive(true)}>سلّم عهدة</Button> : null}</div>} />
        <Table rows={rows} rowKey={(d) => d.id} empty="مفيش عهدة."
          columns={[
            { key: "n", header: "الموظف", cell: (d) => <Link to={`/hr/e/${d.memberId}`} className="font-semibold hover:underline">{d.name}</Link> },
            { key: "i", header: "الصنف", cell: (d) => { const x = dataOf<CustodyData>(d); return `${x.item}${x.qty > 1 ? ` × ${x.qty}` : ""}`; } },
            { key: "v", header: "القيمة", align: "end", cell: (d) => { const x = dataOf<CustodyData>(d); return money(hrx, x.value * x.qty); } },
            { key: "g", header: "التسليم", hideOnMobile: true, cell: (d) => `${dmy(d.date)} · سلّمها ${dataOf<CustodyData>(d).givenBy || "—"}` },
            { key: "s", header: "الحالة", cell: (d) => { const x = dataOf<CustodyData>(d); return d.status === "open" ? <Badge size="sm" tone="warn">معاه</Badge> : d.status === "charged" ? <Badge size="sm" tone="danger">اتحسبت عليه</Badge> : <Badge size="sm" tone="ok">رجعت {dmy(x.returnedAt)} لـ {x.returnedTo}</Badge>; } },
            { key: "a", header: "", align: "end", cell: (d) => d.status === "open" && rights.edit ? <span className="flex gap-1"><Button size="sm" variant="ghost" icon={<Undo2 />} onClick={() => setBack(d)}>رجعت</Button><Button size="sm" variant="ghost" onClick={() => charge(d)}>احسبها عليه</Button></span> : null },
          ]} />
      </Card>
      {give ? <GiveDialog hrx={hrx} onClose={() => setGive(false)} /> : null}
      {back ? <ReturnDialog hrx={hrx} row={back} onClose={() => setBack(null)} /> : null}
    </div>
  );
}

function GiveDialog({ hrx, onClose }: { hrx: Hrx; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const items = hrx.settings.custodyItems ?? [];
  const [v, setV] = useState({ memberId: "", itemId: items[0]?.id ?? "", qty: "1", givenBy: hrx.staff?.id ?? "", date: hrx.today, note: "" });
  const [busy, setBusy] = useState(false);
  const it = items.find((x) => x.id === v.itemId);
  const save = async () => {
    if (!v.memberId || !it) return toast({ tone: "error", title: "اختار الموظف والصنف" });
    setBusy(true);
    try {
      const data: CustodyData = { itemId: it.id, item: it.name, qty: Math.max(1, Number(v.qty) || 1), value: it.value, givenBy: hrx.name(v.givenBy), note: v.note, returnedAt: null, returnedTo: "", charged: false };
      await saveDoc(db, null, { kind: K.custody, memberId: v.memberId, name: hrx.name(v.memberId), date: v.date, status: "open", data: data as never });
      toast({ tone: "success", title: `اتسلمت ${it.name} لـ ${hrx.name(v.memberId)}` }); onClose();
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title="تسليم عهدة" footer={<Button loading={busy} onClick={() => void save()}>سلّم</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <MemberSelect hrx={hrx} label="المستلم" value={v.memberId} onChange={(id) => setV({ ...v, memberId: id })} />
        <Sel label="الصنف" value={v.itemId} onChange={(id) => setV({ ...v, itemId: id })} options={items.map((x) => ({ value: x.id, label: x.name }))} />
        <Input label="العدد" inputMode="numeric" dir="ltr" value={v.qty} onChange={(e) => setV({ ...v, qty: e.target.value.replace(/\D/g, "") })} />
        <MemberSelect hrx={hrx} label="المسلّم" value={v.givenBy} onChange={(id) => setV({ ...v, givenBy: id })} />
        <Input label="تاريخ التسليم" type="date" dir="ltr" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
        <Input label="ملاحظة" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />
      </div>
      {it ? <p className="mt-2 text-[13px] text-muted">القيمة على الموظف لو ما رجعتش: {money(hrx, it.value * (Number(v.qty) || 1))} ج.م</p> : null}
    </Dialog>
  );
}

function ReturnDialog({ hrx, row, onClose }: { hrx: Hrx; row: HrDoc; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const [to, setTo] = useState(hrx.staff?.id ?? "");
  const [date, setDate] = useState(hrx.today);
  const save = () => void saveDoc(db, row, { kind: K.custody, status: "returned", data: { returnedAt: date, returnedTo: hrx.name(to) } }).then(() => { toast({ tone: "success", title: "اتسجل الاسترجاع" }); onClose(); }, (e) => toast({ tone: "error", title: "تعذر", description: err(e) }));
  return (
    <Dialog open onClose={onClose} title={`رجوع ${dataOf<CustodyData>(row).item} من ${row.name}`} footer={<Button onClick={save}>تم الاستلام</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <MemberSelect hrx={hrx} label="استلمها" value={to} onChange={setTo} />
        <Input label="تاريخ الرجوع" type="date" dir="ltr" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
    </Dialog>
  );
}
