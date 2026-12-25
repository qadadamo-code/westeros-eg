/**
 * تفعيل شركة توصيل / تطبيق طلبات (Saqr 2026-12-11): builds or updates what the company needs, then saves it.
 *  - app: sales channel (aggregator kind for «طلبات + توصيل», delivery kind asking the app code for «توريد طلبات بس»),
 *    its prices (level / markup) and the items off it, pay methods «X أونلاين» / «X كاش», accounts مستحقات / عمولة / خصومات.
 *  - fleet: an external delivery provider, «على حساب X» pay method when its drivers settle later, accounts مستحقات / مصروف توصيل.
 * Accounts are never deleted; stopping a company only hides its channel, pay methods and provider.
 */
import type { Db } from "@/data/hooks";
import type { DeliveryMethod, FinSettingsData, PayMethodDef } from "@/data/financeTypes";
import type { MenuItem } from "@/data/types";
import { channelsOf, type SalesChannelDef } from "@/data/channels";
import { uuid } from "@/lib/id";
import { methodsOf, newMethod } from "../finance/delivery";
import { partyAccount } from "../finance/parties";
import { saveSettings, settingsOf } from "../finance/ops";
import { journalContext } from "../finance/journalOps";
import { payMethodsOf } from "../finance/payMethods";
import { GROUPS, groupOf, isGroup, partnerAccountName } from "./chartTidy";
import { collectViaOf, newPartner, partnersOf, partsOf, settlesLater, type Partner } from "./model";
import type { Units } from "@/lib/money";

const today = () => new Date().toISOString().slice(0, 10);

async function account(db: Db, have: string | null | undefined, key: string, linkType: string, p: Partner, name: string, problems: string[]): Promise<string | null> {
  try {
    const j = await journalContext(db);
    if (have && j.byId.has(have)) return have;
    if (!j.accounts.length) return null;
    return (await partyAccount(db, { key, linkType, linkId: p.id, name, kind: key.startsWith("aggregators") ? "customer" : undefined })).id;
  } catch (e) {
    problems.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    return have ?? null;
  }
}

async function groupKey(db: Db, p: Partner): Promise<string> {
  const key = GROUPS[groupOf(p)].key;
  const j = await journalContext(db);
  return j.accounts.some((a) => a.code === j.settings.links[key] && isGroup(a, groupOf(p))) ? key : "aggregators";
}

