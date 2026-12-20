/**
 * اختيار الفئات والأصناف للعرض (Saqr 2026-12-20): من غير تكرار (نفس الاسم في أكتر من فرع = سطر واحد بيختار كل نسخه)،
 * بحث بالاسم، فئة كاملة بعلامة واحدة أو افتحها واختار أصناف منها، واللي اتختار ظاهر فوق وتقدر تشيله.
 */
import { useMemo, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import type { MenuCategory, MenuItem } from "@/data/types";
import { cn } from "@/lib/cn";
import { Input } from "@/ui";

type Target = { itemIds: string[]; categoryIds: string[] };
const norm = (t: string) => t.trim().replace(/\s+/g, " ").toLowerCase();

interface Group { key: string; name: string; ids: string[] }

/** one row per name: ids of every copy (branch menus) */
function dedupe<T extends { id: string; name: { ar: string } }>(rows: T[]): Group[] {
  const by = new Map<string, Group>();
  for (const r of rows) {
    const k = norm(r.name.ar);
    if (!k) continue;
    const g = by.get(k);
    if (g) g.ids.push(r.id);
    else by.set(k, { key: k, name: r.name.ar.trim(), ids: [r.id] });
  }
  return [...by.values()];
}

export function TargetPicker({ cats, items, value, onChange }: { cats: MenuCategory[]; items: MenuItem[]; value: Target; onChange: (t: Target) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const catGroups = useMemo(() => dedupe(cats), [cats]);
  const catKeyOf = useMemo(() => new Map(cats.map((c) => [c.id, norm(c.name.ar)])), [cats]);
  // items under each category name, deduped by item name
  const itemsOf = useMemo(() => {
    const m = new Map<string, Group[]>();
    for (const g of catGroups) m.set(g.key, dedupe(items.filter((i) => catKeyOf.get(i.categoryId) === g.key)));
    return m;
  }, [catGroups, items, catKeyOf]);
  const allItems = useMemo(() => dedupe(items), [items]);
  const catSet = new Set(value.categoryIds);
  const itemSet = new Set(value.itemIds);
  const on = (g: Group, set: Set<string>) => g.ids.some((id) => set.has(id));
  const flip = (g: Group, field: keyof Target) => {
    const cur = value[field];
    const has = g.ids.some((id) => cur.includes(id));
    onChange({ ...value, [field]: has ? cur.filter((id) => !g.ids.includes(id)) : [...cur, ...g.ids.filter((id) => !cur.includes(id))] });
  };
  const term = norm(q);
  const hits = term ? allItems.filter((g) => g.key.includes(term)) : [];
  const catHits = term ? catGroups.filter((g) => g.key.includes(term)) : [];
  const pickedCats = catGroups.filter((g) => on(g, catSet));
  const pickedItems = allItems.filter((g) => on(g, itemSet));
  const box = (checked: boolean) => (
    <span className={cn("grid size-5 shrink-0 place-items-center rounded-md border-2 text-[11px] font-black", checked ? "border-primary bg-primary text-white" : "border-line-strong")}>{checked ? "✓" : ""}</span>
  );
  const row = (g: Group, field: keyof Target, sub?: string) => (
    <button key={`${field}:${g.key}`} type="button" onClick={() => flip(g, field)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-[13.5px] hover:bg-surface-2">
      {box(on(g, field === "categoryIds" ? catSet : itemSet))}
      <span className="min-w-0 flex-1 break-words">{g.name}{sub ? <span className="text-[12px] text-muted"> · {sub}</span> : null}</span>
    </button>
  );
  return (
    <div className="grid gap-2">
      {pickedCats.length || pickedItems.length ? (
        <div className="flex flex-wrap gap-1.5">
          {pickedCats.map((g) => (
            <button key={`c${g.key}`} type="button" onClick={() => flip(g, "categoryIds")} className="inline-flex h-8 items-center gap-1 rounded-full border border-primary bg-primary-soft px-2.5 text-[12.5px] font-semibold text-primary">
              فئة: {g.name}<X className="size-3.5" />
            </button>
          ))}
          {pickedItems.map((g) => (
            <button key={`i${g.key}`} type="button" onClick={() => flip(g, "itemIds")} className="inline-flex h-8 items-center gap-1 rounded-full border border-primary bg-primary-soft px-2.5 text-[12.5px] font-semibold text-primary">
              {g.name}<X className="size-3.5" />
            </button>
          ))}
        </div>
      ) : null}
      <Input icon={<Search />} placeholder="دوّر على فئة أو صنف" value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث" />
      <div className="max-h-72 overflow-y-auto rounded-xl border border-line p-1 thin-scrollbar">
        {term ? (
          catHits.length || hits.length ? (
            <>
              {catHits.map((g) => row(g, "categoryIds", "الفئة كلها"))}
              {hits.map((g) => {
                const c = items.find((i) => i.id === g.ids[0]);
                return row(g, "itemIds", c ? cats.find((x) => x.id === c.categoryId)?.name.ar : undefined);
              })}
            </>
          ) : <p className="px-2 py-3 text-center text-[13px] text-muted">مفيش نتايج</p>
        ) : (
          catGroups.map((g) => {
            const list = itemsOf.get(g.key) ?? [];
            const n = list.filter((x) => on(x, itemSet)).length;
            const isOpen = open === g.key;
            return (
              <div key={g.key} className="border-b border-line/60 last:border-0">
                <div className="flex items-center gap-1">
                  <div className="min-w-0 flex-1">{row(g, "categoryIds", `${list.length} صنف${n ? ` · ${n} مختار` : ""}`)}</div>
                  {list.length ? (
                    <button type="button" aria-label="الأصناف" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : g.key)} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-2">
                      <ChevronDown className={cn("size-4 transition-transform", isOpen && "rotate-180")} />
                    </button>
                  ) : null}
                </div>
                {isOpen ? <div className="ms-6 pb-1">{list.map((x) => row(x, "itemIds"))}</div> : null}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
