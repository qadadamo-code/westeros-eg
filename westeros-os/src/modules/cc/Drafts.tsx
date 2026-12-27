/**
 * حفظ التعديلات (Saqr 2026-12-08): في الصلاحيات واعدادات التشغيل وثوابت النظام والمستخدمين التعديلات ما بتتنفذش
 * غير بعد الضغط على «حفظ التعديلات». الصفحة بتمسك أي تعديل على جداول الإعدادات كمسودة، وتحت فيه شريط ثابت فيه
 * حفظ التعديلات / إلغاء التعديلات. لو المستخدم خرج لخانة تانية (رابط، تبويب، فرع) قبل الحفظ بتطلع رسالة بالتعديلات
 * اللي عملها وتحتها حفظ أو إلغاء.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Save, Undo2 } from "lucide-react";
import { DraftContext, useDbNow, type DraftApi } from "@/data/hooks";
import type { CollectionName } from "@/data/types";
import { Button, Dialog, useToast } from "@/ui";

type Entry = { c: CollectionName; id: string; patch: Record<string, unknown> };
type Guard = { dirty: boolean; labels: string[]; save: () => Promise<boolean>; discard: () => void; guard: (go: () => void) => void };
const GuardCtx = createContext<Guard | null>(null);

/** run `go` now, or after the person saves or drops the changes they have not saved */
export function useDraftGuard() {
  const g = useContext(GuardCtx);
  return useCallback((go: () => void) => (g ? g.guard(go) : go()), [g]);
}
export const useDrafts = () => useContext(GuardCtx);

const firstLine = (t: string | null | undefined) => (t ?? "").split("\n").map((x) => x.trim()).find(Boolean) ?? "";

