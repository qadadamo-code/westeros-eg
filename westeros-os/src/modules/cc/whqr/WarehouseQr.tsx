/**
 * شاشة المخزن من الـ QR (Saqr 2026-12-22): بتفتح لما حد يمسح كرت المخزن، بعد الدخول بالرقم السري.
 * الحرارة (store.qrTemp، صورة إجبارية لو برا المسموح)، المحتويات (store.qrContents)، جرد أعمى (store.qrCount).
 */
import { fmtCode, itemCode } from "@/lib/codes";
import { useMemo, useState } from "react";
import { Boxes, Camera, ClipboardCheck, Home, Lock, Thermometer } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { useSession } from "@/auth/session";
import { useLive } from "@/data/hooks";
import type { StorageLocation } from "@/data/types";
import { Badge, Button, Card, EmptyState, Segmented, Spinner, useToast } from "@/ui";
import { fmtAt, lineUnit, num, storeTypeName, toLine } from "../lib";
import { memberCan } from "../perms";
import { CountDialog } from "../stores/Counts";
import { hmCairo, RecordDialog } from "../stores/Temps";
import { coldKind, DEFAULT_RANGE, rangeText, TEMP_TASK, tempState } from "../stores/temps";
import { useCc } from "../useCc";

type Tab = "temp" | "items" | "count";
const deg = (t: number) => `${t > 0 ? "+" : ""}${t}°`;

export default function WarehouseQr() {
  const { id = "" } = useParams();
  const cc = useCc();
  const nav = useNavigate();
  const { staff } = useSession();
  const loc = cc.warehouses.find((l) => l.id === id) ?? cc.locations.find((l) => l.id === id);
  const kind = loc ? coldKind(loc) : null;
  const can = {
    temp: !!kind && memberCan(staff, cc.lists, "store.qrTemp"),
    items: memberCan(staff, cc.lists, "store.qrContents"),
    count: memberCan(staff, cc.lists, "store.qrCount"),
  };
  const tabs = (["temp", "items", "count"] as Tab[]).filter((t) => can[t]);
  const [tab, setTab] = useState<Tab | null>(null);
  const cur = tab && tabs.includes(tab) ? tab : tabs[0];
  if (!loc) {
    if (!cc.warehouses.length) return <div className="grid min-h-dvh place-items-center"><Spinner /></div>;
    return <Shell onHome={() => nav("/")}><EmptyState icon={<Boxes />} title="المخزن ده مش موجود" body="يمكن اتمسح أو الكرت قديم. اطبع كرت جديد من المخازن." /></Shell>;
  }
  const range = kind ? cc.lists.tempRanges?.[loc.id] ?? DEFAULT_RANGE[kind] : null;
  return (
    <Shell onHome={() => nav("/")}>
      <div className="grid gap-1 rounded-3xl bg-[#121212] p-5 text-white shadow-lg">
        <span className="text-[12.5px] text-white/60"><span className="num" dir="ltr">{fmtCode("warehouse", loc.code)}</span> · {cc.branchName(loc.branchId)}</span>
        <h1 className="text-[22px] font-extrabold leading-tight">{loc.name.ar}</h1>
        <div className="mt-1 flex flex-wrap gap-1.5">
          <Badge tone="brass">{storeTypeName(loc.type)}</Badge>
          {range ? <Badge tone="info">{rangeText(range)}</Badge> : null}
        </div>
      </div>
      {!tabs.length ? (
        <Card><div className="p-5"><EmptyState icon={<Lock />} title="مالكش صلاحية على المخزن ده" body="اطلب من الإدارة تفتحلك صلاحية «كرت المخزن (QR)» في الأدوار." /></div></Card>
      ) : (
        <>
          {tabs.length > 1 ? (
            <Segmented<Tab> label="شاشة المخزن" block value={cur!} onChange={setTab}
              options={tabs.map((t) => (t === "temp" ? { value: t, label: "الحرارة", icon: <Thermometer /> } : t === "items" ? { value: t, label: "المحتويات", icon: <Boxes /> } : { value: t, label: "جرد أعمى", icon: <ClipboardCheck /> }))} />
          ) : null}
          {cur === "temp" && kind && range ? <TempTab loc={loc} kind={kind} range={range} /> : null}
          {cur === "items" ? <ItemsTab loc={loc} /> : null}
          {cur === "count" ? <CountTab loc={loc} /> : null}
        </>
      )}
    </Shell>
  );
}

