/** ستيكر الأعمال اليومية (Saqr 2026-12-10): two designs, sized in mm and scaled with the label (drawn for 50×25). */
import type { CSSProperties } from "react";
import type { LabelSize } from "@/modules/production/Label";
import { dayName, dm, hm, lifeText, type DailyLog } from "./model";

export interface DailySticker extends DailyLog { hours: number }

export function DailyLabel({ s, size, design = 1, fit }: { s: DailySticker; size: LabelSize; design?: 1 | 2; fit?: boolean }) {
  const k = Math.min(size.w / 50, size.h / 25);
  const mm = (n: number) => (fit ? `calc(var(--lw) * ${Math.round(((n * k) / size.w) * 100000) / 100000})` : `${Math.round(n * k * 1000) / 1000}mm`);
  const box: CSSProperties = {
    ...(fit ? ({ "--lw": `min(100vw, ${Math.round((size.w * 100000) / size.h) / 1000}vh)` } as CSSProperties) : null),
    width: fit ? "var(--lw)" : `${size.w}mm`, height: fit ? `calc(var(--lw) * ${Math.round((size.h * 100000) / size.w) / 100000})` : `${size.h}mm`,
    boxSizing: "border-box", background: "#fff", color: "#000", overflow: "hidden", fontFamily: "'Tajawal','IBM Plex Sans Arabic',system-ui,sans-serif",
  };
  const nameSize = s.name.length > 14 ? 3.2 : 4;
  const made = s.afterOpen ? "اتفتح" : "اتعمل";
  const nowrap: CSSProperties = { whiteSpace: "nowrap", overflow: "hidden" };
  if (design === 2) {
    const bar: CSSProperties = { background: "#000", color: "#fff", display: "flex", alignItems: "center", padding: `0 ${mm(1.6)}`, whiteSpace: "nowrap", overflow: "hidden" };
    return (
      <div dir="rtl" className="mfg-label" style={{ ...box, display: "grid", gridTemplateRows: `${mm(6)} ${mm(5.6)} 1fr ${mm(4)}` }}>
        <div style={{ ...bar, justifyContent: "center", fontSize: mm(nameSize - 0.2), fontWeight: 800 }}>{s.name}</div>
        <div style={{ ...bar, marginTop: mm(0.5), justifyContent: "space-between", fontSize: mm(3.2), fontWeight: 900 }}>
          <span style={{ fontSize: mm(2.3), fontWeight: 700 }}>ينتهي</span><span>{dayName(s.expiresAt, true)} {dm(s.expiresAt)} · {hm(s.expiresAt)}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: `0 ${mm(1.6)}`, whiteSpace: "nowrap", fontSize: mm(2.6) }}>
          <span>{made}:</span><b style={{ fontSize: mm(2.9) }}>{dayName(s.madeAt, true)} {dm(s.madeAt)}/{new Date(s.madeAt).getFullYear()} · {hm(s.madeAt)}</b>
        </div>
        <div style={{ borderTop: `${mm(0.3)} solid #000`, fontSize: mm(2.2), display: "flex", justifyContent: "space-between", alignItems: "center", padding: `0 ${mm(1.6)}`, whiteSpace: "nowrap" }}>
          <span>المسؤول: <b>{s.by}</b></span><span>{lifeText(s.hours)}</span><span dir="ltr" style={{ fontWeight: 800, letterSpacing: "0.08em" }}>WESTEROS</span>
        </div>
      </div>
    );
  }
  const row: CSSProperties = { display: "flex", justifyContent: "space-between", fontSize: mm(2.4), lineHeight: 1.7, whiteSpace: "nowrap", gap: mm(1) };
  return (
    <div dir="rtl" className="mfg-label" style={{ ...box, padding: `${mm(1.2)} ${mm(1.6)}`, display: "grid", gridTemplateColumns: `minmax(0,1fr) ${mm(11)}`, gap: mm(1) }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ ...nowrap, fontSize: mm(nameSize), fontWeight: 800, lineHeight: 1.1 }}>{s.name}</div>
        <div style={row}><span>{made}:</span><b>{dm(s.madeAt)} · {hm(s.madeAt)}</b></div>
        <div style={{ background: "#000", color: "#fff", borderRadius: mm(0.8), padding: `${mm(0.2)} ${mm(1)}`, fontSize: mm(2.9), fontWeight: 800, display: "flex", justifyContent: "space-between", margin: `${mm(0.6)} 0`, whiteSpace: "nowrap" }}>
          <span>ينتهي</span><span>{dm(s.expiresAt)} · {hm(s.expiresAt)}</span>
        </div>
        <div style={row}><span>المسؤول: <b>{s.by}</b></span><span>صلاحية {lifeText(s.hours)}</span></div>
      </div>
      <div style={{ border: `${mm(0.5)} solid #000`, borderRadius: mm(1.2), display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
        <div style={{ fontSize: mm(1.9) }}>ينتهي</div>
        <div style={{ fontSize: mm(3), fontWeight: 900, lineHeight: 1 }}>{dayName(s.expiresAt)}</div>
        <div style={{ fontSize: mm(2.4), fontWeight: 800, marginTop: mm(0.6), whiteSpace: "nowrap" }}>{hm(s.expiresAt).replace(" ", "")}</div>
      </div>
    </div>
  );
}
