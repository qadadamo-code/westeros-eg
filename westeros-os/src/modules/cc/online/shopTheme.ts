/**
 * شكل موقع الطلب (التصميم المعتمد، Saqr 2026-12-19): أبيض فاتح دايماً ولون العلامة التجارية للأزرار والتأكيد، مهما كان
 * وضع النظام (فاتح/غامق). الألوان بتتحط على <html> نفسه (مش على غلاف الصفحة) عشان النوافذ اللي بتفتح فوق الصفحة تاخدها هي كمان.
 */
import { useEffect } from "react";

const hex = (c: string) => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map((x) => x + x).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
/** الأبيض أو الأسود اللي يتقري فوق اللون */
export function inkOn(color: string): string {
  const rgb = hex(color);
  if (!rgb) return "#0d0d0d";
  const [r, g, b] = rgb.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return L > 0.42 ? "#0d0d0d" : "#ffffff";
}
export const brandOf = (c: string | null | undefined) => (c && hex(c) ? c : "#e0a100");

/** الوضع الليلي (Saqr 2026-12-29): نفس لون العلامة على خلفية غامقة */
const DARK: Record<string, string> = {
  "--sf-bg": "#0f0f11", "--sf-bg-deep": "#09090a", "--sf-surface": "#1a1a1d", "--sf-surface-2": "#232327", "--sf-surface-3": "#2c2c31",
  "--sf-ink": "#f4f4f5", "--sf-ink-2": "#d6d6da", "--sf-muted": "#a1a1aa", "--sf-faint": "#71717a", "--sf-line": "#2e2e33", "--sf-line-strong": "#45454c",
  "--sf-danger-soft": "#3a1512", "--sf-ok-soft": "#0f2e1a", "--sf-warn-soft": "#36230f", "--sf-info-soft": "#132447", "--sf-overlay": "rgb(0 0 0 / 0.6)",
  "color-scheme": "dark",
};

export function shopVars(brandColor: string | null | undefined, dark?: boolean): Record<string, string> {
  const c = brandOf(brandColor);
  const ink = inkOn(c);
  const text = dark ? (ink === "#ffffff" ? `color-mix(in srgb, ${c} 55%, #fff)` : c) : ink === "#ffffff" ? c : `color-mix(in srgb, ${c} 55%, #000)`;
  const soft = dark ? `color-mix(in srgb, ${c} 20%, #1a1a1d)` : `color-mix(in srgb, ${c} 12%, #fff)`;
  const light: Record<string, string> = {
    "--sf-bg": "#f4f4f5", "--sf-bg-deep": "#ebebed", "--sf-surface": "#ffffff", "--sf-surface-2": "#f4f4f5", "--sf-surface-3": "#e9e9ec",
    "--sf-ink": "#111114", "--sf-ink-2": "#2b2b30", "--sf-muted": "#6b6b73", "--sf-faint": "#9a9aa2", "--sf-line": "#e6e6ea", "--sf-line-strong": "#cfcfd6",
    "--sf-primary": c, "--sf-primary-hover": `color-mix(in srgb, ${c} 86%, #000)`, "--sf-primary-ink": ink, "--sf-primary-soft": soft,
    "--sf-brass": c, "--sf-brass-ink": ink, "--sf-brass-soft": soft, "--sf-brass-text": text,
    "--sf-danger": "#d92d20", "--sf-danger-soft": "#fde7e4", "--sf-ok": "#16a34a", "--sf-ok-soft": "#dcfce7", "--sf-warn": "#c46a12", "--sf-warn-soft": "#f8e4cd",
    "--sf-info": "#2563eb", "--sf-info-soft": "#dbeafe", "--sf-overlay": "rgb(0 0 0 / 0.45)",
    "--sf-shadow-sm": "0 1px 2px rgb(0 0 0 / 0.06)", "--sf-shadow": "0 1px 2px rgb(0 0 0 / 0.06), 0 12px 32px -18px rgb(0 0 0 / 0.3)",
    "--sf-shadow-lg": "0 2px 6px rgb(0 0 0 / 0.06), 0 30px 70px -24px rgb(0 0 0 / 0.4)", "color-scheme": "light",
  };
  return dark ? { ...light, ...DARK } : light;
}

/** بيلبّس الصفحة شكل الموقع طول ما هي مفتوحة، وبيرجّع ألوان النظام لما تتقفل */
export function useShopTheme(brandColor: string | null | undefined, dark?: boolean) {
  useEffect(() => {
    const el = document.documentElement;
    const vars = shopVars(brandColor, dark);
    const prev = Object.keys(vars).map((k) => [k, el.style.getPropertyValue(k)] as const);
    for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
    const meta = document.querySelector('meta[name="theme-color"]');
    const oldMeta = meta?.getAttribute("content") ?? null;
    meta?.setAttribute("content", dark ? "#1a1a1d" : "#ffffff");
    return () => {
      for (const [k, v] of prev) { if (v) el.style.setProperty(k, v); else el.style.removeProperty(k); }
      if (meta && oldMeta != null) meta.setAttribute("content", oldMeta);
    };
  }, [brandColor, dark]);
}
