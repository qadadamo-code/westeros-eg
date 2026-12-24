/** وصل صغير لحركة الدرج: إيداع / صرف / فتح بدون بيع (Saqr 2026-12-23) */
import { formatMoney, type Units } from "@/lib/money";
import { formatStamp } from "@/lib/receipt/model";

const CSS = `
.cms{background:#fff;color:#000;font-family:"IBM Plex Sans Arabic",system-ui,sans-serif;font-size:11px;line-height:1.35;width:80mm;padding:2mm 1.5mm;box-sizing:border-box}
.cms .n{font-family:"Inter",ui-monospace,monospace;direction:ltr;unicode-bidi:isolate;white-space:nowrap}
.cms h1{font-size:14px;margin:0;text-align:center}
.cms .row{display:flex;justify-content:space-between;gap:2mm}
.cms .big{font-weight:700;font-size:15px}
.cms .hr{border-top:1px dashed #000;margin:1.5mm 0}
.cms .sig{margin-top:6mm;display:flex;justify-content:space-between;gap:4mm}
.cms .sig span{flex:1;border-top:1px solid #000;padding-top:.5mm;text-align:center}
`;

export interface CashMoveSlip { restaurant: string; kind: "in" | "out" | "no_sale" | "advance"; amount: number; reason: string; cashier: string; employee?: string | null; approver?: string | null; shift?: string | null; at: string }
const TITLE = { in: "إيصال إيداع في الدرج", out: "إيصال صرف من الدرج", no_sale: "فتح الدرج بدون بيع", advance: "إيصال استلام سلفة" } as const;

export function CashMoveSlipView({ s }: { s: CashMoveSlip }) {
  return (
    <div className="cms" dir="rtl">
      <style>{CSS}</style>
      <h1>{s.restaurant}</h1>
      <h1>{TITLE[s.kind]}</h1>
      <div className="hr" />
      <div className="row"><span>التاريخ</span><span className="n">{formatStamp(s.at)}</span></div>
      {s.shift ? <div className="row"><span>الوردية</span><span>{s.shift}</span></div> : null}
      {s.kind !== "no_sale" ? <div className="row big"><span>المبلغ</span><span className="n">{formatMoney(s.amount as Units, { lang: "ar", bare: true })}</span></div> : null}
      {s.employee ? <div className="row big"><span>الموظف</span><span>{s.employee}</span></div> : null}
      {s.reason ? <div className="row"><span>السبب</span><span>{s.reason}</span></div> : null}
      <div className="hr" />
      <div className="row"><span>الكاشير</span><span>{s.cashier}</span></div>
      {s.approver && s.approver !== s.cashier ? <div className="row"><span>الموافقة</span><span>{s.approver}</span></div> : null}
      {s.kind === "advance" ? <p style={{ margin: "2mm 0 0" }}>أقر أنا {s.employee} باستلام المبلغ أعلاه سلفة تُخصم من راتبي.</p> : null}
      <div className="sig"><span>{s.kind === "advance" ? "توقيع الموظف" : "المستلم"}</span>{s.kind === "advance" && s.approver ? <span>المدير</span> : null}<span>الكاشير</span></div>
    </div>
  );
}
