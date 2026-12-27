/** أرقام الموقع عربي (١٢٣) أو إنجليزي (123) من إعدادات تصميم الموقع (Saqr 2026-12-27) */
import { useEffect, type RefObject } from "react";

export type Digits = "en" | "ar";
const AR = "٠١٢٣٤٥٦٧٨٩";
const toAr = (s: string) => s.replace(/[0-9]/g, (d) => AR[+d]).replace(/(\d|[٠-٩]),(?=[٠-٩])/g, "$1٬").replace(/([٠-٩])\.(?=[٠-٩])/g, "$1٫");
const toEn = (s: string) => s.replace(/[٠-٩]/g, (d) => String(AR.indexOf(d))).replace(/٬/g, ",").replace(/٫/g, ".");
export const digitsOf = (s: string, mode: Digits | undefined) => (mode === "ar" ? toAr(s) : toEn(s));

/** بيحوّل كل الأرقام المكتوبة جوه العنصر (أو الصفحة كلها) ويتابع أي نص جديد */
export function useDigits(mode: Digits | undefined, ref?: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref ? ref.current : document.body;
    if (!root || !mode) return;
    const fix = (n: Node) => {
      if (n.nodeType === Node.TEXT_NODE) {
        const v = n.nodeValue ?? "";
        const p = (n.parentElement?.closest("input,textarea,script,style,[data-keep-digits]")) ;
        if (p || !/[0-9٠-٩]/.test(v)) return;
        const w = digitsOf(v, mode);
        if (w !== v) n.nodeValue = w;
        return;
      }
      if (n.nodeType === Node.ELEMENT_NODE) {
        const tw = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
        for (let t = tw.nextNode(); t; t = tw.nextNode()) fix(t);
      }
    };
    if (mode !== "ar") {
      // رجوع للإنجليزي بعد ما كان عربي: صلّح اللي اتحوّل مرة واحدة
      fix(root);
      return;
    }
    fix(root);
    const mo = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "characterData") fix(m.target);
        else m.addedNodes.forEach(fix);
      }
    });
    mo.observe(root, { subtree: true, childList: true, characterData: true });
    return () => mo.disconnect();
  }, [mode, ref]);
}
