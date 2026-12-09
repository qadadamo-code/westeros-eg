/**
 * إشارة حالة الطباعة (Saqr 2026-12-09) على شاشة الكاشير وأجهزة الإدخال وشاشة المطبخ: الإنترنت، محطة الطباعة، وكل
 * طابعة في الفرع (من آخر شغل اتبعتلها). أخضر = كله تمام، أحمر = فيه مشكلة، والضغط عليها بيوضح المشكلة وفين وإيه الحل.
 * وكمان جهاز الكاشير الرئيسي بيربط المحطة اللي شغالة عليه لوحده أول ما يلاقيها (من غير خطوة الربط).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Printer, WifiOff, XCircle } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive, useSync } from "@/data/hooks";
import type { PrintJob } from "@/data/types";
import { cn } from "@/lib/cn";
import { listsOf } from "../lib";
import { useThisDevice } from "../devices/model";
import { printOf } from "./setup";
import { helperInfo, linkStation, listStations, stationAlive, type StationRow } from "./station";

type Level = "ok" | "warn" | "bad";
interface Row { label: string; level: Level; note: string }

const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  return m < 1 ? "دلوقتي" : m < 60 ? `من ${m} دقيقة` : `من ${Math.round(m / 60)} ساعة`;
};
const jobProblem = (j: PrintJob): string | null => {
  const age = Date.now() - Date.parse(j.updatedAt ?? j.createdAt);
  if (j.status === "failed") return /not reachable|timed out|refused|unreachable|No route|Errno 11[0-3]/i.test(j.error ?? "") ? "الطابعة مش متوصلة بالشبكة أو مقفولة أو الـ IP غلط" : `خطأ في الطباعة${j.error ? `: ${j.error}` : ""}`;
  if ((j.status === "queued" || j.status === "rendering") && age > 45_000) return "الشغل مستني من بدري وما اتطبعش (المحطة مش بتستلم)";
  if (j.status === "printing" && age > 90_000) return "المحطة استلمت الشغل وما ردتش";
  return null;
};

export function usePrintHealth() {
  const db = useDb();
  const sync = useSync();
  const { branchId } = useSession();
  const setup = printOf(listsOf(useLive("mfgSettings").data[0]), branchId);
  const me = useThisDevice();
  const [stations, setStations] = useState<StationRow[] | null>(null);
  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const linking = useRef(false);
  const on = !!setup.stationOn;
  useEffect(() => {
    if (!on) return;
    let off = false;
    const look = async () => {
      const since = new Date(Date.now() - 3 * 3600_000).toISOString();
      const [s, j] = await Promise.all([listStations(db).catch(() => null), db.list("printJobs", { where: { branchId }, gte: { createdAt: since } }).catch(() => null)]);
      if (off) return;
      if (s) setStations(s.filter((x) => !x.branchId || !branchId || x.branchId === branchId));
      if (j) setJobs(j);
      // الكاشير الرئيسي: المحطة شغالة على الجهاز ده ومش مربوطة؟ تتربط لوحدها
      if (s && !s.some(stationAlive) && me.data?.deviceKind === "main" && !linking.current) {
        const info = await helperInfo();
        if (info?.ok && !info.linked) {
          linking.current = true;
          await linkStation(db, branchId, me.data.name || "الكاشير الرئيسي", info.os ?? "windows").catch(() => undefined);
          linking.current = false;
        }
      }
    };
    void look();
    const t = setInterval(() => void look(), 15_000);
    return () => ((off = true), clearInterval(t));
  }, [db, branchId, on, me.data?.deviceKind, me.data?.name]);

  return useMemo(() => {
    const rows: Row[] = [];
    rows.push(sync.online ? { label: "الإنترنت", level: "ok", note: "متصل" } : { label: "الإنترنت", level: "bad", note: "الجهاز ده مش متصل بالإنترنت: الطلبات بتتحفظ عليه وبتتبعت أول ما النت يرجع، والطباعة مش هتوصل للمحطة لحد ما يرجع." });
    if (!on) {
      rows.push({ label: "محطة الطباعة", level: "warn", note: "مقفولة في اعدادات التشغيل: كل جهاز بيطبع من المتصفح على الطابعة المتعرفة عليه، وطلبيات المطبخ مش بتتطبع لوحدها." });
    } else if (stations) {
      const alive = stations.find(stationAlive);
      const last = stations.map((s) => s.lastSeen).filter(Boolean).sort().pop();
      rows.push(alive ? { label: "محطة الطباعة", level: "ok", note: `شغالة على «${alive.name}»` }
        : { label: "محطة الطباعة", level: "bad", note: stations.length ? `مش شغالة${last ? ` (آخر مرة ${ago(last)})` : ""}: اتأكد إن جهاز المحطة («${stations[0].name}») مفتوح ومتصل بالإنترنت. لو اتقفل، شغّله تاني والمحطة بتشتغل لوحدها مع ويندوز.` : "مفيش محطة متربطة بالفرع: شغّلها مرة واحدة على جهاز الكاشير الرئيسي من اعدادات التشغيل > الكاشير > الإعدادات." });
    }
    if (on) {
      for (const p of setup.printers) {
        const mine = jobs.filter((j) => j.printerId === p.id).sort((a, b) => (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt));
        const where = `${p.name}${p.ip ? ` (${p.ip})` : ""}`;
        if (!p.ip?.trim()) { rows.push({ label: where, level: "bad", note: "مالهاش IP: اكتبه في اعدادات التشغيل." }); continue; }
        const bad = mine.find((j) => jobProblem(j));
        const lastOk = mine.find((j) => j.status === "done");
        if (bad && (!lastOk || (bad.updatedAt ?? bad.createdAt) > (lastOk.updatedAt ?? lastOk.createdAt))) rows.push({ label: where, level: "bad", note: jobProblem(bad)! });
        else if (lastOk) rows.push({ label: where, level: "ok", note: `آخر طباعة تمام ${ago(lastOk.updatedAt ?? lastOk.createdAt)}` });
        else rows.push({ label: where, level: "warn", note: "ما اتبعتلهاش حاجة لسه النهارده: جرّبها من اعدادات التشغيل (تجربة طباعة)." });
      }
    }
    const level: Level = rows.some((r) => r.level === "bad") ? "bad" : rows.some((r) => r.level === "warn") && on ? "warn" : "ok";
    return { rows, level, on };
  }, [sync.online, on, stations, jobs, setup.printers]);
}

/** النقطة نفسها في هيدر الشاشة؛ الضغط يفتح التفاصيل */
export function PrintStatusChip({ className }: { className?: string }) {
  const h = usePrintHealth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [open]);
  const tone = h.level === "bad" ? "border-danger/50 bg-danger-soft text-danger" : h.level === "warn" ? "border-warn/50 bg-warn-soft text-warn" : "border-line bg-surface text-ok";
  const offline = h.rows[0]?.level === "bad";
  return (
    <div ref={ref} className={cn("relative", className)} data-print-status={h.level}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label="حالة الطباعة" aria-expanded={open}
        className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[12.5px] font-semibold", tone, h.level === "bad" && "animate-pulse")}>
        {offline ? <WifiOff className="size-4" /> : <Printer className="size-4" />}
        <span className={cn("size-2 rounded-full", h.level === "bad" ? "bg-danger" : h.level === "warn" ? "bg-warn" : "bg-ok")} />
        <span className="hidden sm:inline">{h.level === "bad" ? "مشكلة طباعة" : h.level === "warn" ? "الطباعة" : "الطباعة تمام"}</span>
      </button>
      {open ? (
        <div dir="rtl" className="absolute top-full z-50 mt-2 grid w-80 max-w-[85vw] gap-2 rounded-2xl border border-line bg-surface p-3 text-[13px] text-ink shadow-sf-lg [inset-inline-end:0]">
          <b className="text-[14px]">حالة الشبكة والطباعة</b>
          {h.rows.map((r) => (
            <div key={r.label} className="flex items-start gap-2">
              {r.level === "ok" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" /> : <XCircle className={cn("mt-0.5 size-4 shrink-0", r.level === "bad" ? "text-danger" : "text-warn")} />}
              <div className="min-w-0"><div className="font-semibold">{r.label}</div><div className="text-muted">{r.note}</div></div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
