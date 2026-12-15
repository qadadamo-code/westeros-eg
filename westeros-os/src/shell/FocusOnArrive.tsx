/**
 * Land on the exact card / row (Mohammed 2026-12-15: a notification «يوديني على المكان اللي بيخصه والمربع والقسم»).
 * A link with `?focus=<text>` opens its page, then this waits for the page to draw, finds the element:
 *   1. [data-focus="<text>"]  2. a card / section title holding the text  3. the smallest row, cell or item holding it,
 * opens any folded card around it, scrolls it to the middle of the screen and flashes it in gold. Then the
 * `focus` parameter is dropped from the address so a refresh does not flash again.
 */
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";

const ROWS = "tr, li, [role='row'], .sf-card, section, article, label, [data-row]";

function find(text: string): HTMLElement | null {
  const main = document.getElementById("main") ?? document.body;
  const exact = main.querySelector<HTMLElement>(`[data-focus="${CSS.escape(text)}"]`);
  if (exact) return exact;
  const t = text.trim();
  for (const h of main.querySelectorAll<HTMLElement>("h1, h2, h3, h4")) {
    if (h.textContent?.trim().includes(t)) return (h.closest(".sf-card, section") as HTMLElement | null) ?? h;
  }
  // the smallest element whose own text holds it, lifted to its row / card
  let best: HTMLElement | null = null;
  const walk = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.nodeValue?.includes(t)) continue;
    const el = n.parentElement;
    if (!el || el.closest("nav, aside, header, [data-noprint-nav]")) continue;
    if (!el.offsetParent && getComputedStyle(el).position !== "fixed") {
      // inside a folded card: still a match, the card opens below
      if (!el.closest(".sf-foldable[data-folded='true']")) continue;
    }
    best = el;
    break;
  }
  return best ? ((best.closest(ROWS) as HTMLElement | null) ?? best) : null;
}

function reveal(el: HTMLElement) {
  // open the folded boxes around it
  for (let box = el.closest<HTMLElement>(".sf-foldable[data-folded='true']"); box; box = box.parentElement?.closest<HTMLElement>(".sf-foldable[data-folded='true']") ?? null) {
    box.querySelector<HTMLButtonElement>(":scope > .sf-card-head .sf-fold-btn")?.click();
  }
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.remove("sf-flash");
  void el.offsetWidth;
  el.classList.add("sf-flash");
  window.setTimeout(() => el.classList.remove("sf-flash"), 3200);
}

export function FocusOnArrive() {
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => {
    const q = new URLSearchParams(loc.search);
    const text = q.get("focus");
    if (!text) return;
    let tries = 0;
    let timer = 0;
    const tick = () => {
      const el = find(text);
      if (el) {
        reveal(el);
      } else if (++tries < 30) {
        timer = window.setTimeout(tick, 150);
        return;
      }
      q.delete("focus");
      const rest = q.toString();
      nav({ pathname: loc.pathname, search: rest ? `?${rest}` : "" }, { replace: true, state: loc.state });
    };
    timer = window.setTimeout(tick, 250);
    return () => window.clearTimeout(timer);
  }, [loc.pathname, loc.search]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