/** activates (or saves the changes of) a company; returns it with the ids of what was made, and what could not be done */
export async function activatePartner(db: Db, input: Partner, opts: { branches: string[] }): Promise<{ partner: Partner; problems: string[] }> {
  const problems: string[] = [];
  const [finRow] = await db.list("finSettings");
  const fin = settingsOf(finRow);
  const all = partnersOf(fin);
  const before = all.find((x) => x.id === input.id) ?? null;
  const p: Partner = { ...input, name: input.name.trim(), active: true, activatedAt: input.activatedAt ?? new Date().toISOString() };
  // تعديل العمولة بيسري من تاريخه: the old terms are kept for the orders before today
  if (before?.active && p.kind === "app" && ((before.commissionPct ?? 0) !== (p.commissionPct ?? 0) || (before.fixedFee ?? 0) !== (p.fixedFee ?? 0) || (before.commissionVatPct ?? 0) !== (p.commissionVatPct ?? 0)))
    p.history = [...(before.history ?? []), { from: today(), commissionPct: before.commissionPct ?? 0, fixedFee: before.fixedFee ?? 0, commissionVatPct: before.commissionVatPct ?? 0 }];

  // الحسابات
  // تحت «برامج الطلبات» أو «شركات خدمة التوصيل» لما يكونوا موجودين (Saqr 2026-12-25)
  const recKey = await groupKey(db, p);
  p.receivableId = await account(db, p.receivableId, recKey, "partner", p, partnerAccountName(p), problems);
  if (p.kind === "app") {
    p.commissionId = await account(db, p.commissionId, "exp.selling", "partner-commission", p, `عمولة ${p.name}`, problems);
    if (p.discountBearer !== "them") p.discountId = await account(db, p.discountId, "exp.selling", "partner-discount", p, `خصومات ${p.name}`, problems);
  } else {
    p.expenseId = await account(db, p.expenseId, "exp.selling", "partner-delivery", p, `مصروف توصيل ${p.name}`, problems);
  }
  const off = (ids: string[]) => (ids.length ? opts.branches.filter((b) => !ids.includes(b)) : []);

  const finNow = settingsOf((await db.list("finSettings"))[0]);
  let sales = [...payMethodsOf(finNow, "sales")];
  let methods = methodsOf(finNow as never);
  const upsertPay = (id: string | undefined, m: Omit<PayMethodDef, "id">): string => {
    const cur = id ? sales.find((x) => x.id === id) : undefined;
    // طريقة دفع تبع شركة تانية: مالناش دعوة بيها، بنعمل جديدة
    if (cur && (!cur.partnerId || cur.partnerId === p.id)) {
      // اللي إحنا عملناها بتتحدّث كلها؛ الطريقة اللي كانت موجودة قبل الشركة (طلبات القديمة) اسمها وحسابها ونوعها
      // ودرجها زي ما هما، والتفعيل والقنوات والفروع بس (Saqr 2026-12-11 18:25: انستاباي وفودافون اتسمّوا طلبات)
      const ours = cur.partnerId === p.id && !p.migrated;
      const keep = ours ? {} : { name: cur.name, base: cur.base, accountId: cur.accountId, defaultFor: cur.defaultFor, openDrawer: cur.openDrawer, channelIds: [...new Set([...(cur.channelIds ?? []), ...(m.channelIds ?? [])])] };
      sales = sales.map((x) => (x.id === cur.id ? { ...x, ...m, ...keep } : x));
      return cur.id;
    }
    const nid = uuid();
    sales = [...sales, { id: nid, ...m }];
    return nid;
  };

  if (p.kind === "app") {
    // قناة البيع
    const [srow] = await db.list("settings");
    if (srow) {
      const list = channelsOf(srow);
      const level = p.pricing?.mode === "level2" ? 2 : p.pricing?.mode === "level3" ? 3 : 1;
      const ch: Omit<SalesChannelDef, "id"> = {
        name: p.name, kind: p.appMode === "orders" ? "delivery" : "aggregator", level, tax: list.find((c) => c.id === p.channelId)?.tax ?? false,
        service: false, visible: true, offBranches: off(p.branchIds), partnerId: p.id, askCode: p.codeRequired !== false, markupPct: p.pricing?.mode === "markup" ? p.pricing.pct ?? 0 : 0,
      };
      const cur = list.find((c) => c.id === p.channelId);
      const id = cur?.id ?? uuid();
      const next = cur ? list.map((c) => (c.id === id ? { ...c, ...ch } : c)) : [...list, { id, ...ch }];
      await db.update("settings", srow.id, { salesChannels: next });
      p.channelId = id;
      // الأصناف اللي مش متاحة على التطبيق
      const items = (await db.list("menuItems")) as MenuItem[];
      const offSet = new Set(p.offItems ?? []);
      for (const i of items) {
        const has = (i.offChannels ?? []).includes(id);
        if (has === offSet.has(i.id)) continue;
        await db.update("menuItems", i.id, { offChannels: has ? (i.offChannels ?? []).filter((x) => x !== id) : [...(i.offChannels ?? []), id] });
      }
    } else problems.push("إعدادات المطعم مش موجودة: قناة البيع ما اتعملتش");
    // طرق الدفع
    const [onlineId, cashId] = [p.payMethodIds?.[0], p.payMethodIds?.[1]];
    const acc = p.receivableId ?? "";
    const ids: string[] = [];
    ids[0] = upsertPay(onlineId, { name: `${p.name} أونلاين`, base: "card", accountId: acc, active: !!p.payOnline && !!acc, channelIds: p.channelId ? [p.channelId] : [], defaultFor: p.channelId ? [p.channelId] : [], offBranches: off(p.branchIds), partnerId: p.id, openDrawer: false });
    // الكاش: مع مندوب التطبيق بيبقى على حساب التطبيق، ومع مندوبينا بيدخل الدرج
    const ours = p.appMode === "orders";
    ids[1] = upsertPay(cashId, { name: ours ? `${p.name} كاش` : `${p.name} كاش (مع مندوبهم)`, base: ours ? "cash" : "card", accountId: acc, active: !!p.payCash && !!acc, channelIds: p.channelId ? [p.channelId] : [], defaultFor: p.channelId && !p.payOnline ? [p.channelId] : [], offBranches: off(p.branchIds), partnerId: p.id, openDrawer: ours });
    p.payMethodIds = ids;
  } else {
    // مقدم خدمة التوصيل
    const cur = methods.find((m) => m.id === p.deliveryMethodId);
    const parts = partsOf(p), via = collectViaOf(p), share = Math.min(100, Math.max(0, parts.feeShare ?? 0));
    const base: DeliveryMethod = cur ?? { ...newMethod(uuid()), type: "external" };
    const dm: DeliveryMethod = {
      ...base, name: p.name, company: p.name, type: "external", active: true, branchIds: p.branchIds, partnerId: p.id, inApp: !!p.driversInApp,
      // طرق التحصيل (Saqr 2026-12-12): نصيبهم من الرسوم = نسبة التحصيل؛ «على الحساب» بيتجمع (زي الشهري)، «مع المندوب» بيتاخد في الكاشير
      collection: base.collection === "outside" ? "outside" : parts.monthly || via === "account" ? "monthly" : "daily",
      monthlyFee: (parts.monthly ?? 0) as Units,
      beneficiary: share > 0 ? "company" : "restaurant", sharePct: share,
      viaDriver: via === "driver",
    };
    methods = cur ? methods.map((m) => (m.id === dm.id ? dm : m)) : [...methods, dm];
    p.deliveryMethodId = dm.id;
    // على حساب الشركة: الكاش مع مناديبهم لحد التحصيل
    const later = settlesLater(p) && !!p.receivableId;
    const had = p.payMethodIds?.[0];
    if (later || had) p.payMethodIds = [upsertPay(had, { name: `على حساب ${p.name}`, base: "card", accountId: p.receivableId ?? "", active: later, providerIds: [dm.id], offBranches: off(p.branchIds), partnerId: p.id, openDrawer: false })];
  }

  const list = before ? all.map((x) => (x.id === p.id ? p : x)) : [...all, p];
  const data = settingsOf((await db.list("finSettings"))[0]);
  await saveSettings(db, { partners: list, payMethods: { ...(data.payMethods ?? {}), sales }, delivery: { ...(data.delivery ?? {}), methods } } as Partial<FinSettingsData>);
  void db.audit(before?.active ? "partner.update" : "partner.activate", "finSettings", p.id, { name: p.name, kind: p.kind, problems });
  return { partner: p, problems };
}

