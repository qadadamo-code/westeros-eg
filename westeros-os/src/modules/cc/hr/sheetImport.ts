/**
 * استيراد شيت الموظفين القديم كسجل (Mohammed 2026-12-12 «يا عمي موافق»): كل موظف حالي وسابق (وكل فترة شغل لو رجع
 * تاني) بقى سجل واحد فيه بياناته ومسحوباته وجزاءاته وبصماته وعلامات أيامه وقسائم رواتبه زي ما هي في الشيت.
 * سجل للعرض بس: مفيش قيود محاسبية ولا خصومات بتتعمل منه، ومفيش بيانات حالية بتتغير.
 * Pure: takes the workbook as text rows per tab (from the .xlsx, where dates/times are serial numbers, or as typed).
 */

export interface ArchAdvance { date: string; amount: number; penalty: number; note: string }
export interface ArchPunch { date: string; in: string; out: string; hours: string; late: string; ot: number; mark: string; wage: number; note: string }
export interface ArchPayslip { month: string; cells: [string, string][] }
export interface ArchivePeriod {
  key: string; name: string; empNo: string; nationalId: string; nationality: string; birth: string; phone: string;
  hours: string; salary: number; daily: boolean; day: number; hour: number; otHour: number; eveningStart: string; advanceLimit: number;
  job: string; start: string; end: string; note: string; current: boolean;
  advances: ArchAdvance[]; punches: ArchPunch[];
  /** علامة اليوم من شيت الشهر: غ، Yes، ×2، … (date → mark) */
  marks: Record<string, string>;
  payslips: ArchPayslip[];
}
export interface SheetImport { periods: ArchivePeriod[]; problems: string[]; tabs: string[] }

