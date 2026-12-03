/**
 * الطابعات (Saqr 2026-11-25): printers of the system, the cashier's receipt printer, the kitchen printer switch and
 * the printers of each menu category. A browser cannot pick a printer by itself, so a printer is reached through the
 * device it is connected to: that device is marked "this device is printer X" and prints what is meant for X.
 * Pure, except the per-device mark (localStorage).
 */
import type { KitchenTicketDesign, MfgLists, PrintSetup } from "@/data/types";

export const DEFAULT_KITCHEN: KitchenTicketDesign = { fontSize: 15, header: "طلبية المطبخ", channel: true, table: true, customer: true, modifiers: true, notes: true, time: true, cashier: false };
export const EMPTY_PRINT: PrintSetup = { printers: [], receiptPrinterId: null, kitchenPrint: false, kitchenDefaultPrinterId: null, categoryPrinters: {}, kitchen: DEFAULT_KITCHEN };

/** a branch's printing setup: its own, else the one saved before settings were per branch */
export const printOf = (lists: Pick<MfgLists, "printing" | "printingByBranch"> | null | undefined, branchId?: string | null): PrintSetup => {
  const p = (branchId ? lists?.printingByBranch?.[branchId] : undefined) ?? lists?.printing;
  return { ...EMPTY_PRINT, ...(p ?? {}), kitchen: { ...DEFAULT_KITCHEN, ...(p?.kitchen ?? {}) } };
};

/** a cashier (receipt and pre-check) printer: older printers without a type count as one */
export const isReceipt = (p: { kind?: string }) => !p.kind || p.kind === "receipt";

/** the lists with one branch's printing setup changed */
export const withPrintFor = (lists: MfgLists, branchId: string, p: Partial<PrintSetup>): MfgLists => ({
  ...lists,
  printingByBranch: { ...(lists.printingByBranch ?? {}), [branchId]: { ...printOf(lists, branchId), ...p } },
});

/** the printers a menu category's kitchen lines go to: its own, else the default kitchen printer */
export function printersFor(p: PrintSetup, categoryId: string | null | undefined): string[] {
  const own = (categoryId ? p.categoryPrinters[categoryId] : undefined)?.filter((id) => p.printers.some((x) => x.id === id)) ?? [];
  if (own.length) return own;
  return p.kitchenDefaultPrinterId && p.printers.some((x) => x.id === p.kitchenDefaultPrinterId) ? [p.kitchenDefaultPrinterId] : [];
}

/**
 * the kitchen printers of one line, and the extra option lines it sends elsewhere (Saqr 2026-12-03): an option linked
 * to a menu item (extra fries on a burger) also prints on that item's category printers, as its own line «مع البرجر»;
 * it stays under the burger on the burger's printer too.
 */
export function kitchenRoutes<T extends { id: string; itemId: string; name: { ar: string; en: string }; modifiers: { modifierId: string; name: { ar: string; en: string }; itemId?: string | null }[]; notes?: string | null }>(
  p: PrintSetup,
  catOf: Map<string, string | null | undefined>,
  line: T,
): { pid: string; line: T }[] {
  const own = printersFor(p, catOf.get(line.itemId));
  const out = own.map((pid) => ({ pid, line }));
  line.modifiers.forEach((m, i) => {
    if (!m.itemId) return;
    const extra = printersFor(p, catOf.get(m.itemId)).filter((pid) => !own.includes(pid));
    if (!extra.length) return;
    const parent = line.name.ar || line.name.en;
    const v = { ...line, id: `${line.id}~${i}`, itemId: m.itemId, name: m.name, modifiers: [], notes: `مع ${parent}` } as T;
    for (const pid of extra) out.push({ pid, line: v });
  });
  return out;
}

/** rank of each menu item by its category's place in the menu (for ترتيب حسب الفئة); unknown items go last */
export function categoryRank(items: { id: string; categoryId: string | null }[], cats: { id: string; sort: number }[], order?: string[] | null): Map<string, number> {
  const at = new Map((order ?? []).map((id, i) => [id, i]));
  const big = at.size;
  const pos = new Map([...cats].sort((a, b) => (at.get(a.id) ?? big + a.sort) - (at.get(b.id) ?? big + b.sort)).map((c, i) => [c.id, i]));
  return new Map(items.map((m) => [m.id, m.categoryId ? pos.get(m.categoryId) ?? 9999 : 9999]));
}

const KEY = "westeros.printer.device";
/** which printer this device is connected to (null = none) */
export function devicePrinter(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
export function setDevicePrinter(id: string | null) {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
}
