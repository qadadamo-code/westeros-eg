/**
 * قائمة الموظفين كجدول (Saqr 2026-12-17): المعلومات الأساسية (رقم الموظف، مكان العمل، الراتب الأساسي، النقاط) وكل بيانات
 * الموظف، مع اختيار الأعمدة المعروضة (بيتحفظ على الجهاز) وتعديل مباشر في الخانة.
 */
import { DraftChecks } from "../catalog/tableTools";
import { fmtCode } from "@/lib/codes";
import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Columns3, ExternalLink } from "lucide-react";
import { useDb } from "@/data/hooks";
import type { Membership } from "@/data/types";
import { cn } from "@/lib/cn";
import { Badge, Popover, useToast } from "@/ui";
import { employeeOf, saveEmployee } from "../finance/payroll";
import { fromText, toText } from "../finance/ui";
import { EMP_STATUS } from "./model";
import { saveFile } from "./ops";
import { fingerNo, NATIONS, nationName } from "./nations";
import { usePoints } from "./usePoints";
import { decodeEgId } from "./egId";
import type { Hrx } from "./useHrx";
import { dmy, err, money } from "./ui";

type Kind = "text" | "num" | "date" | "select";
interface Col {
  id: string; label: string; def?: boolean; kind?: Kind; ltr?: boolean;
  /** shown value */ show: (m: Membership) => ReactNode;
  /** raw value for editing; no edit when missing */ raw?: (m: Membership) => string;
  options?: () => { value: string; label: string }[];
  save?: (m: Membership, v: string) => Promise<void>;
}

const KEY = "westeros.empCols";
const readCols = (): string[] | null => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null"); return Array.isArray(v) ? v : null; } catch { return null; } };

