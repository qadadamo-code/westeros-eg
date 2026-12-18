/**
 * اعدادات التشغيل ← التوصيل (Saqr 2026-12-11): مناطق التوصيل وأسعارها، ومندوبو التوصيل، كل واحد في جدول سهل:
 * إضافة وتعديل في السطر نفسه، واستيراد من إكسل (بالكود، بعرض الأعمدة والمعاينة قبل الحفظ) وتصدير.
 */
import { useMemo, useState } from "react";
import { Bike, MapPin, Pencil, Plus } from "lucide-react";
import { useDb, useLive } from "@/data/hooks";
import type { FinDoc } from "@/data/financeTypes";
import type { DeliveryZoneRow } from "@/data/types";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, CardHeader, IconButton, Input, Switch, useToast } from "@/ui";
import { ExcelImport, type ImportPlan } from "../catalog/Import";
import { ExportButton } from "../ui";
import { sheetCode, sheetNumber } from "../xlsx";
import { DRIVER, driverOf, methodsOf, ROLE_LABEL, saveDriver } from "../finance/delivery";
import { EMPLOYEE } from "../finance/payroll";
import { netByCode } from "../finance/statements";
import { fmt, fromText, toText } from "../finance/ui";
import { useFinance } from "../finance/useFinance";
import { major } from "@/lib/money";
import { DriverDialog } from "./DeliveryList";

const err = (e: unknown) => String((e as Error)?.message ?? e);
const cell = "border-t border-line p-1.5 align-middle";
const head = "p-2 text-start text-[12.5px] font-semibold text-muted";

/* ───────── مناطق التوصيل ───────── */

const nextSlug = (zones: DeliveryZoneRow[]) => {
  const used = new Set(zones.map((z) => z.slug));
  let i = zones.length + 1, slug = `area-${String(i).padStart(2, "0")}`;
  while (used.has(slug)) slug = `area-${String(++i).padStart(2, "0")}`;
  return slug;
};

