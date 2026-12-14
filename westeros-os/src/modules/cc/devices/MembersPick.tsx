/**
 * اختيار الموظفين (Saqr 2026-12-14): بحث، اختار الكل / شيل الكل، المختارين فوق، والباقي متقسم حسب الدور في مربع بيتمرر،
 * بدل سحابة أسماء طويلة.
 */
import { useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";
import { ROLE_LABEL } from "@/auth/roles";
import type { Membership } from "@/data/types";

export function MembersPick({ members, value, onChange, disabled }: { members: Pick<Membership, "id" | "name" | "role">[]; value: string[]; onChange: (ids: string[]) => void; disabled?: boolean }) {
  const [q, setQ] = useState("");
  const on = new Set(value);
  const shown = useMemo(() => {
    const t = q.trim();
    return members.filter((m) => !t || m.name.includes(t)).sort((a, b) => a.name.localeCompare(b.name, "ar"));
  }, [members, q]);
  const groups = useMemo(() => {
    const g = new Map<string, typeof shown>();
    for (const m of shown) { const k = ROLE_LABEL[m.role]?.ar ?? String(m.role); g.set(k, [...(g.get(k) ?? []), m]); }
    return [...g].sort((a, b) => a[0].localeCompare(b[0], "ar"));
  }, [shown]);
  const flip = (id: string) => onChange(on.has(id) ? value.filter((x) => x !== id) : [...value, id]);
  const picked = members.filter((m) => on.has(m.id));
  return (
    <div className="grid gap-2 rounded-xl border border-line bg-surface p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-surface-2 px-2.5">
          <Search className="size-4 shrink-0 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="دور على موظف…" className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none" />
          {q ? <button type="button" aria-label="امسح البحث" onClick={() => setQ("")}><X className="size-3.5 text-muted" /></button> : null}
        </label>
        <span className="text-[12.5px] text-muted"><b className="num text-ink">{picked.length}</b> من <span className="num">{members.length}</span></span>
        <button type="button" disabled={disabled} className="h-9 rounded-lg border border-line px-2.5 text-[12.5px] font-semibold hover:bg-surface-2" onClick={() => onChange([...new Set([...value, ...shown.map((m) => m.id)])])}>اختار الكل</button>
        <button type="button" disabled={disabled || !value.length} className="h-9 rounded-lg border border-line px-2.5 text-[12.5px] font-semibold text-muted hover:bg-surface-2 disabled:opacity-50" onClick={() => onChange(q ? value.filter((id) => !shown.some((m) => m.id === id)) : [])}>شيل الكل</button>
      </div>
      {picked.length ? (
        <div className="flex flex-wrap gap-1.5">
          {picked.map((m) => (
            <button key={m.id} type="button" disabled={disabled} onClick={() => flip(m.id)} className="inline-flex items-center gap-1 rounded-full border border-brass bg-brass/15 px-2.5 py-1 text-[12.5px] font-semibold text-brass-text">
              {m.name}<X className="size-3" />
            </button>
          ))}
        </div>
      ) : null}
      <div className="max-h-64 overflow-y-auto thin-scrollbar rounded-lg bg-surface-2 p-1.5">
        {groups.length ? groups.map(([g, ms]) => (
          <div key={g} className="mb-1.5 last:mb-0">
            <div className="px-1.5 pb-1 pt-0.5 text-[11.5px] font-semibold text-muted">{g} · <span className="num">{ms.length}</span></div>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {ms.map((m) => {
                const sel = on.has(m.id);
                return (
                  <button key={m.id} type="button" disabled={disabled} aria-pressed={sel} onClick={() => flip(m.id)}
                    className={`flex h-9 items-center gap-2 rounded-lg border px-2 text-start text-[13px] transition ${sel ? "border-brass bg-brass/10 font-semibold" : "border-transparent bg-surface hover:border-line"}`}>
                    <span className={`grid size-[18px] shrink-0 place-items-center rounded border ${sel ? "border-brass bg-brass text-white" : "border-line"}`}>{sel ? <Check className="size-3" /> : null}</span>
                    <span className="truncate">{m.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )) : <p className="py-4 text-center text-[13px] text-muted">مفيش موظف بالاسم ده</p>}
      </div>
    </div>
  );
}