/** إيقاف الشركة: القناة وطرق الدفع ومقدم الخدمة بيختفوا، والحسابات زي ما هي */
export async function stopPartner(db: Db, id: string): Promise<void> {
  const fin = settingsOf((await db.list("finSettings"))[0]);
  const all = partnersOf(fin);
  const p = all.find((x) => x.id === id);
  if (!p) return;
  if (p.channelId) {
    const [srow] = await db.list("settings");
    if (srow) await db.update("settings", srow.id, { salesChannels: channelsOf(srow).map((c) => (c.id === p.channelId ? { ...c, visible: false } : c)) });
  }
  const sales = payMethodsOf(fin, "sales").map((m) => ((p.payMethodIds ?? []).includes(m.id) ? { ...m, active: false } : m));
  const methods = methodsOf(fin as never).map((m) => (m.id === p.deliveryMethodId ? { ...m, active: false } : m));
  await saveSettings(db, { partners: all.map((x) => (x.id === id ? { ...x, active: false } : x)), payMethods: { ...(fin.payMethods ?? {}), sales }, delivery: { ...(fin.delivery ?? {}), methods } } as Partial<FinSettingsData>);
  void db.audit("partner.stop", "finSettings", id, { name: p.name });
}

/** saves the company without building anything (a draft from the wizard, or a stopped one) */
export async function savePartner(db: Db, p: Partner): Promise<void> {
  const fin = settingsOf((await db.list("finSettings"))[0]);
  const all = partnersOf(fin);
  await saveSettings(db, { partners: all.some((x) => x.id === p.id) ? all.map((x) => (x.id === p.id ? p : x)) : [...all, p] } as Partial<FinSettingsData>);
}

