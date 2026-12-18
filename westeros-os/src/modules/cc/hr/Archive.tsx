/** السجل القديم لكل موظف (قبل السيستم): للعرض بس. الاستيراد من الشيت اتشال (Saqr 2026-12-18: «فك ارتباط النظام بالشيت»). */
import { useState } from "react";
import type { HrDoc } from "@/data/hrDocTypes";
import { Dialog, Table, Tabs } from "@/ui";
import { dataOf } from "./model";
import { archiveTotals, type ArchivePeriod } from "./sheetImport";
import { useHrx, type Hrx } from "./useHrx";
import { dmy } from "./ui";

export type ArchiveData = ArchivePeriod & { importedAt: string; by: string };
const egp = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const canPay = (hrx: Hrx) => hrx.may("hr.salary") || hrx.staff?.role === "owner";

/** سجل فترة واحدة: البيانات، المسحوبات، البصمات، الأيام، الرواتب */
export function ArchiveDialog({ doc, onClose }: { doc: HrDoc | null; onClose: () => void }) {
  const hrx = useHrx();
  const [tab, setTab] = useState<"info" | "adv" | "punch" | "days" | "pay">("info");
  const a = doc ? dataOf<ArchiveData>(doc) : null;
  const pay = canPay(hrx);
  const t = a ? archiveTotals(a) : null;
  const marks = a ? Object.entries(a.marks).sort(([x], [y]) => x.localeCompare(y)) : [];
  return (
    <Dialog open={!!doc} onClose={onClose} size="xl" title={a?.name ?? ""} description={a ? `${a.job} · ${dmy(a.start)} ← ${a.end ? dmy(a.end) : "لحد دلوقتي"} · قبل السيستم` : ""}>
      {a && t ? (
        <div className="grid gap-3 text-sm">
          <Tabs label="السجل" value={tab} onChange={setTab} items={[
            { value: "info", label: "البيانات" }, { value: "adv", label: "المسحوبات والجزاءات", count: a.advances.length },
            { value: "punch", label: "البصمات", count: a.punches.length }, { value: "days", label: "الأيام", count: marks.length }, { value: "pay", label: "الرواتب", count: a.payslips.length },
          ]} />
          {tab === "info" ? (
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
              {([
                ["رقم الموظف", a.empNo], ["رقم البطاقة / الجواز", a.nationalId], ["الجنسية", a.nationality], ["تاريخ الميلاد", a.birth.length === 10 ? dmy(a.birth) : a.birth], ["التليفون", a.phone],
                ["ساعات الدوام", a.hours], ["الراتب", pay ? (a.daily ? `يومية ${egp(a.day)}` : egp(a.salary)) : "••••"], ["اليوم / الساعة / الإضافي", pay ? `${egp(a.day)} / ${egp(a.hour)} / ${egp(a.otHour)}` : "••••"],
                ["بداية الشيفت المسائي", a.eveningStart], ["حد السلف الشهري", pay ? egp(a.advanceLimit) : "••••"], ["إجمالي المسحوبات", pay ? egp(t.advances) : "••••"], ["إجمالي الجزاءات", pay ? egp(t.penalties) : "••••"],
                ["أيام الغياب المتعلمة", String(t.absent)], ["ملاحظات", a.note],
              ] as [string, string][]).map(([k, v]) => <div key={k}><div className="text-xs text-[var(--text-muted)]">{k}</div><div className="font-medium">{v || "—"}</div></div>)}
            </div>
          ) : tab === "adv" ? (
            <Table rows={a.advances.map((x, i) => ({ ...x, i }))} rowKey={(x) => `${x.date}-${x.i}`} empty="مفيش."
              columns={[{ key: "d", header: "التاريخ", cell: (x) => dmy(x.date) }, { key: "a", header: "مسحوبات", align: "end", cell: (x) => (x.amount ? (pay ? egp(x.amount) : "••••") : "") },
                { key: "p", header: "جزاء", align: "end", cell: (x) => (x.penalty ? (pay ? egp(x.penalty) : "••••") : "") }, { key: "n", header: "ملاحظات", cell: (x) => x.note }]} />
          ) : tab === "punch" ? (
            <Table rows={a.punches} rowKey={(x) => x.date} empty="مفيش بصمات في السجل القديم."
              columns={[{ key: "d", header: "اليوم", cell: (x) => dmy(x.date) }, { key: "i", header: "حضور", cell: (x) => x.in || (x.mark === "غ" ? "غياب" : "—") }, { key: "o", header: "انصراف", cell: (x) => x.out || "—" },
                { key: "h", header: "ساعات", cell: (x) => x.hours }, { key: "l", header: "تأخير", cell: (x) => (x.late && x.late !== "0:00" ? x.late : "") },
                { key: "w", header: "اليومية", align: "end", hideOnMobile: true, cell: (x) => (pay ? egp(x.wage) : "••••") }, { key: "m", header: "", cell: (x) => x.mark }]} />
          ) : tab === "days" ? (
            <Table rows={marks} rowKey={([d]) => d} empty="مفيش علامات."
              columns={[{ key: "d", header: "اليوم", cell: ([d]) => dmy(d) }, { key: "m", header: "العلامة", cell: ([, m]) => <span className="font-semibold">{m}</span> }]} />
          ) : (
            pay ? a.payslips.length ? a.payslips.map((s) => (
              <div key={s.month} className="rounded-lg border border-[var(--border)] p-3">
                <div className="mb-2 font-semibold">راتب {s.month}</div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">{s.cells.map(([k, v]) => <div key={k}><span className="text-xs text-[var(--text-muted)]">{k}: </span>{v}</div>)}</div>
              </div>
            )) : <p className="text-[var(--text-muted)]">مفيش قسائم في السجل القديم.</p> : <p>••••</p>
          )}
        </div>
      ) : null}
    </Dialog>
  );
}