export function ZonesTable({ readOnly }: { readOnly: boolean }) {
  const db = useDb();
  const { toast } = useToast();
  const zones = useLive("deliveryZones", { orderBy: [{ field: "sort" }] }).data;
  const branches = useLive("branches").data.filter((b) => !b.isCentral);
  const [q, setQ] = useState("");
  const [n, setN] = useState({ name: "", fee: "", eta: "" });
  const run = async (f: () => Promise<unknown>, title = "اتحفظ") => {
    try { await f(); toast({ tone: "success", title }); } catch (e) { toast({ tone: "error", title: "تعذر الحفظ", description: err(e) }); }
  };
  const add = () => {
    const name = n.name.trim();
    if (!name) return;
    if (zones.some((z) => z.name.ar.trim() === name)) { toast({ tone: "error", title: "فيه منطقة بنفس الاسم" }); return; }
    const eta = Math.max(0, Math.round(Number(n.eta) || 0)) || 30;
    void run(async () => {
      await db.insert("deliveryZones", { branchId: null, slug: nextSlug(zones), name: { ar: name, en: "" }, fee: fromText(n.fee), minOrder: 0, freeOver: null, etaMin: eta, etaMax: eta + 15, geometry: null, hours: null, color: "#0d5a53", sort: Math.max(0, ...zones.map((z) => z.sort)) + 1, active: true });
      setN({ name: "", fee: "", eta: "" });
    }, `اتضافت ${name}`);
  };
  const shown = zones.filter((z) => !q.trim() || z.name.ar.includes(q.trim()) || z.slug.includes(q.trim()));
  const importRows = async (rows: Record<string, string>[], dry: boolean): Promise<ImportPlan> => {
    const plan: ImportPlan = { added: [], updated: [], skipped: 0 };
    let all = [...zones];
    for (const r of rows) {
      const code = sheetCode(r["الكود"]);
      const name = (r["المنطقة"] ?? "").trim();
      const cur = code ? all.find((z) => z.slug === code) : undefined;
      if (!code || (!cur && !name)) { plan.skipped++; continue; }
      const patch: Partial<DeliveryZoneRow> = {};
      if (name) patch.name = { ar: name, en: cur?.name.en ?? "" };
      if ((r["الرسوم"] ?? "").trim()) patch.fee = major(sheetNumber(r["الرسوم"]));
      if ((r["أقل طلب"] ?? "").trim()) patch.minOrder = major(sheetNumber(r["أقل طلب"]));
      if ((r["وقت التوصيل من"] ?? "").trim()) patch.etaMin = Math.round(sheetNumber(r["وقت التوصيل من"]));
      if ((r["وقت التوصيل إلى"] ?? "").trim()) patch.etaMax = Math.round(sheetNumber(r["وقت التوصيل إلى"]));
      if ((r["الحالة"] ?? "").trim()) patch.active = !/موقوف|متوقف|لا|no|0/i.test(r["الحالة"]);
      if (cur) {
        plan.updated.push({ code, name: name || cur.name.ar });
        if (!dry) await db.update("deliveryZones", cur.id, patch);
      } else {
        plan.added.push({ code, name });
        const row = { branchId: null, slug: code, name: { ar: name, en: "" }, fee: patch.fee ?? 0, minOrder: patch.minOrder ?? 0, freeOver: null, etaMin: patch.etaMin ?? 30, etaMax: patch.etaMax ?? 45, geometry: null, hours: null, color: "#0d5a53", sort: Math.max(0, ...all.map((z) => z.sort)) + 1, active: patch.active ?? true };
        if (!dry) all = [...all, await db.insert("deliveryZones", row)];
        else all = [...all, { ...row, id: code } as DeliveryZoneRow];
      }
    }
    return plan;
  };

  return (
    <Card>
      <CardHeader icon={<MapPin />} title="مناطق التوصيل وأسعارها" subtitle="لما رسوم التوصيل حسب المنطقة: الكاشير بيختار منطقة عنوان الزبون والرسوم بتتحط لوحدها. عدّل في الجدول على طول." />
      <div className="flex flex-wrap items-end gap-2 px-5 pb-3">
        <Input aria-label="بحث" placeholder="بحث بالاسم أو الكود" value={q} onChange={(e) => setQ(e.target.value)} wrapClassName="w-56" />
        <span className="flex-1" />
        <ExportButton size="sm" file="مناطق-التوصيل" head={["الكود", "المنطقة", "الرسوم", "أقل طلب", "وقت التوصيل من", "وقت التوصيل إلى", "الفرع", "الحالة"]}
          rows={() => zones.map((z) => [z.slug, z.name.ar, z.fee / 100000, z.minOrder / 100000, z.etaMin, z.etaMax, branches.find((b) => b.id === z.branchId)?.name.ar ?? "", z.active ? "شغالة" : "موقوفة"])} />
        {readOnly ? null : <ExcelImport noun="مناطق" fields={[{ key: "الكود", aliases: ["code", "slug"] }, { key: "المنطقة", aliases: ["الاسم", "name", "area"] }, { key: "الرسوم", aliases: ["السعر", "fee"] }, { key: "أقل طلب" }, { key: "وقت التوصيل من" }, { key: "وقت التوصيل إلى" }, { key: "الحالة" }]} run={importRows} skipNote="من غير كود، أو كود جديد من غير اسم." />}
      </div>
      <div className="overflow-x-auto px-5 pb-5">
        <table className="w-full min-w-[640px] text-[13.5px]">
          <thead><tr><th className={head}>الكود</th><th className={head}>المنطقة</th><th className={head}>الرسوم</th><th className={head}>أقل طلب</th><th className={head}>وقت التوصيل (دقيقة)</th><th className={head}>شغالة</th></tr></thead>
          <tbody>
            {shown.map((z) => (
              <tr key={z.id} className={cn(!z.active && "opacity-60")}>
                <td className={cn(cell, "num w-24 text-muted")} dir="ltr">{z.slug}</td>
                <td className={cell}><Input aria-label="المنطقة" disabled={readOnly} key={`n-${z.id}-${z.name.ar}`} defaultValue={z.name.ar} onBlur={(e) => { const v = e.target.value.trim(); if (!v) { e.target.value = z.name.ar; return; } if (v !== z.name.ar) void run(() => db.update("deliveryZones", z.id, { name: { ...z.name, ar: v } })); }} /></td>
                <td className={cn(cell, "w-28")}><Input aria-label="الرسوم" dir="ltr" inputMode="decimal" disabled={readOnly} key={`f-${z.id}-${z.fee}`} defaultValue={toText(z.fee)} onBlur={(e) => { const v = fromText(e.target.value); if (v !== z.fee) void run(() => db.update("deliveryZones", z.id, { fee: v })); }} /></td>
                <td className={cn(cell, "w-28")}><Input aria-label="أقل طلب" dir="ltr" inputMode="decimal" disabled={readOnly} key={`m-${z.id}-${z.minOrder}`} defaultValue={toText(z.minOrder)} onBlur={(e) => { const v = fromText(e.target.value); if (v !== z.minOrder) void run(() => db.update("deliveryZones", z.id, { minOrder: v })); }} /></td>
                <td className={cn(cell, "w-36")}>
                  <div className="flex items-center gap-1">
                    <Input aria-label="من" dir="ltr" inputMode="numeric" disabled={readOnly} key={`a-${z.id}-${z.etaMin}`} defaultValue={String(z.etaMin)} onBlur={(e) => { const v = Math.max(0, Math.round(Number(e.target.value) || 0)); if (v !== z.etaMin) void run(() => db.update("deliveryZones", z.id, { etaMin: v })); }} />
                    <span className="text-muted">-</span>
                    <Input aria-label="إلى" dir="ltr" inputMode="numeric" disabled={readOnly} key={`b-${z.id}-${z.etaMax}`} defaultValue={String(z.etaMax)} onBlur={(e) => { const v = Math.max(0, Math.round(Number(e.target.value) || 0)); if (v !== z.etaMax) void run(() => db.update("deliveryZones", z.id, { etaMax: v })); }} />
                  </div>
                </td>
                <td className={cn(cell, "w-20")}><Switch checked={z.active} disabled={readOnly} onChange={(a) => void run(() => db.update("deliveryZones", z.id, { active: a }), a ? `${z.name.ar} شغالة` : `اتوقفت ${z.name.ar}`)} label="" /></td>
              </tr>
            ))}
            {readOnly ? null : (
              <tr className="bg-surface-2/60">
                <td className={cn(cell, "text-[12px] text-muted")}>جديدة</td>
                <td className={cell}><Input aria-label="اسم المنطقة الجديدة" placeholder="اسم المنطقة" value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} /></td>
                <td className={cell}><Input aria-label="رسوم المنطقة الجديدة" dir="ltr" inputMode="decimal" placeholder="0" value={n.fee} onChange={(e) => setN({ ...n, fee: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} /></td>
                <td className={cell} />
                <td className={cell}><Input aria-label="وقت التوصيل" dir="ltr" inputMode="numeric" placeholder="30" value={n.eta} onChange={(e) => setN({ ...n, eta: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} /></td>
                <td className={cell}><Button size="sm" icon={<Plus />} disabled={!n.name.trim()} onClick={add}>إضافة</Button></td>
              </tr>
            )}
          </tbody>
        </table>
        {zones.length ? null : <p className="py-3 text-center text-[13px] text-muted">لسه مفيش مناطق. اكتب المنطقة وسعرها في السطر الأخير، أو استوردهم من إكسل.</p>}
      </div>
    </Card>
  );
}

/* ───────── مندوبو التوصيل ───────── */

export function DriversTable({ readOnly }: { readOnly: boolean }) {
  const fin = useFinance();
  const db = useDb();
  const docs = useLive("finDocs").data;
  const methods = methodsOf(fin.settings);
  const companies = methods.filter((m) => m.type === "external");
  const employees = docs.filter((d) => d.kind === "employee" || d.kind === EMPLOYEE);
  const drivers = docs.filter((d) => d.kind === DRIVER).sort((a, b) => Number(b.status === "active") - Number(a.status === "active") || (Number(a.code) || 0) - (Number(b.code) || 0));
  const balances = useMemo(() => netByCode(fin.accounts, fin.entries, {}), [fin.accounts, fin.entries]);
  const [edit, setEdit] = useState<FinDoc | "new" | null>(null);
  const [q, setQ] = useState("");
  const shown = drivers.filter((d) => !q.trim() || d.name.includes(q.trim()) || d.code === q.trim() || driverOf(d).phone.includes(q.trim()));
  const whereOf = (d: FinDoc) => { const x = driverOf(d); return x.affiliation === "employee" ? `موظف: ${employees.find((e) => e.id === x.employeeId)?.name ?? "—"}` : `شركة: ${methods.find((m) => m.id === x.companyMethodId)?.company || methods.find((m) => m.id === x.companyMethodId)?.name || "—"}`; };
  const importRows = async (rows: Record<string, string>[], dry: boolean): Promise<ImportPlan> => {
    const plan: ImportPlan = { added: [], updated: [], skipped: 0 };
    for (const r of rows) {
      const code = sheetCode(r["الكود"]);
      const name = (r["الاسم"] ?? "").trim();
      const cur = code ? drivers.find((d) => d.code === code) : undefined;
      if (!code || (!cur && !name)) { plan.skipped++; continue; }
      const x = cur ? driverOf(cur) : null;
      const role = /مشرف|supervisor/i.test(r["الدور"] ?? "") ? "supervisor" : (r["الدور"] ?? "").trim() ? "driver" : x?.role ?? "driver";
      const compName = (r["الشركة"] ?? "").trim();
      const comp = compName ? companies.find((m) => m.name.trim() === compName || m.company.trim() === compName) : null;
      const empName = (r["الموظف"] ?? "").trim();
      const emp = empName ? employees.find((e) => e.name.trim() === empName) : null;
      const affiliation = comp ? "company" : emp ? "employee" : x?.affiliation ?? (companies.length && !employees.length ? "company" : "employee");
      const data = {
        role, title: x?.title ?? "", nationalId: (r["الرقم القومي"] ?? "").trim() || x?.nationalId || "", bike: (r["رقم المكنة"] ?? "").trim() || x?.bike || "", phone: (r["التليفون"] ?? "").trim() || x?.phone || "",
        affiliation, companyMethodId: comp?.id ?? x?.companyMethodId ?? "", employeeId: emp?.id ?? x?.employeeId ?? "", note: x?.note ?? "", memberId: x?.memberId ?? "", allowance: x?.allowance,
      } as const;
      const active = (r["الحالة"] ?? "").trim() ? !/موقوف|متوقف|لا|no|0/i.test(r["الحالة"]) : cur ? cur.status === "active" : true;
      (cur ? plan.updated : plan.added).push({ code, name: name || cur!.name });
      if (!dry) {
        const doc = await saveDriver(db, cur ?? null, { name: name || cur!.name, branchId: cur?.branchId ?? fin.branchId ?? null, active, data });
        if (!cur && doc.code !== code) await db.update("finDocs", doc.id, { code });
      }
    }
    return plan;
  };

  return (
    <Card>
      <CardHeader icon={<Bike />} title="مندوبو التوصيل" subtitle="كل مندوب ليه حساب ذمم: الطلبات اللي استلمها وما حاسبش عليها بتتسجل عليه لحد ما يحاسب. مندوب شركة خارجية: اختار الشركة بتاعته." />
      <div className="flex flex-wrap items-end gap-2 px-5 pb-3">
        <Input aria-label="بحث" placeholder="بحث بالاسم أو الكود أو التليفون" value={q} onChange={(e) => setQ(e.target.value)} wrapClassName="w-60" />
        <span className="flex-1" />
        {readOnly ? null : <Button size="sm" icon={<Plus />} onClick={() => setEdit("new")}>مندوب جديد</Button>}
        <ExportButton size="sm" file="مناديب-التوصيل" head={["الكود", "الاسم", "الدور", "الشركة", "الموظف", "التليفون", "رقم المكنة", "الرقم القومي", "الحالة"]}
          rows={() => drivers.map((d) => { const x = driverOf(d); return [d.code, d.name, ROLE_LABEL[x.role], x.affiliation === "company" ? methods.find((m) => m.id === x.companyMethodId)?.name ?? "" : "", x.affiliation === "employee" ? employees.find((e) => e.id === x.employeeId)?.name ?? "" : "", x.phone, x.bike, x.nationalId, d.status === "active" ? "شغال" : "موقوف"]; })} />
        {readOnly ? null : <ExcelImport noun="مناديب" fields={[{ key: "الكود", aliases: ["code"] }, { key: "الاسم", aliases: ["name", "المندوب"] }, { key: "الدور" }, { key: "الشركة" }, { key: "الموظف" }, { key: "التليفون", aliases: ["الموبايل", "phone"] }, { key: "رقم المكنة" }, { key: "الرقم القومي" }, { key: "الحالة" }]} run={importRows} skipNote="من غير كود، أو كود جديد من غير اسم." />}
      </div>
      <div className="overflow-x-auto px-5 pb-5">
        <table className="w-full min-w-[720px] text-[13.5px]">
          <thead><tr><th className={head}>الكود</th><th className={head}>الاسم</th><th className={head}>الدور</th><th className={head}>تابع لـ</th><th className={head}>التليفون</th><th className={head}>المكنة</th><th className={head}>الرصيد</th><th className={head} /></tr></thead>
          <tbody>
            {shown.map((d) => {
              const x = driverOf(d);
              const acc = fin.byId.get(x.accountId);
              const bal = acc ? balances.get(acc.code) ?? 0 : 0;
              return (
                <tr key={d.id} className={cn(d.status !== "active" && "opacity-60")}>
                  <td className={cn(cell, "num text-muted")}>{d.code}</td>
                  <td className={cn(cell, "font-semibold")}>{d.name}{d.status === "active" ? null : <Badge size="sm" className="ms-1.5">موقوف</Badge>}</td>
                  <td className={cell}><Badge size="sm" tone={x.role === "supervisor" ? "primary" : "neutral"}>{ROLE_LABEL[x.role]}</Badge></td>
                  <td className={cn(cell, "text-ink-2")}>{whereOf(d)}</td>
                  <td className={cn(cell, "num")} dir="ltr">{x.phone}</td>
                  <td className={cn(cell, "num")}>{x.bike}</td>
                  <td className={cn(cell, "num", bal > 0 && "text-danger")}>{bal > 0 ? `عليه ${fmt(bal)}` : bal < 0 ? `ليه ${fmt(-bal)}` : "—"}</td>
                  <td className={cn(cell, "w-10")}>{readOnly ? null : <IconButton label="تعديل" onClick={() => setEdit(d)}><Pencil /></IconButton>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {drivers.length ? null : <p className="py-3 text-center text-[13px] text-muted">لسه مفيش مناديب. ضيف مندوب أو استوردهم من إكسل.</p>}
      </div>
      {edit ? <DriverDialog fin={fin} row={edit === "new" ? null : edit} methods={methods} employees={employees} onClose={() => setEdit(null)} /> : null}
    </Card>
  );
}