export function EmployeesTable({ hrx, rows, canEdit }: { hrx: Hrx; rows: Membership[]; canEdit: boolean }) {
  const db = useDb();
  const nav = useNavigate();
  const { toast } = useToast();
  const seeSalary = hrx.may("hr.salary") || hrx.staff?.role === "owner";
  const month = hrx.today.slice(0, 7);
  const pts = usePoints(hrx, month);
  const ptsBy = useMemo(() => new Map(pts.rows.map((r) => [r.memberId, r.m.total])), [pts.rows]);
  const prof = (m: Membership) => hrx.profileBy.get(m.id);
  const putProfile = async (m: Membership, patch: Record<string, unknown>) => {
    const p = prof(m);
    if (!p) throw new Error("افتح ملف الموظف واحفظه الأول");
    await db.update("staffProfiles", p.id, patch);
  };
  const fin = (m: Membership) => hrx.finById.get(hrx.fileOfMember(m.id).finEmployeeId ?? "");
  const cols: Col[] = [
    { id: "no", label: "رقم الموظف", def: true, ltr: true, show: (m) => fmtCode("staff", hrx.fileOfMember(m.id).employeeNo) || "—" },
    { id: "branch", label: "مكان العمل", def: true, kind: "select", show: (m) => hrx.workplace(m), raw: (m) => m.branchIds[0] ?? "",
      options: () => [{ value: "", label: "كل الفروع" }, ...hrx.branches.map((b) => ({ value: b.id, label: b.name.ar }))],
      save: async (m, v) => { await db.update("memberships", m.id, { branchIds: v ? [v] : [] }); } },
    ...(seeSalary ? [{ id: "salary", label: "الراتب الأساسي", def: true, kind: "num" as Kind, ltr: true,
      show: (m: Membership) => { const f = fin(m); return f ? money(hrx, employeeOf(f).salary) : <span className="text-muted">مش مربوط</span>; },
      raw: (m: Membership) => { const f = fin(m); return f ? toText(employeeOf(f).salary) : ""; },
      save: async (m: Membership, v: string) => {
        const f = fin(m);
        if (!f) throw new Error("اربط الموظف بموظف الرواتب من ملفه الأول");
        const { accountId: _a, ...rest } = employeeOf(f); void _a;
        await saveEmployee(db, f, { name: f.name, branchId: f.branchId ?? null, active: f.status === "active", data: { ...rest, salary: fromText(v) } });
      } }] : []),
    { id: "points", label: "نقاط الشهر", def: true, ltr: true, show: (m) => ptsBy.get(m.id) ?? "—" },
    { id: "job", label: "الوظيفة", def: true, show: (m) => hrx.jobOf(m.id)?.name ?? prof(m)?.position.ar ?? "—" },
    { id: "dept", label: "القسم", show: (m) => hrx.deptOf(m.id)?.name ?? "—" },
    { id: "phone", label: "الموبايل", def: true, ltr: true, show: (m) => hrx.fileOfMember(m.id).phone || m.phone || "—", raw: (m) => hrx.fileOfMember(m.id).phone || m.phone || "",
      save: async (m, v) => { await saveFile(db, hrx, m.id, { phone: v.trim() }); } },
    { id: "nid", label: "الرقم القومي / الجواز", ltr: true, show: (m) => prof(m)?.nationalId || hrx.fileOfMember(m.id).passportNo || "—", raw: (m) => prof(m)?.nationalId || hrx.fileOfMember(m.id).passportNo || "",
      save: async (m, v) => { const d = decodeEgId(v); await putProfile(m, { nationalId: v.trim() || null, ...(d ? { birthDate: d.birthDate } : {}) }); } },
    { id: "nat", label: "الجنسية", kind: "select", show: (m) => nationName(prof(m)?.nationality), raw: (m) => prof(m)?.nationality ?? "EG",
      options: () => NATIONS.map((n) => ({ value: n.code, label: n.name })), save: (m, v) => putProfile(m, { nationality: v }) },
    { id: "birth", label: "تاريخ الميلاد", kind: "date", ltr: true, show: (m) => (prof(m)?.birthDate ? dmy(prof(m)!.birthDate!) : "—"), raw: (m) => prof(m)?.birthDate ?? "", save: (m, v) => putProfile(m, { birthDate: v || null }) },
    { id: "hire", label: "تاريخ التعيين", kind: "date", ltr: true, show: (m) => (prof(m)?.hireDate ? dmy(prof(m)!.hireDate!) : "—"), raw: (m) => prof(m)?.hireDate ?? "", save: (m, v) => putProfile(m, { hireDate: v || null }) },
    { id: "finger", label: "رقم البصمة", ltr: true, show: (m) => fingerNo(prof(m)?.deviceUserId) || "—", raw: (m) => fingerNo(prof(m)?.deviceUserId), save: (m, v) => putProfile(m, { deviceUserId: fingerNo(v) || null }) },
    { id: "addr", label: "العنوان", show: (m) => prof(m)?.address || "—", raw: (m) => prof(m)?.address ?? "", save: (m, v) => putProfile(m, { address: v.trim() || null }) },
    { id: "gender", label: "الجنس", show: (m) => ({ male: "ذكر", female: "أنثى" } as Record<string, string>)[hrx.fileOfMember(m.id).gender ?? ""] ?? "—" },
    { id: "status", label: "الحالة", show: (m) => { const st = EMP_STATUS[m.active ? hrx.fileOfMember(m.id).empStatus : "ended"]; return <Badge size="sm" tone={st.tone}>{st.label}</Badge>; } },
  ];
  const [shown, setShown] = useState<string[]>(() => readCols() ?? cols.filter((c) => c.def).map((c) => c.id));
  const toggle = (ids: string[]) => {
    const next = cols.map((c) => c.id).filter((x) => shown.includes(x) !== ids.includes(x));
    setShown(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };
  const vis = cols.filter((c) => shown.includes(c.id));
  const [cell, setCell] = useState<{ m: string; c: string; v: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const commit = async () => {
    if (!cell || saving) return;
    const m = rows.find((x) => x.id === cell.m), c = cols.find((x) => x.id === cell.c);
    if (!m || !c?.save || !c.raw) return setCell(null);
    if (c.raw(m) === cell.v) return setCell(null);
    setSaving(true);
    try { await c.save(m, cell.v); toast({ tone: "success", title: "اتحفظ", description: `${c.label} · ${m.name}` }); setCell(null); }
    catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); }
    finally { setSaving(false); }
  };
  const editor = (m: Membership, c: Col) => {
    const common = { autoFocus: true, disabled: saving, "aria-label": c.label, className: "h-9 w-full min-w-28 rounded-lg border border-primary bg-surface px-2 text-[13.5px] outline-none shadow-[var(--sf-glow)]", onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); void commit(); } if (e.key === "Escape") setCell(null); } };
    if (c.kind === "select") return <select {...common} value={cell!.v} onChange={(e) => setCell({ ...cell!, v: e.target.value })} onBlur={() => void commit()}>{c.options!().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
    return <input {...common} type={c.kind === "date" ? "date" : "text"} inputMode={c.kind === "num" ? "decimal" : undefined} dir={c.ltr ? "ltr" : undefined} value={cell!.v} onChange={(e) => setCell({ ...cell!, v: e.target.value })} onBlur={() => void commit()} />;
  };
  return (
    <div className="grid">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <span className="flex-1 text-[12.5px] text-muted">{canEdit ? "دوس على أي خانة تعدّلها مباشرة، Enter للحفظ و Esc للإلغاء. اسم الموظف بيفتح ملفه." : "اسم الموظف بيفتح ملفه."}</span>
        <Popover align="end" width="w-64" trigger={({ props }) => (
          <button type="button" {...props} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line px-3 text-[13px] font-semibold text-ink-2 hover:border-line-strong hover:text-ink"><Columns3 className="size-4" />الأعمدة ({vis.length})</button>
        )}>
          <div className="grid max-h-80 gap-0.5 overflow-y-auto p-1.5">
            <DraftChecks items={cols.map((c) => ({ key: c.id, label: c.label }))} isOn={(k) => shown.includes(k)} onCommit={toggle} render={(c, on, flip) => (
              <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[13.5px] hover:bg-surface-3">
                <input type="checkbox" className="size-4 accent-[var(--sf-primary,currentColor)]" checked={on} onChange={flip} />{c.label}
              </label>
            )} />
          </div>
        </Popover>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-max border-collapse text-[13.5px]">
          <thead>
            <tr className="bg-surface-2 text-start text-[12px] font-semibold text-muted">
              <th className="sticky start-0 z-10 bg-surface-2 px-3 py-2 text-start">الموظف</th>
              {vis.map((c) => <th key={c.id} className="whitespace-nowrap px-3 py-2 text-start">{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id} className="group border-t border-line hover:bg-surface-2/60">
                <td className="sticky start-0 z-10 bg-surface px-3 py-1.5 group-hover:bg-surface-2">
                  <button type="button" onClick={() => nav(`/hr/e/${m.id}`)} className="flex max-w-56 items-center gap-2 text-start font-semibold hover:underline">
                    {prof(m)?.photoUrl ? <img src={prof(m)!.photoUrl!} alt="" className="size-7 shrink-0 rounded-full object-cover" /> : <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-3 text-[12px]">{m.name.slice(0, 1)}</span>}
                    <span className="truncate">{m.name}</span><ExternalLink className="size-3.5 shrink-0 opacity-0 group-hover:opacity-60" />
                  </button>
                </td>
                {vis.map((c) => {
                  const editing = cell?.m === m.id && cell.c === c.id;
                  const can = canEdit && !!c.save && !!c.raw;
                  return (
                    <td key={c.id} className={cn("whitespace-nowrap px-1.5 py-1", c.ltr && "tabular-nums")}>
                      {editing ? editor(m, c) : can ? (
                        <button type="button" onClick={() => setCell({ m: m.id, c: c.id, v: c.raw!(m) })} className="w-full min-w-16 rounded-lg px-1.5 py-1.5 text-start hover:bg-surface-3 hover:ring-1 hover:ring-line" title="اضغط للتعديل">{c.show(m)}</button>
                      ) : <span className="block px-1.5 py-1.5">{c.show(m)}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
