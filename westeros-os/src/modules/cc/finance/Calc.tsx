/**
 * حاسبة الحسابات (Saqr 2026-12-10): في أي خانة رقم (كمية، سعر، تكلفة، مبلغ) جوه الحسابات Alt+C يفتح حاسبة صغيرة،
 * و Ctrl+Enter (أو Enter) يكتب النتيجة في الخانة. Mounted once by FinancePage.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** + − × ÷ ( ) and % (of the number before it); returns null on a bad expression */
export function calcEval(src: string): number | null {
  const s = src.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[×xX]/g, "*").replace(/[÷]/g, "/").replace(/,/g, "").replace(/٫/g, ".").replace(/\s+/g, "");
  let i = 0;
  const peek = () => s[i];
  const num = (): number | null => {
    const m = /^\d*\.?\d+(?:e[+-]?\d+)?/.exec(s.slice(i)) || /^\d+\.?/.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  };
  const factor = (): number | null => {
    if (peek() === "-") { i++; const v = factor(); return v == null ? null : -v; }
    if (peek() === "+") { i++; return factor(); }
    let v: number | null;
    if (peek() === "(") { i++; v = expr(); if (peek() !== ")") return null; i++; } else v = num();
    if (v == null) return null;
    while (peek() === "%") { i++; v = v / 100; }
    return v;
  };
  const term = (): number | null => {
    let v = factor();
    while (v != null && (peek() === "*" || peek() === "/")) { const op = s[i++]; const r = factor(); if (r == null) return null; v = op === "*" ? v * r : r === 0 ? null : v / r; }
    return v;
  };
  const expr = (): number | null => {
    let v = term();
    while (v != null && (peek() === "+" || peek() === "-")) { const op = s[i++]; const r = term(); if (r == null) return null; v = op === "+" ? v + r : v - r; }
    return v;
  };
  if (!s) return null;
  const v = expr();
  return v != null && i === s.length && Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : null;
}

const numericField = (el: Element | null): el is HTMLInputElement =>
  el instanceof HTMLInputElement && !el.disabled && !el.readOnly && (el.inputMode === "decimal" || el.inputMode === "numeric" || el.type === "number");

/** writes into a React-controlled input */
function putValue(el: HTMLInputElement, v: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  set?.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

export function CalcHost() {
  const [target, setTarget] = useState<HTMLInputElement | null>(null);
  const [exp, setExp] = useState("");
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== "KeyC") return;
      const el = document.activeElement;
      if (!numericField(el)) return;
      e.preventDefault();
      setExp(el.value);
      setTarget(el);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  useEffect(() => { if (target) setTimeout(() => box.current?.select(), 0); }, [target]);
  if (!target) return null;
  const r = calcEval(exp);
  const rect = target.getBoundingClientRect();
  const close = (write: boolean) => {
    const t = target;
    setTarget(null);
    if (write && r != null) putValue(t, String(r));
    setTimeout(() => t.focus(), 0);
  };
  const top = Math.min(rect.bottom + 6, window.innerHeight - 150), left = Math.max(8, Math.min(rect.left, window.innerWidth - 268));
  return createPortal(
    <div role="dialog" aria-label="حاسبة" className="fixed z-[2000] grid w-[260px] gap-2 rounded-2xl border border-brass/50 bg-surface p-3 shadow-2xl" style={{ top, left }} onMouseDown={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between text-[12.5px] font-semibold text-muted"><span>حاسبة</span><span><kbd className="rounded border border-line px-1 font-mono text-[11px]">Ctrl+Enter</kbd> تسجيل · <kbd className="rounded border border-line px-1 font-mono text-[11px]">Esc</kbd> إلغاء</span></div>
      <input ref={box} dir="ltr" value={exp} onChange={(e) => setExp(e.target.value)} placeholder="مثال: 25*420-200"
        className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3 text-[16px] num outline-none focus:border-brass"
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(false); }
          else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); close(true); }
        }}
        onBlur={() => setTimeout(() => setTarget((t) => (t && document.activeElement !== box.current ? null : t)), 120)} />
      <div className="flex items-baseline justify-between"><span className="text-[12.5px] text-muted">النتيجة</span><b className={`num text-[20px] ${r == null ? "text-muted" : ""}`} dir="ltr">{r == null ? "—" : r.toLocaleString("en-US", { maximumFractionDigits: 6 })}</b></div>
      <div className="flex gap-2"><button type="button" className="h-9 flex-1 rounded-xl bg-ink text-[13.5px] font-bold text-bg disabled:opacity-40" disabled={r == null} onMouseDown={(e) => e.preventDefault()} onClick={() => close(true)}>تسجيل في الخانة</button><button type="button" className="h-9 rounded-xl px-3 text-[13.5px] text-muted" onMouseDown={(e) => e.preventDefault()} onClick={() => close(false)}>إلغاء</button></div>
    </div>,
    document.body,
  );
}