/* ───────── cells ───────── */
const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
export const num = (s: string | undefined) => {
  const n = Number(digits(String(s ?? "")).replace(/[٬,\s]/g, "").replace("٫", "."));
  return Number.isFinite(n) ? n : 0;
};
const pad = (n: number) => String(n).padStart(2, "0");
/** "15/09/1996", "1/1/2026", "2026-01-03" or an Excel serial → "YYYY-MM-DD"; a bare year stays a year; else "" */
export function sheetDate(s: string | undefined): string {
  const t = digits(String(s ?? "").trim());
  if (!t) return "";
  let m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
  m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  if (/^\d{4}$/.test(t)) return t;
  const n = Number(t);
  if (Number.isFinite(n) && n > 20000 && n < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  return "";
}
/** "16:00", "0:26" or an Excel day fraction → "H:MM"; text stays as it is */
export function sheetTime(s: string | undefined): string {
  const t = digits(String(s ?? "").trim());
  if (!t) return "";
  const m = t.match(/^(-?)(\d{1,3}):(\d{2})/);
  if (m) return `${m[1]}${+m[2]}:${m[3]}`;
  const n = Number(t);
  if (Number.isFinite(n) && Math.abs(n) < 10 && t.includes(".")) {
    const mins = Math.round(Math.abs(n) * 1440);
    return `${n < 0 ? "-" : ""}${Math.floor(mins / 60) % (Math.abs(n) >= 1 ? 1e9 : 24)}:${pad(mins % 60)}`;
  }
  if (t === "0") return "0:00";
  return t;
}
/** names as people write them: ى/ي، ة/ه، أ/إ/آ/ا، spaces */
export const normName = (s: string) => String(s ?? "").replace(/[ً-ْ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, "").trim();
const tokens = (s: string) => String(s ?? "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/عبد\s+/g, "عبد").split(/\s+/).filter(Boolean);

const findRow = (rows: string[][], test: (r: string[]) => boolean) => rows.findIndex(test);
const col = (head: string[], label: string) => head.findIndex((h) => String(h ?? "").replace(/\s+/g, " ").trim() === label);

/* ───────── Data: one period per row ───────── */
export function parseData(rows: string[][], problems: string[]): ArchivePeriod[] {
  const h = findRow(rows, (r) => r.includes("الاسم") && r.some((c) => c.includes("راتب")));
  if (h < 0) { problems.push("تاب Data: مش لاقي صف العناوين (الاسم، راتب أساسي…)"); return []; }
  const head = rows[h];
  const c = {
    no: col(head, "رقم"), empNo: col(head, "رقم الموظف"), name: col(head, "الاسم"), id: col(head, "رقم البطاقة"), nat: col(head, "الجنسية"),
    birth: col(head, "تاريخ الميلاد"), phone: col(head, "رقم الهاتف"), hours: col(head, "ساعات الدوام"), salary: col(head, "راتب أساسي"),
    day: col(head, "اليوم"), hour: col(head, "الساعة"), ot: col(head, "ساعة الإضافي"), evening: col(head, "بداية شيفت مسائي"),
    limit: col(head, "حد سلف شهرية"), job: col(head, "طبيعة العمل"), start: col(head, "بداية العمل"), end: col(head, "نهاية العمل"), note: col(head, "ملاحظات"),
  };
  const at = (r: string[], i: number) => (i >= 0 ? String(r[i] ?? "").trim() : "");
  const out: ArchivePeriod[] = [];
  const seen = new Set<string>();
  let former = false;
  for (const r of rows.slice(h + 1)) {
    if (r.some((x) => String(x).includes("موظف سابق"))) { former = true; continue; }
    const name = at(r, c.name).replace(/\s+/g, " ");
    const start = sheetDate(at(r, c.start));
    if (!name || !start) continue;
    const end = sheetDate(at(r, c.end));
    const key = `${normName(name)}|${start}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const empNo = at(r, c.empNo);
    const salaryText = at(r, c.salary);
    out.push({
      key, name, empNo: empNo && empNo !== "-" ? empNo : at(r, c.no), nationalId: /^\d(\.\d+)?E\+?\d+$/i.test(at(r, c.id)) ? Number(at(r, c.id)).toFixed(0) : at(r, c.id), nationality: at(r, c.nat), birth: sheetDate(at(r, c.birth)) || at(r, c.birth),
      phone: at(r, c.phone), hours: at(r, c.hours), salary: num(salaryText), daily: /يومي/.test(salaryText), day: num(at(r, c.day)), hour: num(at(r, c.hour)), otHour: num(at(r, c.ot)),
      eveningStart: sheetTime(at(r, c.evening)), advanceLimit: num(at(r, c.limit)), job: at(r, c.job), start, end, note: at(r, c.note),
      current: !former && !end, advances: [], punches: [], marks: {}, payslips: [],
    });
  }
  if (!out.length) problems.push("تاب Data: مفيش موظفين");
  return out;
}

/* ───────── which period a row of another tab belongs to ───────── */
const inPeriod = (p: ArchivePeriod, date: string) => !!date && p.start <= date && (!p.end || date <= p.end);
export function periodByName(periods: ArchivePeriod[], name: string, date: string): ArchivePeriod | null {
  const n = normName(name);
  const same = periods.filter((p) => normName(p.name) === n);
  if (!same.length) return null;
  if (same.length === 1) return same[0];
  return same.find((p) => inPeriod(p, date)) ?? [...same].filter((p) => p.start <= date).sort((a, b) => b.start.localeCompare(a.start))[0] ?? same[0];
}
/** a short column title ("عبد الرحمن الاستاذ") against the full names of the people working that month */
export function periodByShort(periods: ArchivePeriod[], short: string, id: string, from: string, to: string): ArchivePeriod | null {
  const active = periods.filter((p) => p.start <= to && (!p.end || p.end >= from));
  const byId = id ? active.filter((p) => p.empNo === id) : [];
  const t = tokens(short.replace(/\d+$/, "").replace(/\s\d+\s*$/, ""));
  const fits = (p: ArchivePeriod) => { const full = tokens(p.name); return t.length > 0 && t.every((x) => full.includes(x)); };
  if (byId.length === 1 && (fits(byId[0]) || !t.length)) return byId[0];
  const named = active.filter(fits);
  if (named.length === 1) return named[0];
  const both = named.filter((p) => byId.includes(p));
  if (both.length === 1) return both[0];
  if (byId.length === 1) return byId[0];
  return null;
}

/* ───────── مسحوبات ───────── */
export function parseAdvances(rows: string[][], periods: ArchivePeriod[], problems: string[]) {
  const h = findRow(rows, (r) => r.includes("الاسم") && r.includes("التاريخ"));
  if (h < 0) { problems.push("تاب مسحوبات: مش لاقي العناوين"); return 0; }
  const head = rows[h];
  const c = { name: head.indexOf("الاسم"), amount: col(head, "مسحوبات"), pen: col(head, "الجزاء"), date: head.indexOf("التاريخ"), note: col(head, "ملاحظات") };
  let n = 0;
  const missing = new Set<string>();
  for (const r of rows.slice(h + 1)) {
    const name = String(r[c.name] ?? "").trim(), date = sheetDate(r[c.date]);
    const amount = num(r[c.amount]), penalty = num(r[c.pen]);
    if (!name || !date || (!amount && !penalty)) continue;
    const p = periodByName(periods, name, date);
    if (!p) { missing.add(name); continue; }
    p.advances.push({ date, amount, penalty, note: String(c.note >= 0 ? r[c.note] ?? "" : "").trim() });
    n++;
  }
  if (missing.size) problems.push(`مسحوبات لأسماء مش في تاب Data (اتسابت): ${[...missing].join("، ")}`);
  return n;
}

/* ───────── البصمات ───────── */
export function parsePunches(rows: string[][], periods: ArchivePeriod[], problems: string[]) {
  const h = findRow(rows, (r) => r.includes("اسم الموظف") && r.includes("وقت الحضور"));
  if (h < 0) { problems.push("تاب البصمات: مش لاقي العناوين"); return 0; }
  const head = rows[h].map((x) => String(x ?? "").trim());
  const c = { name: head.indexOf("اسم الموظف"), date: head.indexOf("تاريخ العمل"), in: head.indexOf("وقت الحضور"), out: head.indexOf("وقت الانصراف"), hours: head.indexOf("ساعات العمل"),
    mark: head.indexOf("فحص دوام"), late: head.indexOf("وقت التأخير"), ot: head.indexOf("وقت اضافي"), wage: head.indexOf("اليومية"), note: head.indexOf("ملاحظات") };
  const at = (r: string[], i: number) => (i >= 0 ? String(r[i] ?? "").trim() : "");
  let n = 0;
  const missing = new Set<string>();
  for (const r of rows.slice(h + 1)) {
    const name = at(r, c.name), date = sheetDate(at(r, c.date));
    if (!name || !date) continue;
    const p = periodByName(periods, name, date);
    if (!p) { missing.add(name); continue; }
    p.punches.push({ date, in: sheetTime(at(r, c.in)), out: sheetTime(at(r, c.out)), hours: sheetTime(at(r, c.hours)), late: sheetTime(at(r, c.late)), ot: num(at(r, c.ot)), mark: at(r, c.mark), wage: num(at(r, c.wage)), note: at(r, c.note) });
    n++;
  }
  if (missing.size) problems.push(`بصمات لأسماء مش في تاب Data (اتسابت): ${[...missing].join("، ")}`);
  return n;
}

/* ───────── شيتات الشهور: علامة كل يوم لكل موظف ───────── */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const isMonthTab = (name: string) => MONTHS.includes(name.trim().slice(0, 3));
export function parseMonth(tab: string, rows: string[][], periods: ArchivePeriod[], problems: string[]) {
  const h = findRow(rows, (r) => String(r[0] ?? "").trim() === "التاريخ");
  if (h < 0) return 0;
  const names = rows[h];
  const ids = rows[h + 1] && !sheetDate(rows[h + 1][0]) ? rows[h + 1] : [];
  const dates = rows.slice(h + 1).filter((r) => sheetDate(r[0]).length === 10);
  if (!dates.length) return 0;
  const days = dates.map((r) => sheetDate(r[0])).sort();
  const from = days[0], to = days[days.length - 1];
  let n = 0;
  const missing: string[] = [];
  for (let j = 2; j < names.length; j++) {
    const short = String(names[j] ?? "").replace(/\s+/g, " ").trim();
    if (!short || short === "ملاحظات") break;
    const p = periodByShort(periods, short, digits(String(ids[j] ?? "").trim()).replace(/^(\d+)\.0+$/, "$1"), from, to);
    if (!p) { missing.push(short); continue; }
    for (const r of dates) {
      const mark = String(r[j] ?? "").trim();
      if (mark) { p.marks[sheetDate(r[0])] = /^\d+(\.\d+)?$/.test(mark) && mark.includes(".") ? sheetTime(mark) : mark; n++; }
    }
  }
  if (missing.length) problems.push(`شيت ${tab}: أعمدة مش عارف أربطها بموظف (اتسابت): ${missing.join("، ")}`);
  return n;
}

/* ───────── الرواتب: قسيمة الشهر ───────── */
export function parsePayroll(rows: string[][], periods: ArchivePeriod[], problems: string[]) {
  const h = findRow(rows, (r) => r.includes("اسم الموظف") && r.some((x) => x.includes("الراتب")));
  if (h < 0) { problems.push("تاب الرواتب: مش لاقي العناوين"); return 0; }
  const head = rows[h].map((x) => String(x ?? "").trim());
  const cellNext = (label: string) => { for (const r of rows.slice(0, h + 1)) { const i = r.findIndex((x) => String(x).trim() === label); if (i >= 0) return String(r[i + 1] ?? "").trim(); } return ""; };
  const year = num(cellNext("السنة")) || new Date().getFullYear();
  const mon = num(cellNext("رواتب عن شهر"));
  if (!mon) { problems.push("تاب الرواتب: مش لاقي «رواتب عن شهر»"); return 0; }
  const month = `${year}-${pad(mon)}`;
  const nameAt = head.indexOf("اسم الموظف");
  const last = head.indexOf("ملاحظات") >= 0 ? head.indexOf("ملاحظات") : head.length - 1;
  let n = 0;
  const missing: string[] = [];
  for (const r of rows.slice(h + 1)) {
    const name = String(r[nameAt] ?? "").trim();
    if (!name || !/^\d+$/.test(digits(String(r[0] ?? "").trim()))) continue;
    const p = periodByName(periods, name, `${month}-28`);
    if (!p) { missing.push(name); continue; }
    const cells: [string, string][] = [];
    for (let j = nameAt + 1; j <= last; j++) {
      const label = head[j], v = String(r[j] ?? "").trim();
      if (!label || !v) continue;
      cells.push([label, /تاريخ/.test(label) ? sheetDate(v) || v : /ساعات تأخير/.test(label) ? sheetTime(v) : v]);
    }
    p.payslips = [...p.payslips.filter((x) => x.month !== month), { month, cells }];
    n++;
  }
  if (missing.length) problems.push(`رواتب لأسماء مش في تاب Data (اتسابت): ${missing.join("، ")}`);
  return n;
}

/** the whole workbook → one record per period; anything it could not place is listed, never guessed */
export function parseWorkbook(tabs: Map<string, string[][]>): SheetImport & { counts: { advances: number; punches: number; marks: number; payslips: number } } {
  const problems: string[] = [];
  const get = (name: string) => [...tabs.entries()].find(([k]) => k.trim() === name)?.[1];
  const data = get("Data");
  if (!data) return { periods: [], problems: ["الملف مافيهوش تاب «Data» (بيانات الموظفين)"], tabs: [...tabs.keys()], counts: { advances: 0, punches: 0, marks: 0, payslips: 0 } };
  const periods = parseData(data, problems);
  const adv = get("مسحوبات"), pun = get("البصمات"), pay = get("الرواتب");
  const counts = {
    advances: adv ? parseAdvances(adv, periods, problems) : 0,
    punches: pun ? parsePunches(pun, periods, problems) : 0,
    marks: [...tabs.entries()].filter(([k]) => isMonthTab(k)).reduce((s, [k, rows]) => s + parseMonth(k.trim(), rows, periods, problems), 0),
    payslips: pay ? parsePayroll(pay, periods, problems) : 0,
  };
  for (const p of periods) { p.advances.sort((a, b) => a.date.localeCompare(b.date)); p.punches.sort((a, b) => a.date.localeCompare(b.date)); }
  return { periods, problems, tabs: [...tabs.keys()], counts };
}

/** totals of one period for the screens */
export function archiveTotals(p: ArchivePeriod) {
  const advances = p.advances.reduce((s, a) => s + a.amount, 0), penalties = p.advances.reduce((s, a) => s + a.penalty, 0);
  const absent = Object.values(p.marks).filter((m) => m === "غ" || m === "غ غ").length;
  return { advances, penalties, absent };
}