/**
 * نقل الإعدادات القديمة (Saqr 2026-12-11: طلبات وسبيد ديليفري): every aggregator channel becomes an app company and every
 * external delivery provider a fleet company, tied to what they already use (channel, pay methods, accounts, provider).
 * Nothing is created or changed but the list of companies, so the till and the accounts keep working exactly as before.
 */
export async function migrateLegacy(db: Db): Promise<number> {
  const [finRow] = await db.list("finSettings");
  if (!finRow || (finRow.data as { partners?: unknown }).partners) return 0;
  const fin = settingsOf(finRow);
  const [srow] = await db.list("settings");
  const j = await journalContext(db);
  const byCode = (key: string) => j.accounts.find((a) => a.code === j.settings.links[key])?.id ?? null;
  const out: Partner[] = [];
  const sales = payMethodsOf(fin, "sales");
  for (const c of srow ? channelsOf(srow).filter((x) => x.kind === "aggregator") : []) {
    // طرق الدفع الخاصة بالقناة دي بس (انستاباي المتاحة على كل القنوات مش بتاعة طلبات)
    const pays = sales.filter((m) => !!m.channelIds?.length && m.channelIds.every((x) => x === c.id));
    const talabat = /طلبات|talabat/i.test(c.name);
    const p: Partner = {
      ...newPartner(uuid(), "app", c.name, talabat ? "talabat" : null), active: c.visible, appMode: "full", channelId: c.id, payMethodIds: pays.map((m) => m.id),
      pricing: { mode: c.level === 2 ? "level2" : c.level === 3 ? "level3" : "same" }, receivableId: (talabat ? byCode("aggregator.talabat") : null) ?? pays.find((m) => m.accountId)?.accountId ?? null,
      commissionId: talabat ? byCode("exp.talabat") : null, payOnline: pays.length > 0, payCash: false, commissionPct: 0, migrated: true, activatedAt: c.visible ? new Date().toISOString() : null,
    };
    out.push(p);
  }
  for (const m of methodsOf(fin as never).filter((x) => x.type === "external")) {
    out.push({
      ...newPartner(uuid(), "fleet", m.company.trim() || m.name, /سبيد|speed/i.test(`${m.company} ${m.name}`) ? "speed" : null), active: m.active, branchIds: m.branchIds ?? [], deliveryMethodId: m.id,
      // نفس الشغل الحالي: الكاش بيرجع مع المندوب كل يوم
      cycle: "daily", cashBy: "company", feeTo: m.beneficiary === "company" ? "company" : "restaurant", feeModel: m.collection === "monthly" ? "monthly" : m.feeBasis === "distance" ? "km" : m.feeBasis === "fixed" ? "order" : "area",
      monthlyFee: m.monthlyFee, migrated: true, activatedAt: m.active ? new Date().toISOString() : null,
    });
  }
  await db.update("finSettings", finRow.id, { data: { ...finRow.data, partners: out } });
  // the old provider knows its company
  if (out.some((p) => p.kind === "fleet")) {
    const methods = methodsOf(fin as never).map((m) => { const p = out.find((x) => x.deliveryMethodId === m.id); return p ? { ...m, partnerId: p.id } : m; });
    await saveSettings(db, { delivery: { ...(fin.delivery ?? {}), methods } } as Partial<FinSettingsData>);
  }
  if (srow && out.some((p) => p.channelId)) await db.update("settings", srow.id, { salesChannels: channelsOf(srow).map((c) => { const p = out.find((x) => x.channelId === c.id); return p ? { ...c, partnerId: p.id } : c; }) });
  void db.audit("partner.migrate", "finSettings", finRow.id, { companies: out.map((p) => p.name) });
  return out.length;
}
