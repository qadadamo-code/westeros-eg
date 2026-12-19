/**
 * ترتيب المستخدمين والموظفين (Saqr 2026-12-15): by seniority (hire date) by default, with other orders
 * and a manual order that management sets once and everyone sees (saved in HR settings).
 */
import { useState } from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { useDb } from "@/data/hooks";
import { Button, Dialog, useToast } from "@/ui";
import { loadRaw, saveRaw } from "@/lib/storage";
import type { Membership } from "@/data/types";
import { saveSettings } from "./ops";
import type { Hrx } from "./useHrx";

export type StaffSort = "seniority" | "newest" | "name" | "code" | "manual";
export const SORTS: { value: StaffSort; label: string }[] = [
  { value: "seniority", label: "الأقدم أولاً" },
  { value: "newest", label: "الأحدث أولاً" },
  { value: "name", label: "بالاسم" },
  { value: "code", label: "بالكود" },
  { value: "manual", label: "ترتيب يدوي" },
];
const KEY = "westeros.staffSort";
/** آخر قايمة موظفين اتفتحت (بترتيبها وفلترها) عشان التالي/السابق في الملف */
export const NAV_KEY = "westeros.empNav";
export function useStaffSort() {
  const [sort, set] = useState<StaffSort>(() => (loadRaw(KEY) as StaffSort | null) ?? "seniority");
  return [sort, (v: StaffSort) => { set(v); saveRaw(KEY, v); }] as const;
}

export interface OrderCtx {
  hireOf: (id: string) => string | null | undefined;
  codeOf: (id: string) => number | string | null | undefined;
  manual: string[];
}

/** the owner first, then by the chosen order; ties by name */
export function orderStaff<T extends Pick<Membership, "id" | "name" | "role" | "createdAt">>(list: T[], sort: StaffSort, c: OrderCtx): T[] {
  const pos = new Map(c.manual.map((id, i) => [id, i]));
  const hire = (m: T) => c.hireOf(m.id) || m.createdAt?.slice(0, 10) || "9999";
  const code = (m: T) => { const v = Number(c.codeOf(m.id)); return Number.isFinite(v) && c.codeOf(m.id) !== "" && c.codeOf(m.id) != null ? v : 1e9; };
  const by = (a: T, b: T): number => {
    switch (sort) {
      case "seniority": return hire(a).localeCompare(hire(b));
      case "newest": return hire(b).localeCompare(hire(a));
      case "code": return code(a) - code(b);
      case "manual": return (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9) || hire(a).localeCompare(hire(b));
      default: return 0;
    }
  };
  return [...list].sort((a, b) => Number(b.role === "owner") - Number(a.role === "owner") || by(a, b) || a.name.localeCompare(b.name, "ar"));
}

/** the manual order editor: arrows on every row, saved for everyone */
export function ReorderDialog({ hrx, people, onClose }: { hrx: Hrx; people: { id: string; name: string; line?: string }[]; onClose: () => void }) {
  const db = useDb();
  const { toast } = useToast();
  const [list, setList] = useState(people);
  const [busy, setBusy] = useState(false);
  const move = (i: number, d: number) => setList((l) => { const j = i + d; if (j < 0 || j >= l.length) return l; const n = [...l]; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const save = async () => {
    setBusy(true);
    try {
      // people outside this list keep their place after the ones ordered here
      const ids = list.map((p) => p.id);
      const rest = (hrx.settings.staffOrder ?? []).filter((id) => !ids.includes(id));
      await saveSettings(db, hrx, { staffOrder: [...ids, ...rest] });
      toast({ tone: "success", title: "اتحفظ الترتيب" });
      onClose();
    } catch (e) {
      toast({ tone: "error", title: "تعذر الحفظ", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} title="رتّب الموظفين" description="حرّك أي اسم بالأسهم. الترتيب ده بيظهر لكل اللي بيختاروا «ترتيب يدوي»."
      footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button loading={busy} onClick={() => void save()}>احفظ الترتيب</Button></>}>
      <ol className="grid max-h-[60vh] gap-1.5 overflow-y-auto">
        {list.map((p, i) => (
          <li key={p.id} className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-2.5 py-2">
            <GripVertical className="size-4 shrink-0 text-faint" aria-hidden />
            <span className="num w-6 shrink-0 text-center text-[12.5px] text-muted">{i + 1}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{p.name}</span>{p.line ? <span className="block truncate text-[12px] text-muted">{p.line}</span> : null}</span>
            <Button size="sm" variant="ghost" icon={<ArrowUp />} aria-label="لفوق" disabled={i === 0} onClick={() => move(i, -1)} />
            <Button size="sm" variant="ghost" icon={<ArrowDown />} aria-label="لتحت" disabled={i === list.length - 1} onClick={() => move(i, 1)} />
          </li>
        ))}
      </ol>
    </Dialog>
  );
}