function Shell({ children, onHome }: { children: React.ReactNode; onHome: () => void }) {
  return (
    <div className="mx-auto grid min-h-dvh w-full max-w-xl content-start gap-4 px-4 py-5">
      <div className="flex justify-end"><Button variant="ghost" size="sm" icon={<Home />} onClick={onHome}>الرئيسية</Button></div>
      {children}
    </div>
  );
}

function TempTab({ loc, kind, range }: { loc: StorageLocation; kind: "fridge" | "freezer"; range: { min: number; max: number } }) {
  const [rec, setRec] = useState(false);
  const log = useLive("staffTaskLog", { where: { taskId: `${TEMP_TASK}${loc.id}` }, orderBy: [{ field: "doneAt", dir: "desc" }], limit: 12 }).data;
  return (
    <Card>
      <div className="grid gap-4 p-4">
        <Button size="lg" icon={<Thermometer />} onClick={() => setRec(true)}>سجّل الحرارة دلوقتي</Button>
        <div className="grid gap-1.5">
          <h3 className="text-[14px] font-bold text-ink-2">آخر القرايات</h3>
          {!log.length ? <p className="text-[13px] text-muted">لسه مفيش قرايات للمخزن ده.</p> : log.map((r) => {
            const t = Number(r.title);
            const st = Number.isFinite(t) ? tempState(t, range) : "ok";
            return (
              <div key={r.id} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2 text-[13.5px]">
                <span className="num text-muted">{fmtAt(r.doneAt)}</span>
                <span className="flex items-center gap-2">{(r as { photo?: string }).photo ? <Camera className="size-4 text-muted" aria-label="فيه صورة" /> : null}<b dir="ltr" className={st === "ok" ? "num text-ok" : "num text-danger"}>{Number.isFinite(t) ? deg(t) : r.title}</b></span>
              </div>
            );
          })}
        </div>
      </div>
      {rec ? <RecordDialog l={loc} range={range} kind={kind} onClose={() => setRec(false)} /> : null}
    </Card>
  );
}

function ItemsTab({ loc }: { loc: StorageLocation }) {
  const cc = useCc();
  const rows = useMemo(
    () => cc.levels.filter((l) => l.locationId === loc.id && l.qty > 0).map((l) => ({ l, it: cc.itemById.get(l.itemId) })).filter((x) => x.it).sort((a, b) => a.it!.name.ar.localeCompare(b.it!.name.ar, "ar")),
    [cc.levels, cc.itemById, loc.id],
  );
  return (
    <Card>
      <div className="grid gap-1.5 p-4">
        <h3 className="text-[14px] font-bold text-ink-2">الأصناف اللي في المخزن <span className="num text-muted">({rows.length})</span></h3>
        {!rows.length ? <p className="text-[13px] text-muted">المخزن فاضي.</p> : rows.map(({ l, it }) => (
          <div key={l.id} className="flex items-center justify-between gap-3 border-t border-line py-2 text-[14px] first-of-type:border-t-0">
            <span className="grid"><b>{it!.name.ar}</b><span className="num text-[12px] text-muted" dir="ltr">{itemCode(it)}</span></span>
            <span className="whitespace-nowrap"><b className="num" dir="ltr">{num(toLine(l.qty, it!))}</b> <span className="text-[12.5px] text-muted">{lineUnit(it!).label}</span></span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function CountTab({ loc }: { loc: StorageLocation }) {
  const cc = useCc();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <div className="grid gap-3 p-4">
        <p className="text-[13.5px] text-ink-3">اعدّ اللي موجود فعلاً في المخزن واكتب الكمية. رصيد السيستم مش بيظهر لك (جرد أعمى)، والفرق بيتسجل للإدارة.</p>
        <Button size="lg" icon={<ClipboardCheck />} onClick={() => setOpen(true)}>ابدأ الجرد الأعمى</Button>
      </div>
      {open ? <CountDialog cc={cc} fixed={loc} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); toast({ tone: "success", title: `اتسجل جرد ${loc.name.ar} · ${hmCairo(new Date().toISOString())}` }); }} /> : null}
    </Card>
  );
}
