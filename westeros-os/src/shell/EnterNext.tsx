/**
 * انتر = الصنف اللي بعده (صقر 18-12-2026): pressing Enter in a number field of a list or table moves to the same field
 * of the next row (the next item), so quantities are typed one after the other without the mouse. On the last one it just
 * leaves the field (so the value is saved). A field whose own Enter does something (add, search…) calls preventDefault
 * and is left alone; a field inside a <form> keeps the form's own Enter.
 */
import { useEffect } from "react";
import { isNumberField } from "./NumCalc";

const shown = (el: Element) => el.getClientRects().length > 0;
const fieldsIn = (box: Element) => Array.from(box.querySelectorAll("input")).filter((el) => isNumberField(el) && shown(el)) as HTMLInputElement[];

/** the next number field after `el`: in a table the one in the same column of a later row, else the next in order */
export function nextField(el: HTMLInputElement): HTMLInputElement | null | undefined {
  const table = el.closest("table");
  if (table) {
    const td = el.closest("td, th") as HTMLTableCellElement | null;
    const tr = el.closest("tr");
    if (td && tr) {
      const rows = Array.from(table.querySelectorAll("tr"));
      for (const row of rows.slice(rows.indexOf(tr) + 1)) {
        const cell = row.cells[td.cellIndex];
        const hit = cell && fieldsIn(cell)[0];
        if (hit) return hit;
      }
      return null;
    }
    const all = fieldsIn(table);
    return all[all.indexOf(el) + 1] ?? null;
  }
  if (el.closest("form")) return undefined;
  // the nearest box that holds more than one number field is the list
  for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
    const all = fieldsIn(box);
    if (all.length > 1) return all[all.indexOf(el) + 1] ?? null;
    if (box.getAttribute("role") === "dialog") break;
  }
  return undefined;
}

export function EnterNext() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      const el = e.target;
      if (!isNumberField(el as Element)) return;
      const next = nextField(el as HTMLInputElement);
      if (next === undefined) return;
      e.preventDefault();
      if (!next) { (el as HTMLInputElement).blur(); return; }
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: "nearest", behavior: "smooth" });
      try { next.select(); } catch { /* type=number */ }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
