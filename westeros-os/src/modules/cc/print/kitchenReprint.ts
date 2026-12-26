/**
 * نسخة مكررة للمطبخ (Saqr 2026-12-20): الكاشير يطبع طلبية المطبخ تاني في أي وقت، حتى لو الفاتورة مقفولة (الورقة اتلفت
 * أو ضاعت)، وعليها «نسخة مكررة» عشان المطبخ ما يحضرش الطلب مرتين. بصلاحية pos.kitchenCopy في الأدوار.
 * ما بتغيرش أي حاجة في الطلب (لا وقت الإرسال ولا شاشة المطبخ): بتطبع بس.
 */
import { kitchenNote } from "@/modules/kitchen/kds";
import type { Db } from "@/data/hooks";
import type { Order, PrintSetup } from "@/data/types";
import { lineOf } from "./alerts";
import type { KitchenTicketData } from "./KitchenTicket";
import { categoryRank, kitchenRoutes } from "./setup";
import { queuePrint } from "./station";

/** the kitchen copy can print here: kitchen tickets go through the print station */
export const kitchenCopyOn = (setup: PrintSetup) => !!setup.stationOn && !!setup.kitchenPrint && setup.printers.some((p) => !!p.ip);

/** prints a «نسخة مكررة» of every kitchen ticket of these orders; returns how many tickets went to the printers */
export async function reprintKitchen(db: Db, setup: PrintSetup, orders: Order[], chName: (o: Order) => string | null, by: string | null): Promise<number> {
  let n = 0;
  for (const o of orders) {
    const all = (await db.list("orderItems", { where: { orderId: o.id } })).filter((i) => i.firedAt && i.status !== "void" && i.status !== "new");
    if (!all.length) continue;
    const ids = [...new Set(all.flatMap((i) => [i.itemId, ...i.modifiers.map((m) => m.itemId).filter((x): x is string => !!x)]))];
    const menu = await db.list("menuItems", { where: { id: ids } });
    const catOf = new Map(menu.map((m) => [m.id, m.categoryId]));
    const sortBy = setup.kitchenSort === "category" || setup.kitchenSort === "custom";
    const rank = sortBy ? categoryRank(menu, await db.list("menuCategories"), setup.kitchenSort === "custom" ? setup.kitchenCatOrder : null) : null;
    const byPrinter = new Map<string, typeof all>();
    for (const i of all) for (const { pid, line } of kitchenRoutes(setup, catOf, i)) byPrinter.set(pid, [...(byPrinter.get(pid) ?? []), line]);
    if (!byPrinter.size) continue;
    const [tbls, customer, waiter] = await Promise.all([
      Promise.all(o.tableIds.map((t) => db.get("tables", t).catch(() => null))),
      o.customerId ? db.get("customers", o.customerId).catch(() => null) : null,
      o.waiterId ? db.get("memberships", o.waiterId).catch(() => null) : null,
    ]);
    const sentAt = all.reduce((a, i) => (i.firedAt! < a ? i.firedAt! : a), all[0].firedAt!);
    for (const [pid, unsorted] of byPrinter) {
      const p = setup.printers.find((x) => x.id === pid);
      if (!p?.ip) continue;
      const lines = rank ? [...unsorted].sort((a, b) => (rank.get(a.itemId) ?? 9999) - (rank.get(b.itemId) ?? 9999)) : unsorted;
      const data: KitchenTicketData = {
        number: o.number ?? "—",
        channel: chName(o),
        at: new Date().toISOString(),
        printer: p.name,
        note: kitchenNote(o.note) || null,
        appCode: o.externalRef ?? null,
        lines: lines.map(lineOf),
        alert: { kind: "dup", sentAt },
        pager: o.pager ?? null,
        table: o.tableIds.length ? tbls.map((t) => t?.label ?? "?").join("+") : null,
        customer: customer?.name ?? null,
        cashier: waiter?.name ?? null,
      };
      await queuePrint(db, { printer: p, kind: "kitchen", payload: { ...data, orderId: o.id, itemIds: [...new Set(lines.map((l) => l.id.split("~")[0]))] } as unknown as Record<string, unknown> }, by, setup);
      n++;
    }
    await db.audit("order.kitchenCopy", "orders", o.id, { tickets: byPrinter.size }).catch(() => undefined);
  }
  return n;
}