/** what the person just touched: the field's label and the heading of the card it sits in */
let lastFocused: HTMLElement | null = null;
function describeActive(): string {
  // a field saved on blur: focus has already left it, so the last focused field is the one
  const act = document.activeElement as HTMLElement | null;
  const el = act && act !== document.body ? act : lastFocused?.isConnected ? lastFocused : null;
  if (!el) return "";
  const field = firstLine(el.getAttribute("aria-label")) || firstLine((el as HTMLInputElement).labels?.[0]?.innerText) || firstLine(el.closest("label")?.innerText) || firstLine(el.innerText).slice(0, 40);
  // the heading of the nearest card around the field (stops at the page, never the page title)
  let head = "";
  for (let p: HTMLElement | null = el.parentElement; p && !head && p.tagName !== "MAIN"; p = p.parentElement) {
    const h = [...p.querySelectorAll("h2, h3, h4")].find((x) => x.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (h) head = firstLine((h as HTMLElement).innerText);
  }
  const s = head && field && head !== field ? `${head}: ${field}` : head || field;
  return s.slice(0, 90);
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** نفس القيمة؟ (فاضي وnull وundefined واحد) */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  // مفيش قيمة = فاضي/لأ/قائمة فاضية (الإعداد اللي اتكتب لأول مرة بقيمته الأصلية مش تعديل)
  const empty = (v: unknown) => v == null || v === "" || v === false || (Array.isArray(v) && !v.length) || (isObj(v) && Object.values(v).every(empty));
  if (empty(a) && empty(b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (isObj(a) && isObj(b)) return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
  return false;
}
/** أماكن الاختلاف بين قيمتين لحد آخر حقل (القوائم بتتحسب حقل واحد) */
function diffPaths(a: unknown, b: unknown, path: string): string[] {
  if (same(a, b)) return [];
  if (isObj(a) && isObj(b)) return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => diffPaths(a[k], b[k], `${path}|${k}`));
  return [path];
}
const at = (o: unknown, p: string[]): unknown => p.reduce<unknown>((v, k) => (isObj(v) ? v[k] : undefined), o);

export function DraftScope({ tables = ["mfgSettings", "finSettings"] as CollectionName[], children }: { tables?: CollectionName[]; children: ReactNode }) {
  const db = useDbNow();
  const navigate = useNavigate();
  const { toast } = useToast();
  const entries = useRef(new Map<string, Entry>());
  const [labels, setLabels] = useState<string[]>([]);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<{ go: () => void } | null>(null);
  const set = useMemo(() => new Set(tables), [tables.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const patchOf = useCallback((c: CollectionName, id: string) => entries.current.get(`${c}:${id}`)?.patch ?? null, []);
  // كل تعديل مربوط بالحقول اللي غيّرها؛ لو الحقل رجع زي المحفوظ التعديل بيتشال من العدد (Saqr 2026-12-27)
  const paths = useRef(new Map<string, Set<string>>());
  const chain = useRef(Promise.resolve());
  const put = useCallback((c: CollectionName, id: string, patch: Record<string, unknown>) => {
    const k = `${c}:${id}`;
    const cur = entries.current.get(k);
    const prev = cur?.patch ?? {};
    const next = { ...prev, ...patch };
    entries.current.set(k, { c, id, patch: next });
    const what = describeActive() || "تعديل في الإعدادات";
    setVersion((v) => v + 1);
    chain.current = chain.current.then(async () => {
      const base = ((await db.get(c, id).catch(() => null)) ?? {}) as Record<string, unknown>;
      const touched = Object.keys(patch).flatMap((f) => diffPaths(f in prev ? prev[f] : base[f], next[f], `${k}|${f}`));
      if (touched.length) {
        const set = paths.current.get(what) ?? new Set<string>();
        touched.forEach((x) => set.add(x));
        paths.current.set(what, set);
      }
      // الحقول اللي رجعت زي المحفوظ بتتشال من المسودة
      const e = entries.current.get(k);
      if (e) {
        const left = Object.fromEntries(Object.entries(e.patch).filter(([f, v]) => !same(v, base[f])));
        if (Object.keys(left).length) entries.current.set(k, { ...e, patch: left });
        else entries.current.delete(k);
      }
      const live = (x: string) => {
        const [key, ...rest] = x.split("|");
        const en = entries.current.get(key);
        if (!en) return false;
        const b = key === k ? base : null;
        return b ? !same(at({ ...b, ...en.patch }, rest), at(b, rest)) : true;
      };
      for (const [label, set] of [...paths.current]) {
        const still = [...set].filter(live);
        if (still.length) paths.current.set(label, new Set(still));
        else paths.current.delete(label);
      }
      setLabels([...paths.current.keys()]);
      setVersion((v) => v + 1);
    });
  }, [db]);
  const api: DraftApi = useMemo(() => ({ tables: set, version, patchOf, put }), [set, version, patchOf, put]);
  const dirty = labels.length > 0 || entries.current.size > 0;

  const discard = useCallback(() => {
    entries.current.clear();
    paths.current.clear();
    setLabels([]);
    setVersion((v) => v + 1);
  }, []);
  const save = useCallback(async () => {
    if (!entries.current.size) return true;
    setBusy(true);
    try {
      for (const [k, e] of [...entries.current]) {
        await db.update(e.c, e.id, e.patch as never);
        entries.current.delete(k);
      }
      paths.current.clear();
      setLabels([]);
      setVersion((v) => v + 1);
      toast({ tone: "success", title: "تم حفظ التعديلات" });
      return true;
    } catch (err) {
      toast({ tone: "error", title: "تعذر حفظ التعديلات", description: err instanceof Error ? err.message : String(err) });
      return false;
    } finally {
      setBusy(false);
    }
  }, [db, toast]);
  const guard = useCallback((go: () => void) => (entries.current.size ? setAsk({ go }) : go()), []);

  useEffect(() => {
    const on = (e: FocusEvent) => { lastFocused = e.target as HTMLElement; };
    document.addEventListener("focusin", on);
    return () => document.removeEventListener("focusin", on);
  }, []);
  // leaving by a link (side menu, tabs) while there are changes: ask first
  useEffect(() => {
    if (!dirty) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.closest("[data-draft-ok]")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname + url.search === location.pathname + location.search) return;
      e.preventDefault();
      e.stopPropagation();
      const base = import.meta.env.BASE_URL.replace(/\/$/, "");
      const to = (url.pathname.startsWith(base) ? url.pathname.slice(base.length) || "/" : url.pathname) + url.search;
      setAsk({ go: () => navigate(to) });
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [dirty, navigate]);

  const g: Guard = { dirty, labels, save, discard, guard };
  const List = () => (
    <ul className="grid max-h-60 gap-1 overflow-y-auto text-[14px]">
      {labels.map((l) => <li key={l} className="flex gap-2"><span className="text-primary">•</span><span>{l}</span></li>)}
    </ul>
  );
  return (
    <GuardCtx.Provider value={g}>
      <DraftContext.Provider value={api}>
        {children}
        {/* only while something is waiting to be saved: a bar that never covers the page when all is saved (Mohammed 2026-12-15) */}
        {dirty ? (
          <div data-draft-ok className="sticky bottom-3 z-30 mt-2 flex flex-wrap items-center gap-3 rounded-2xl border border-ink bg-ink px-4 py-2.5 text-surface shadow-sf-md">
            <span className="size-2 rounded-full bg-brass" />
            <span className="me-auto text-[14px] font-semibold">عندك <b className="num">{labels.length}</b> تعديل مش محفوظ، ومش هيتنفذ غير بعد «حفظ التعديلات»</span>
            <Button variant="ghost" className="text-surface hover:bg-white/10" icon={<Undo2 />} disabled={busy} onClick={discard}>إلغاء</Button>
            <Button icon={<Save />} loading={busy} onClick={() => void save()}>حفظ التعديلات</Button>
          </div>
        ) : null}
        <Dialog open={!!ask} onClose={() => setAsk(null)} size="sm" title="عندك تعديلات مش محفوظة"
          footer={
            <div className="flex flex-wrap justify-end gap-2" data-draft-ok>
              <Button variant="ghost" disabled={busy} onClick={() => { const go = ask?.go; discard(); setAsk(null); go?.(); }}>إلغاء التعديلات</Button>
              <Button icon={<Save />} loading={busy} onClick={async () => { const go = ask?.go; if (await save()) { setAsk(null); go?.(); } }}>حفظ التعديلات</Button>
            </div>
          }>
          <div className="grid gap-3" data-draft-ok>
            <p className="text-[14px] text-muted">التعديلات دي لسه ما اتنفذتش:</p>
            <List />
          </div>
        </Dialog>
      </DraftContext.Provider>
    </GuardCtx.Provider>
  );
}

/**
 * a card with its own «حفظ» (الدور، بيانات الموظف): closing it with changes not saved shows them, with
 * حفظ التعديلات / إلغاء التعديلات under them. `fields` maps each field's name to its value now.
 */
export function useDialogChanges(fields: Record<string, unknown>, save: () => unknown, onClose: () => void, extra: string[] = []) {
  const now: Record<string, string> = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, JSON.stringify(v ?? null)]));
  const first = useRef<Record<string, string> | null>(null);
  if (!first.current) first.current = now;
  const changed = [...Object.keys(now).filter((k) => now[k] !== first.current![k]), ...extra];
  const [ask, setAsk] = useState(false);
  const close = () => (changed.length ? setAsk(true) : onClose());
  const el = (
    <Dialog open={ask} onClose={() => setAsk(false)} size="sm" title="عندك تعديلات مش محفوظة"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => { setAsk(false); onClose(); }}>إلغاء التعديلات</Button>
          <Button icon={<Save />} onClick={() => { setAsk(false); void save(); }}>حفظ التعديلات</Button>
        </div>
      }>
      <div className="grid gap-3">
        <p className="text-[14px] text-muted">التعديلات دي لسه ما اتنفذتش:</p>
        <ul className="grid max-h-60 gap-1 overflow-y-auto text-[14px]">
          {changed.map((l) => <li key={l} className="flex gap-2"><span className="text-primary">•</span><span>{l}</span></li>)}
        </ul>
      </div>
    </Dialog>
  );
  return { close, changed, el };
}
