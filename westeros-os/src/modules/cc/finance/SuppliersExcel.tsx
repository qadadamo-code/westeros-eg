/** استيراد وتصدير الموردين من إكسل (Saqr 2026-12-18): المطابقة بالكود (كود موجود يتحدّث، كود جديد يتضاف)، مع شاشة ربط الأعمدة والمعاينة قبل الحفظ */
import { bareCode, fmtCode } from "@/lib/codes";
import { useDb } from "@/data/hooks";
import type { FinDoc } from "@/data/financeTypes";
import { ExcelImport, type ImportPlan } from "../catalog/Import";
import { importTick } from "../importProgress";
import { ExportButton } from "../ui";
import { SUPPLIER, supplierOf } from "./purchases";
import { saveSupplier } from "./purchaseOps";

const HEAD = ["الكود", "الاسم", "التليفون", "المسؤول", "الرقم الضريبي", "العنوان", "يقبل آجل", "مدة السداد (يوم)", "خصم من المنبع %", "نشط", "ملاحظات"];
const yes = (v: string | undefined, dflt: boolean) => {
  const t = (v ?? "").trim().toLowerCase();
  if (!t) return dflt;
  return !["لا", "no", "0", "false", "x", "✗", "موقوف", "مش نشط"].includes(t);
};

export function SuppliersExcel({ docs, can }: { docs: FinDoc[]; can: boolean }) {
  const db = useDb();
  const suppliers = docs.filter((d) => d.kind === SUPPLIER).sort((a, b) => (Number(a.code) || 0) - (Number(b.code) || 0));
  const run = async (sheet: Record<string, string>[], dry: boolean): Promise<ImportPlan> => {
    const plan: ImportPlan = { added: [], updated: [], skipped: 0 };
    const byCode = new Map(suppliers.map((d) => [bareCode(d.code), d]));
    for (const [ri, r] of sheet.entries()) {
      await importTick(ri, sheet.length);
      const code = bareCode(r["الكود"]);
      const name = (r["الاسم"] ?? "").trim();
      if (!code) { plan.skipped++; continue; }
      const hit = byCode.get(code);
      if (!hit && !name) { plan.skipped++; continue; }
      const cur = hit ? supplierOf(hit) : null;
      const txt = (k: string, old: string) => (r[k]?.trim() ? r[k].trim() : old);
      const credit = yes(r["يقبل آجل"], cur?.credit ?? true);
      const data = {
        phone: txt("التليفون", cur?.phone ?? ""), contact: txt("المسؤول", cur?.contact ?? ""), taxId: txt("الرقم الضريبي", cur?.taxId ?? ""),
        address: txt("العنوان", cur?.address ?? ""), note: txt("ملاحظات", cur?.note ?? ""), credit,
        termsDays: credit ? (r["مدة السداد (يوم)"]?.trim() ? Math.max(0, Math.round(Number(r["مدة السداد (يوم)"]) || 0)) : (cur?.termsDays ?? 0)) : 0,
        withholdBp: r["خصم من المنبع %"]?.trim() ? Math.max(0, Math.round((Number(r["خصم من المنبع %"]) || 0) * 100)) : (cur?.withholdBp ?? 0),
      };
      const active = yes(r["نشط"], hit ? hit.status !== "stopped" : true);
      (hit ? plan.updated : plan.added).push({ code: fmtCode("supplier", code), name: name || hit!.name });
      if (dry) continue;
      const doc = await saveSupplier(db, hit ?? null, { name: name || hit!.name, active, data });
      // المورد الجديد بياخد الكود اللي في الشيت
      if (!hit && String(doc.code) !== code) await db.update("finDocs", doc.id, { code });
      byCode.set(code, { ...doc, code });
    }
    return plan;
  };
  return (
    <>
      <ExportButton file="الموردين" head={HEAD} rows={() => suppliers.map((d) => {
        const s = supplierOf(d);
        return [fmtCode("supplier", d.code), d.name, s.phone, s.contact, s.taxId, s.address, s.credit === false ? "لا" : "نعم", s.termsDays, s.withholdBp / 100, d.status === "stopped" ? "لا" : "نعم", s.note];
      })} />
      {can ? (
        <ExcelImport noun="موردين" run={run} match={{
          known: suppliers.map((d) => ({ code: bareCode(d.code), name: d.name })), norm: (t) => bareCode(t), name: "الاسم",
          auto: (_r, taken) => String(Math.max(0, ...suppliers.map((d) => Number(d.code) || 0), ...[...taken].map((c) => Number(c) || 0)) + 1),
        }} skipNote="سطر من غير كود، أو كود جديد من غير اسم. المورد الموجود بيتعرف بالكود."
          fields={[
            { key: "الكود", aliases: ["code", "كود", "كود المورد", "رقم المورد"] },
            { key: "الاسم", aliases: ["name", "اسم المورد", "المورد"] },
            { key: "التليفون", aliases: ["phone", "موبايل", "الموبايل", "تليفون", "رقم التليفون"] },
            { key: "المسؤول", aliases: ["contact", "اسم المسؤول", "الشخص المسؤول"] },
            { key: "الرقم الضريبي", aliases: ["tax id", "الضريبي", "رقم التسجيل الضريبي"] },
            { key: "العنوان", aliases: ["address"] },
            { key: "يقبل آجل", aliases: ["credit", "آجل", "اجل"] },
            { key: "مدة السداد (يوم)", aliases: ["terms", "مدة السداد", "أيام السداد"] },
            { key: "خصم من المنبع %", aliases: ["withholding", "خصم من المنبع"] },
            { key: "نشط", aliases: ["active", "الحالة"] },
            { key: "ملاحظات", aliases: ["notes", "ملاحظة"] },
          ]} />
      ) : null}
    </>
  );
}
