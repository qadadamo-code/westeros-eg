/** X / Z report on thermal paper (same physical-unit approach as the receipt renderer). */
import type { ReactNode } from "react";
import type { Localized } from "@/data/types";
import { formatMoney, type Units } from "@/lib/money";
import { formatStamp, METHOD_LABEL } from "@/lib/receipt/model";

/** 09/12 8:51م (no year, 12-hour clock) */
const shortStamp = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const d = new Date(iso);
  const h = d.getHours();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}${h < 12 ? "ص" : "م"}`;
};
/** 16 ساعة و4 دقايق */
const span = (a: string | null | undefined, b: string | null | undefined, lang: string) => {
  if (!a || !b) return "—";
  const m = Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60000));
  const h = Math.floor(m / 60), mm = m % 60;
  if (lang !== "ar") return `${h}h ${mm}m`;
  return [h ? `${h} ساعة` : "", mm || !h ? `${mm} دقيقة` : ""].filter(Boolean).join(" و");
};
import type { ZReportU } from "../sale";
import { isSafeReason } from "../safeMoves";

const CSS = `
.sfz{background:#fff;color:#000;font-family:"IBM Plex Sans Arabic",system-ui,sans-serif;font-size:10.5px;line-height:1.25;width:80mm;padding:1.5mm 1mm;box-sizing:border-box}
.sfz *{box-sizing:border-box}
.sfz .n{font-family:"Inter",ui-monospace,monospace;font-variant-numeric:tabular-nums;direction:ltr;unicode-bidi:isolate;white-space:nowrap}
.sfz h1{font-size:13px;margin:0;text-align:center}
.sfz h2{font-size:11px;margin:1.2mm 0 .3mm;border-bottom:1px solid #000;padding-bottom:.2mm}
.sfz .row{display:flex;align-items:baseline;gap:0}
.sfz .row>span:first-child{flex:0 0 auto;white-space:nowrap}
.sfz .ld{flex:1 1 auto;min-width:2mm;border-bottom:1px dotted #000;margin:0 .8mm;transform:translateY(-.7mm)}
.sfz .big{font-weight:700;font-size:11.5px}
.sfz .c{text-align:center}
.sfz .sub{padding-inline-start:3mm;font-size:9.5px}
.sfz .hr{border-top:1px dashed #000;margin:1mm 0}
`;

export function ZReportView({ z, kind, zNumber, restaurant, cashier, lang, categoryName, hideCash: hideProp, title, methodNames, children }: { z: ZReportU; kind: "X" | "Z"; zNumber: number | null; restaurant: Localized; cashier: string | null; lang: "ar" | "en"; categoryName: (id: string) => string; /** من غير صلاحية «رؤية المتوقع في الدرج» (Saqr 2026-12-03) */ hideCash?: boolean; /** تقرير إقفال اليوم (Saqr 2026-12-05): its own heading, and the shifts / top items before the footer */ title?: string; /** كل طرق الدفع المفعّلة: اللي قيمتها 0 بتظهر 0 (Saqr 2026-12-07) */ methodNames?: { name: string; cash: boolean }[]; children?: ReactNode }) {
  const L = (ar: string, en: string) => (lang === "ar" ? ar : en);
  const d = z.detail;
  // بعد العد وإقفال الوردية النتائج بتظهر في تقرير Z دايمًا (Saqr 2026-12-07)؛ العد الأعمى بيخص وقت العد بس
  const hideCash = hideProp && !(kind === "Z" && z.cash.counted != null);
  const tenders = d
    ? [
        ...d.methods.filter((m) => !(hideCash && m.method === "cash")).map((m) => ({ label: m.label, v: (m.sales - m.refunds) as Units })),
      ]
    : Object.entries(z.byMethod).filter(([m]) => !(hideCash && m === "cash")).map(([m, v]) => ({ label: METHOD_LABEL[m as keyof typeof METHOD_LABEL]?.[lang] ?? m, v }));
  void methodNames;
  const M = (u: Units | null) => <span className="n">{u == null ? "—" : formatMoney(u, { lang, bare: true })}</span>;
  /** money row (Units) */
  const R = ({ l, v, big, sub }: { l: string; v: Units | null; big?: boolean; sub?: boolean }) => (
    <div className={big ? "row big" : sub ? "row sub" : "row"}>
      <span>{l}</span>
      <span className="ld" />
      {M(v)}
    </div>
  );
  /** text / count row */
  const T = ({ l, v }: { l: string; v: string | number }) => (
    <div className="row">
      <span>{l}</span>
      <span className="ld" />
      <span className="n">{v}</span>
    </div>
  );
  /** a row that disappears at zero (Saqr 2026-12-14) */
  const Z = ({ l, v }: { l: string; v: Units | null }) => (v ? <R l={l} v={v} /> : null);
  const resultWord = (d: number) => (d > 0 ? L("فائض", "over") : d < 0 ? L("عجز", "short") : L("مطابق", "matched"));
  const tenderRows = [
    ...(tenders ?? []),
    ...(d?.apps ?? []).flatMap((a) => [
      ...(a.onAccount ? [{ label: a.cash ? `${a.name} ${L("على الحساب", "on account")}` : a.name, v: a.onAccount }] : []),
      ...(a.cash && !hideCash ? [{ label: a.onAccount ? `${a.name} ${L("كاش", "cash")}` : a.name, v: a.cash }] : []),
    ]),
  ].filter((m) => m.v);
  const tenderSum = tenderRows.reduce((a, m) => a + m.v, 0) as Units;
  const channelRows = (d?.channels ?? []).filter((c) => c.net);
  const channelSum = channelRows.reduce((a, c) => a + c.net, 0) as Units;
  const fees = (z.driverFees ?? 0) as Units;
  // التقرير بيراجع نفسه: طرق الدفع = قنوات البيع = صافي المبيعات (قبل رسوم المناديب)
  const netSales = z.sales.total + fees - z.returns.total;
  const off = (a: number, b: number) => Math.abs(a - b) > 100;
  const mismatch = hideCash || !d?.channels ? 0 : off(tenderSum, channelSum) ? tenderSum - channelSum : off(tenderSum, netSales) && off(tenderSum, netSales + z.tips) ? tenderSum - netSales : 0;
  const safe = ((z as { moves?: { kind: string; amount: Units; reason: string }[] }).moves ?? []).filter((m) => m.kind === "out" && isSafeReason(m.reason));
  const safeOut = safe.reduce((a, m) => a + m.amount, 0);
  const offCounts = (z.methodCounts ?? []).filter((m) => m.difference);
  return (
    <div className="sfz" dir={lang === "ar" ? "rtl" : "ltr"}>
      <style>{CSS}</style>
      <h1>{restaurant[lang]} · {title ? title : kind === "Z" ? L(`تقرير Z رقم ${zNumber ?? ""}`, `Z report #${zNumber ?? ""}`) : L("تقرير X", "X report")}</h1>
      <div className="hr" />
      {/* معلومات مجمّعة في سطور (Saqr 2026-12-07) */}
      {z.device || cashier ? <div className="row"><span>{[z.device ? `${L("الجهاز", "Device")}: ${z.device}` : "", cashier ? `${L("الكاشير", "Cashier")}: ${cashier}` : ""].filter(Boolean).join(" · ")}</span><span /></div> : null}
      {/* وقت ومدة العهدة (Saqr 2026-12-10): short stamps on one line, then the duration */}
      <div className="row"><span>{L("من", "From")} <span className="n">{shortStamp(z.openedAt)}</span></span><span className="ld" /><span>{L("إلى", "To")} <span className="n">{shortStamp(z.closedAt)}</span></span></div>
      <T l={L("مدة العهدة", "Shift length")} v={span(z.openedAt, z.closedAt, lang)} />
      {/* الفواتير اللي اندفعت وانقفلت خلال العهدة على الجهاز ده (Saqr 2026-12-14) */}
      {!title && z.firstNumber != null ? <T l={L("فواتير مدفوعة بالعهدة", "Receipts paid in shift")} v={`${z.firstNumber} → ${z.lastNumber}`} /> : null}
      {d?.openByType.length ? (
        <>
          <h2>{L("الفواتير المفتوحة", "Open bills")}</h2>
          {d.openByType.map((g) => <R key={g.name} l={`${g.name} (${g.count})`} v={g.total} />)}
          {d.openByType.length > 1 ? <R l={L("الإجمالي", "Total")} v={d.openByType.reduce((a, g) => a + g.total, 0)} /> : null}
        </>
      ) : null}
      {z.carried?.count && !d?.openByType.length ? <T l={L(`فواتير مفتوحة اترحلت (${z.carried.count})`, `Open checks carried (${z.carried.count})`)} v={formatMoney(z.carried.total, { lang, bare: true })} /> : null}
      {z.missing?.length ? <T l={L("أرقام في وردية تانية", "Numbers in another shift")} v={z.missing.length > 6 ? `${z.missing.slice(0, 6).join("، ")}…` : z.missing.join("، ")} /> : null}
      <h2>{L(`المبيعات (${z.sales.count} فاتورة)`, `Sales (${z.sales.count})`)}</h2>
      <Z l={L("صافي", "Net")} v={z.sales.net} />
      <Z l={L("خصومات", "Discounts")} v={z.sales.discount} />
      <Z l={L("خدمة", "Service")} v={z.sales.service} />
      <Z l={L("ضريبة ق.م", "VAT")} v={z.sales.vat} />
      <Z l={L("توصيل", "Delivery")} v={z.sales.delivery} />
      <R l={L("الإجمالي", "Total")} v={z.sales.total} big />
      {z.returns.count || z.returns.total ? (
        <>
          <h2>{L(`المرتجعات (${z.returns.count})`, `Returns (${z.returns.count})`)}</h2>
          <R l={L("الإجمالي", "Total")} v={z.returns.total} />
          {d ? d.methods.filter((m) => m.refunds && !(hideCash && m.method === "cash")).map((m) => <R key={m.label} l={m.label} v={m.refunds} sub />) : null}
        </>
      ) : null}
      {/* صافي المبيعات بطريقة الدفع (Saqr 2026-12-14): بأسماء طرق الدفع المعرّفة، والصفر بيختفي */}
      <h2>{L("صافي المبيعات بطريقة الدفع", "Net sales by tender")}</h2>
      {tenderRows.map((m) => <R key={m.label} l={m.label} v={m.v} />)}
      {tenderRows.length > 1 ? <R l={L("الإجمالي", "Total")} v={tenderSum} big /> : null}
      {channelRows.length ? (
        <>
          <h2>{L("صافي المبيعات بقنوات البيع", "Net sales by channel")}</h2>
          {channelRows.map((c) => <R key={c.name} l={c.name} v={c.net} />)}
          {channelRows.length > 1 ? <R l={L("الإجمالي", "Total")} v={channelSum} big /> : null}
        </>
      ) : null}
      {mismatch ? <div className="row big" style={{ marginTop: "1mm" }}><span>⚠ {L("فرق بين طرق الدفع والمبيعات", "Tenders differ from sales")}</span><span className="ld" />{M(mismatch)}</div> : null}
      <Z l={L("إكراميات", "Tips")} v={z.tips} />
      {d || !Object.keys(z.byCategory).length ? null : (
        <>
          <h2>{L("بالقسم (صافي)", "By station (net)")}</h2>
          {Object.entries(z.byCategory).map(([c, v]) => <Z key={c} l={categoryName(c)} v={v} />)}
        </>
      )}
      {/* الصندوق (Saqr 2026-12-14): افتتاحي + صافي المبيعات كاش + الإيداع − الصرف = المتوقع. رسوم المناديب داخلة في الكاش وطالعة في الصرف، فما بتعمل عجز وهمي */}
      <h2>{L("الصندوق", "Cash box")}</h2>
      {!hideCash ? (
        <>
          <R l={L("رصيد افتتاحي", "Opening float")} v={z.cash.opening} />
          <R l={L("صافي المبيعات كاش", "Net cash sales")} v={(z.cash.sales - z.cash.refunds) as Units} />
          {d?.deliveryCollected ? <R l={L("للعلم: رسوم توصيل على الفواتير", "Info: delivery fees on bills")} v={d.deliveryCollected} sub /> : null}
        </>
      ) : null}
      <R l={L("إجمالي الإيداع", "Total in")} v={z.cash.moveIn} />
      <R l={L("إجمالي الصرف", "Total out")} v={-(z.cash.moveOut + fees) as Units} />
      {z.cash.moveOut - safeOut ? <R l={L("صرف يدوي", "Paid out")} v={(z.cash.moveOut - safeOut) as Units} sub /> : null}
      {safeOut ? <R l={L("ترحيل للخزينة", "To the safe")} v={safeOut as Units} sub /> : null}
      {safe.length > 1 ? safe.map((m, i) => <R key={i} l={m.reason.replace(/ · .*$/, "")} v={m.amount} sub />) : null}
      {fees ? <R l={L("رسوم توصيل للمناديب", "Delivery fees to drivers")} v={fees} sub /> : null}
      {!hideCash ? <R l={L("المتوقع بالدرج", "Expected in drawer")} v={z.cash.expected} big /> : null}
      {/* النتائج (Saqr 2026-12-14): الكاش دايمًا؛ باقي طرق الدفع بس لو فيها عجز أو فائض */}
      <h2>{L("النتائج", "Results")}</h2>
      {!hideCash ? <R l={L("كاش متوقع", "Cash expected")} v={z.cash.expected} /> : null}
      {z.cash.counted != null ? (
        <>
          <R l={L("كاش فعلي", "Cash counted")} v={z.cash.counted} />
          {!hideCash ? <R l={`${L("كاش نتيجة", "Cash result")}: ${resultWord(z.cash.difference ?? 0)}`} v={z.cash.difference} big /> : null}
        </>
      ) : null}
      {offCounts.map((m) => (
        <div key={m.key}>
          <div className="hr" />
          <R l={`${m.label} ${L("متوقع", "expected")}`} v={m.expected} />
          <R l={`${m.label} ${L("فعلي", "counted")}`} v={m.counted} />
          <R l={`${m.label} ${L("نتيجة", "result")}: ${resultWord(m.difference)}`} v={m.difference} big />
        </div>
      ))}
      {offCounts.length && !hideCash && z.cash.difference != null ? (
        <>
          <div className="hr" />
          <R l={L("صافي النتيجة", "Net result")} v={(z.cash.difference + offCounts.reduce((a, m) => a + m.difference, 0)) as Units} big />
        </>
      ) : null}
      {z.vatDue || z.rounding ? (
        <>
          <h2>{L("الضريبة", "Tax")}</h2>
          <Z l={L("ضريبة ق.م مستحقة", "VAT due")} v={z.vatDue} />
          <Z l={L("فروق تقريب", "Rounding")} v={z.rounding} />
        </>
      ) : null}
      {children}
      {kind === "Z" && !title ? (
        <div style={{ marginTop: "6mm" }}>
          <div className="row"><span>{L("توقيع صاحب العهدة", "Shift holder signature")}{cashier ? `: ${cashier}` : ""}</span><span /></div>
          <div style={{ borderBottom: "1px solid #000", height: "10mm" }} />
        </div>
      ) : null}
      <div className="hr" />
      <div className="c" style={{ fontSize: 10 }}>
        Westeros OS · {formatStamp(new Date().toISOString())}
      </div>
    </div>
  );
}
