/**
 * أدوات جداول الكتالوج (Saqr 2026-12-23): اختيار الأعمدة اللي تظهر (محفوظ على الجهاز)، تعديل مباشر جوه الجدول،
 * وزرّي السابق / التالي في كرت الصنف.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Columns3, PencilLine } from "lucide-react";
import { Button, Dialog, type Column } from "@/ui";

export interface PickCol<T> extends Column<T> {
  /** always shown (selection, code, name) */
  fixed?: boolean;
  /** hidden until the user turns it on */
  off?: boolean;
  /** the cell in direct-edit mode */
  edit?: (row: T) => ReactNode;
}

/** The columns this device chose to see, and the button that chooses them. */
export function useColumnPicker<T>(storeKey: string, cols: PickCol<T>[], editing: boolean): { columns: Column<T>[]; picker: ReactNode } {
  const k = `westeros.cols.${storeKey}`;
  const [hidden, setHidden] = useState<Set<string>>(() => {
    try {
      const v = localStorage.getItem(k);
      if (v) return new Set(JSON.parse(v) as string[]);
    } catch { /* private mode */ }
    return new Set(cols.filter((c) => c.off).map((c) => c.key));
  });
  useEffect(() => { try { localStorage.setItem(k, JSON.stringify([...hidden])); } catch { /* private mode */ } }, [k, hidden]);
  const [open, setOpenRaw] = useState(false);
  // الاختيار بيتطبق لما تسكّر القائمة، مش مع كل ضغطة (Saqr 2027-01-01)
  const [draft, setDraft] = useState<Set<string>>(hidden);
  const setOpen = (v: boolean) => { if (v) setDraft(new Set(hidden)); else setHidden(new Set(draft)); setOpenRaw(v); };
  // على الجوال كل الأعمدة اللي مختارها بتظهر والجدول بيتسحب يمين وشمال (Saqr 2026-12-25: جدول المواد الخام ناقص على الجوال)
  const columns = cols.filter((c) => c.fixed || !hidden.has(c.key)).map((c) => ({ ...c, ...(editing && c.edit ? { cell: c.edit } : {}), hideOnMobile: false, className: `${c.className ?? ""} max-md:whitespace-nowrap` }));
  const choosable = cols.filter((c) => !c.fixed);
  const picker = (
    <>
      <Button variant="secondary" icon={<Columns3 />} onClick={() => setOpen(true)}>الأعمدة</Button>
      {open ? (
        <Dialog open onClose={() => setOpen(false)} size="sm" title="الأعمدة اللي تظهر" description="اختيارك بيتحفظ على الجهاز ده"
          footer={<div className="flex w-full justify-between gap-2">
            <Button variant="ghost" onClick={() => setDraft(new Set())}>إظهار الكل</Button>
            <Button onClick={() => setOpen(false)}>تمام</Button>
          </div>}>
          <div className="grid gap-1">
            {choosable.map((c) => (
              <label key={c.key} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-[14px] hover:bg-surface-2">
                <input type="checkbox" className="size-4 accent-[var(--color-brand,#F8BB18)]" checked={!draft.has(c.key)}
                  onChange={(e) => setDraft((h) => { const n = new Set(h); if (e.target.checked) n.delete(c.key); else n.add(c.key); return n; })} />
                {c.header}
              </label>
            ))}
          </div>
        </Dialog>
      ) : null}
    </>
  );
  return { columns, picker };
}

/** The «تعديل مباشر» switch button. */
export function EditModeButton({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return <Button variant={on ? "primary" : "secondary"} icon={<PencilLine />} onClick={() => onChange(!on)}>{on ? "خلصت التعديل" : "تعديل مباشر"}</Button>;
}

const box = "h-8 w-full min-w-[96px] rounded-md border border-line bg-surface px-2 text-[13px] text-ink focus:border-primary focus:outline-none";
const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

/** A text or number cell that saves when it loses focus (or on Enter) and only if it changed. */
export function CellInput({ value, onSave, type = "text", dir, min }: { value: string | number | null | undefined; onSave: (v: string) => unknown; type?: "text" | "number" | "date"; dir?: "ltr" | "rtl"; min?: number }) {
  const shown = value == null ? "" : String(value);
  const [v, setV] = useState(shown);
  useEffect(() => setV(shown), [shown]);
  const commit = () => { if (v !== shown) void onSave(v); };
  return (
    <input className={`${box}${type !== "text" ? " num" : ""}`} type={type} dir={dir ?? (type === "text" ? undefined : "ltr")} min={min} step={type === "number" ? "any" : undefined} value={v}
      onClick={stop} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setV(shown); }} />
  );
}

export function CellSelect({ value, options, onSave }: { value: string; options: { value: string; label: string }[]; onSave: (v: string) => unknown }) {
  const opts = options.some((o) => o.value === value) ? options : [{ value, label: value || "—" }, ...options];
  return (
    <select className={box} value={value} onClick={stop} onChange={(e) => { if (e.target.value !== value) void onSave(e.target.value); }}>
      {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/** السابق / التالي in an item card: walks the list the table shows right now. */
export function PrevNext<T>({ list, current, idOf, onGo }: { list: T[]; current: T | null; idOf: (r: T) => string; onGo: (r: T) => void }) {
  if (!current) return null;
  const at = list.findIndex((r) => idOf(r) === idOf(current));
  if (at < 0 || list.length < 2) return null;
  return (
    <div className="flex items-center gap-1.5">
      <Button variant="secondary" size="sm" icon={<ChevronRight className="ltr:rotate-180" />} disabled={at === 0} onClick={() => onGo(list[at - 1])}>السابق</Button>
      <span className="num px-1 text-[12.5px] text-muted" dir="ltr">{at + 1} / {list.length}</span>
      <Button variant="secondary" size="sm" disabled={at === list.length - 1} onClick={() => onGo(list[at + 1])}>التالي<ChevronLeft className="size-4 ltr:rotate-180" /></Button>
    </div>
  );
}

/**
 * اختيار الأعمدة بيتطبق لما تسكّر القائمة (Saqr 2027-01-01): the checks live in a draft, and when this list unmounts
 * (the menu or panel closes) the keys whose state changed go to onCommit in one call.
 */
export function DraftChecks({ items, isOn, onCommit, render }: {
  items: { key: string; label: ReactNode }[]; isOn: (key: string) => boolean; onCommit: (changed: string[]) => void;
  render: (it: { key: string; label: ReactNode }, on: boolean, flip: () => void) => ReactNode;
}) {
  const [draft, setDraft] = useState<Record<string, boolean>>(() => Object.fromEntries(items.map((i) => [i.key, isOn(i.key)])));
  const latest = useRef({ draft, isOn, onCommit, items });
  latest.current = { draft, isOn, onCommit, items };
  useEffect(() => () => {
    const { draft: d, isOn: was, onCommit: c, items: its } = latest.current;
    const changed = its.filter((i) => i.key in d && d[i.key] !== was(i.key)).map((i) => i.key);
    if (changed.length) c(changed);
  }, []);
  return <>{items.map((i) => render(i, draft[i.key] ?? isOn(i.key), () => setDraft((x) => ({ ...x, [i.key]: !(x[i.key] ?? isOn(i.key)) }))))}</>;
}
