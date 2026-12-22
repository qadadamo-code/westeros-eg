/**
 * "استيراد من ملف اكسل" in three steps, nothing is written before the last one:
 * 1. ربط الأعمدة: each field of the system is tied to a column of the file (a field left untied is not read);
 * 2. المراجعة: how many items are new and how many are edited (matched by the code), with their names;
 * 3. الاعتماد: only then the rows are saved. Cancelling at any step changes nothing.
 * With `match` (Saqr 2026-12-22): a row with no code is found by its name (else added with an automatic code), and a
 * code the system does not know is put in front of the user first: add it new with an automatic code, add it with its
 * own code, tie it to an item that exists, or leave it out.
 */
import { useRef, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { Button, Dialog, Select, useToast } from "@/ui";
import { onImportProgress } from "../importProgress";
import { readTable } from "../xlsx";
import { useExcelRight } from "../useAccess";

export interface ImportField {
  /** the name the importer reads the value by */
  key: string;
  /** other names the file may give this column, for the first guess */
  aliases?: string[];
}
export interface ImportEntry {
  code: string;
  name: string;
}
export interface ImportPlan {
  added: ImportEntry[];
  updated: ImportEntry[];
  /** rows left out: no code, or a new code without a name */
  skipped: number;
}

/** how rows are tied to what the system has, for files with no code or codes of another system */
export interface ImportMatch {
  /** what exists now: its stored code and name */
  known: { code: string; name: string }[];
  /** the stored form of a typed code («RAW-10001» → «10001»); "" = no code */
  norm: (typed: string) => string;
  /** the field that holds the name */
  name: string;
  /** a free automatic code for a new row, not in `taken`; "" when there is none */
  auto?: (row: Record<string, string>, taken: Set<string>) => string;
}
export type Choice = "auto" | "own" | "skip" | `link:${string}`;
interface Pending { i: number; code: string; name: string; choice: Choice }

const norm = (s: string) => s.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/\s+/g, " ").trim().toLowerCase();

export function ExcelImport({ fields, run, skipNote = "من غير كود، أو كود جديد من غير اسم.", noun = "أصناف", match }: { match?: ImportMatch; /** what the rows are, plural: أصناف، موظفين */ noun?: string; /** the first field is the code the rows are matched on */ fields: ImportField[]; run: (rows: Record<string, string>[], dry: boolean) => Promise<ImportPlan>; /** which rows the importer leaves out */ skipNote?: string }) {
  const file = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const canImport = useExcelRight("import");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<{ name: string; head: string[]; body: string[][] } | null>(null);
  const [map, setMap] = useState<Record<string, string>>({});
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  // الأكواد اللي مش موجودة: one choice per row before the review, and the rows as they will be saved
  const [pending, setPending] = useState<Pending[] | null>(null);
  const [ready, setReady] = useState<Record<string, string>[] | null>(null);
  // نسبة الإنجاز وقت الحفظ (Saqr 2026-12-04)
  const [prog, setProg] = useState<{ done: number; total: number } | null>(null);
  const code = fields[0].key;
  const close = () => {
    setSheet(null);
    setPlan(null);
    setMap({});
    setPending(null);
    setReady(null);
  };
  const fail = (err: unknown) => toast({ tone: "error", title: "تعذر استيراد الملف", description: String((err as Error).message ?? err), duration: 9000 });
  // the rows as the importer reads them: only the tied columns, by the system's field names
  const rows = () => (sheet ? sheet.body.map((r) => Object.fromEntries(fields.filter((f) => map[f.key] !== undefined && map[f.key] !== "").map((f) => [f.key, r[Number(map[f.key])] ?? ""]))) : []);
  // rows with the codes the user chose: automatic codes are given once here, so the review and the save are the same
  const settle = (list: Record<string, string>[], choices: Pending[]) => (match ? settleRows(list, code, match, choices) : list);
  const check = async () => {
    const list = rows();
    if (match) {
      const known = new Set(match.known.map((k) => k.code));
      const seen = new Set<string>();
      const odd: Pending[] = [];
      list.forEach((r, i) => {
        const c = match.norm(r[code] ?? "");
        if (!c || known.has(c) || seen.has(c)) return;
        seen.add(c);
        odd.push({ i, code: c, name: (r[match.name] ?? "").trim(), choice: match.auto ? "auto" : "own" });
      });
      if (odd.length) return setPending(odd);
    }
    await review([]);
  };
  const review = async (choices: Pending[]) => {
    setBusy(true);
    try {
      const list = settle(rows(), choices);
      setReady(list);
      setPlan(await run(list, true));
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };
  const approve = async () => {
    setBusy(true);
    try {
      const list = ready ?? rows();
      setProg({ done: 0, total: list.length });
      onImportProgress((done, total) => setProg({ done, total }));
      const r = await run(list, false);
      toast({ tone: "success", title: "تم الاستيراد", description: `أضيف ${r.added.length} جديد، وتعدل ${r.updated.length} موجود` });
      close();
    } catch (err) {
      fail(err);
    } finally {
      onImportProgress(null);
      setProg(null);
      setBusy(false);
    }
  };
  // inside a tab that checks permissions: shown only with استيراد
  if (!canImport) return null;
  const options = sheet ? [{ value: "", label: "— لا يُسحب —" }, ...sheet.head.map((h, i) => ({ value: String(i), label: `${h || `عمود ${i + 1}`}${sheet.body[0]?.[i] ? ` (مثال: ${sheet.body[0][i].slice(0, 24)})` : ""}` }))] : [];
  return (
    <>
      <input ref={file} type="file" accept=".xlsx,.csv" className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        setBusy(true);
        try {
          const t = await readTable(f);
          if (!t.head.length || !t.body.length) throw new Error("الملف فاضي أو مفيهوش صف أسماء الأعمدة");
          // first guess: a column named like the field; everything stays editable
          const guess: Record<string, string> = {};
          for (const fl of fields) {
            const names = [fl.key, ...(fl.aliases ?? [])].map(norm);
            const i = t.head.findIndex((h) => names.includes(norm(h)));
            if (i >= 0) guess[fl.key] = String(i);
          }
          setMap(guess);
          setPlan(null);
          setSheet({ name: f.name, ...t });
        } catch (err) {
          fail(err);
        } finally {
          setBusy(false);
        }
      }} />
      <Button variant="secondary" icon={<FileSpreadsheet />} loading={busy && !sheet} title="تختار أعمدة الملف، وتراجع الجديد والمعدل قبل الاعتماد" onClick={() => file.current?.click()}>استيراد من ملف اكسل</Button>
      {sheet && !plan && !pending ? (
        <Dialog open onClose={close} size="lg" title="ربط أعمدة الملف" description={`${sheet.name} · ${sheet.body.length} صف. اختر قدام كل خانة العمود اللي تتاخد منه بياناتها. الخانة اللي تسيبها "لا يُسحب" مش هتتغير.`}
          footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={close}>إلغاء</Button><Button loading={busy} disabled={!map[code]} onClick={() => void check()}>متابعة للمراجعة</Button></div>}>
          <ul className="grid gap-2">
            {fields.map((f, i) => (
              <li key={f.key} className="grid items-center gap-2 rounded-xl border border-line p-3 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)]">
                <span className="text-[14.5px] font-semibold">{f.key}{i === 0 ? <span className="ms-2 text-[12.5px] font-medium text-muted">(الربط بيه، لازم يتحدد)</span> : null}</span>
                <Select aria-label={f.key} value={map[f.key] ?? ""} onChange={(e) => setMap((m) => ({ ...m, [f.key]: e.target.value }))} options={options} />
              </li>
            ))}
          </ul>
        </Dialog>
      ) : null}
      {sheet && pending && !plan && match ? (
        <Dialog open onClose={close} size="lg" title="أكواد مش موجودة في النظام" description={`${pending.length} كود في الملف مش موجود عندنا. اختار لكل سطر هيحصل فيه إيه، أو اختار للكل مرة واحدة. لسه مفيش حاجة اتحفظت.`}
          footer={<div className="flex flex-wrap justify-end gap-2"><Button variant="ghost" onClick={close}>إلغاء</Button><Button variant="outline" disabled={busy} onClick={() => setPending(null)}>رجوع لربط الأعمدة</Button><Button loading={busy} onClick={() => { const p = pending; setPending(null); void review(p).catch(() => setPending(p)); }}>متابعة للمراجعة</Button></div>}>
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <span className="font-semibold text-ink-2">للكل:</span>
              {match.auto ? <Button size="sm" variant="outline" onClick={() => setPending((p) => p && p.map((x) => ({ ...x, choice: "auto" })))}>جديد بكود تلقائي</Button> : null}
              <Button size="sm" variant="outline" onClick={() => setPending((p) => p && p.map((x) => ({ ...x, choice: "own" })))}>جديد بنفس كوده</Button>
              <Button size="sm" variant="outline" onClick={() => setPending((p) => p && p.map((x) => ({ ...x, choice: "skip" })))}>تجاهل</Button>
            </div>
            <ul className="thin-scrollbar grid max-h-[55vh] gap-2 overflow-y-auto">
              {pending.map((x) => (
                <li key={x.i} className="grid items-center gap-2 rounded-xl border border-line p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,260px)]">
                  <span className="min-w-0"><span className="num me-2 text-muted" dir="ltr">{x.code}</span><b className="truncate">{x.name || "—"}</b></span>
                  <Select aria-label={`${x.code} ${x.name}`} value={x.choice} onChange={(e) => { const v = e.target.value as Choice; setPending((p) => p && p.map((y) => (y.i === x.i ? { ...y, choice: v } : y))); }}
                    options={[...(match.auto ? [{ value: "auto", label: "ضيفه جديد بكود تلقائي" }] : []), { value: "own", label: "ضيفه جديد بنفس كوده" }, { value: "skip", label: "تجاهله" },
                      ...[...match.known].sort((a, b) => a.name.localeCompare(b.name, "ar")).map((k) => ({ value: `link:${k.code}`, label: `اربطه بـ ${k.name} (${k.code})` }))]} />
                </li>
              ))}
            </ul>
          </div>
        </Dialog>
      ) : null}
      {sheet && plan ? (
        <Dialog open onClose={close} size="lg" title="مراجعة قبل الاعتماد" description="لسه مفيش حاجة اتحفظت. راجع الأعداد والأسماء، وبعدها اعتمد أو الغي."
          footer={<div className="flex flex-wrap justify-end gap-2"><Button variant="ghost" onClick={close}>إلغاء الاستيراد</Button><Button variant="outline" disabled={busy} onClick={() => { setPlan(null); setReady(null); }}>رجوع لربط الأعمدة</Button><Button loading={busy} disabled={!plan.added.length && !plan.updated.length} onClick={approve}>اعتماد الاستيراد</Button></div>}>
          <div className="grid gap-4">
            {prog ? (
              <div className="grid gap-1.5 rounded-xl border border-primary/40 bg-primary-soft/40 p-3">
                <div className="flex justify-between text-[13.5px] font-semibold"><span>جاري الاستيراد… {prog.done} من {prog.total}</span><span className="num" dir="ltr">{prog.total ? Math.min(100, Math.round((prog.done / prog.total) * 100)) : 0}%</span></div>
                <div className="h-2.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${prog.total ? Math.min(100, Math.round((prog.done / prog.total) * 100)) : 0}%` }} /></div>
                <p className="text-[12px] text-muted">سيب الشاشة مفتوحة لحد ما يخلص.</p>
              </div>
            ) : null}
            <div className="grid grid-cols-3 gap-2">
              {([[`${noun} جدد`.replace("أصناف جدد", "أصناف جديدة"), plan.added.length], [`${noun} معدلين`.replace("أصناف معدلين", "أصناف معدلة"), plan.updated.length], ["صفوف متروكة", plan.skipped]] as const).map(([k, n]) => (
                <div key={k} className="rounded-xl bg-surface-2 px-3 py-2.5">
                  <div className="text-[12.5px] text-muted">{k}</div>
                  <div className="num mt-0.5 text-[22px] font-bold">{n}</div>
                </div>
              ))}
            </div>
            {plan.skipped ? <p className="text-[13px] text-muted">الصفوف المتروكة: {skipNote}</p> : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <EntryList title="الجديد (هيتضاف)" rows={plan.added} />
              <EntryList title="المعدل (كوده موجود)" rows={plan.updated} />
            </div>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}

function EntryList({ title, rows }: { title: string; rows: ImportEntry[] }) {
  return (
    <div className="grid content-start gap-1.5">
      <span className="text-[13px] font-semibold text-ink-2">{title}</span>
      <ul className="thin-scrollbar max-h-64 overflow-y-auto rounded-xl border border-line text-[13.5px]">
        {rows.slice(0, 500).map((r, i) => (
          <li key={i} className="flex items-baseline gap-2 border-b border-line px-3 py-1.5 last:border-b-0">
            <span className="num shrink-0 text-muted" dir="ltr">{r.code}</span>
            <span className="min-w-0 truncate font-medium">{r.name || "—"}</span>
          </li>
        ))}
        {rows.length ? null : <li className="px-3 py-2 text-muted">لا يوجد</li>}
        {rows.length > 500 ? <li className="px-3 py-1.5 text-muted">و {rows.length - 500} غيرهم</li> : null}
      </ul>
    </div>
  );
}

/** the rows with the codes chosen for them (pure, tested) */
export function settleRows(list: Record<string, string>[], code: string, match: ImportMatch, choices: { code: string; choice: Choice }[]): Record<string, string>[] {
  const known = new Set(match.known.map((k) => k.code));
  const taken = new Set([...known, ...list.map((r) => match.norm(r[code] ?? "")).filter(Boolean)]);
  const by = new Map(choices.map((c) => [c.code, c.choice]));
  // the same unknown code twice in the file gets one automatic code
  const given = new Map<string, string>();
  const byName = new Map(match.known.map((k) => [norm(k.name), k.code]));
  const out: Record<string, string>[] = [];
  list.forEach((r) => {
    const c = match.norm(r[code] ?? "");
    const name = (r[match.name] ?? "").trim();
    const give = () => {
      const n = match.auto?.(r, taken) ?? "";
      if (n) taken.add(n);
      return n;
    };
    if (!c) {
      // من غير كود: the item with the same name, else a new one with an automatic code
      const same = name ? byName.get(norm(name)) : undefined;
      const n = same ?? (name ? give() : "");
      // a name repeated lower in the file then edits the row just added instead of adding it twice
      if (n && !same) byName.set(norm(name), n);
      out.push(n ? { ...r, [code]: n } : r);
      return;
    }
    if (known.has(c)) return void out.push(r);
    const ch = by.get(c) ?? "auto";
    if (ch === "skip") return void out.push({ ...r, [code]: "" });
    if (ch === "own") return void out.push(r);
    if (ch.startsWith("link:")) return void out.push({ ...r, [code]: ch.slice(5) });
    const n = given.get(c) ?? give();
    given.set(c, n);
    out.push({ ...r, [code]: n });
  });
  return out;
}
