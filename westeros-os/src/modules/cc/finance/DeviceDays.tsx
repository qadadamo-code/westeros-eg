/**
 * إقفال يوم الأجهزة من الحسابات (Saqr 2026-12-17): «إقفال اليوم» هنا كان صفحة مراجعة بس، ومش واضح منين يتقفل.
 * كل جهاز كاشير: يومه المفتوح من إمتى، آخر إقفال، وزرار يقفله (صلاحية «إقفال اليوم» أو الرقم السري لمدير عنده الصلاحية).
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarCheck, Landmark, MonitorSmartphone } from "lucide-react";
import { useApproval } from "@/auth/approval";
import { useDb, useLive } from "@/data/hooks";
import { formatStamp } from "@/lib/receipt/model";
import { Badge, Button, Card, Dialog, useToast } from "@/ui";
import { useDevices } from "@/modules/cc/devices/model";
import { boxOf } from "@/modules/pos/safeMoves";
import { closeDay, DayCloseError } from "@/modules/pos/dayClose";
import { closesForDevice, dayCloseOf, openDayStart } from "@/modules/pos/workDays";
import { GroupTitle } from "./ui";

const dayLabel = (day: string) => day.split("-").reverse().join("/");

export function DeviceDays({ branch }: { branch: string | null }) {
  const db = useDb();
  const approve = useApproval();
  const { toast } = useToast();
  const devices = useDevices().filter((r) => r.status === "active" && boxOf(r)?.deviceKind === "main" && boxOf(r)?.code && (!branch || r.branchId === branch));
  const closes = useLive("staffRequests", { where: { kind: "dayclose" } }).data.filter((r) => r.kind === "dayclose" && r.status !== "cancelled");
  const shifts = useLive("shifts", { where: { status: "open" } }).data;
  const [ask, setAsk] = useState<{ code: string; branchId: string; day: string; fromAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!devices.length) return null;

  const close = async () => {
    if (!ask) return;
    setBusy(true);
    try {
      const mine = closes.filter((r) => r.branchId === ask.branchId);
      const row = await closeDay(db, { branchId: ask.branchId, closes: mine, blockOpen: true, device: ask.code });
      toast({ tone: "success", title: `اتقفل يوم ${dayLabel(dayCloseOf(row).day)} للجهاز ${ask.code}`, description: "الفواتير بتترحّل للحسابات لوحدها دلوقتي، والكاش بيترحّل للخزينة من «حركة الصناديق»." });
      setAsk(null);
    } catch (e) {
      toast({ tone: "error", title: e instanceof DayCloseError ? e.message : "تعذر إقفال اليوم", description: e instanceof DayCloseError ? undefined : String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="grid gap-2.5">
      <GroupTitle>إقفال يوم الأجهزة</GroupTitle>
      <p className="text-[13px] text-muted">كل جهاز كاشير بيقفل يومه لوحده بالليل في الميعاد المتحدد، أو من زرار «إقفال اليوم» على الكاشير، أو من هنا. بعد الإقفال الفواتير بتترحّل للحسابات لوحدها.</p>
      <div className="grid gap-2.5 md:grid-cols-2">
        {devices.map((r) => {
          const code = String(boxOf(r)!.code).toUpperCase();
          const mine = closesForDevice(closes.filter((c) => c.branchId === r.branchId), code).sort((a, b) => (dayCloseOf(b).toAt > dayCloseOf(a).toAt ? 1 : -1));
          const open = openDayStart(mine);
          const last = mine[0] ? dayCloseOf(mine[0]) : null;
          const oldOpen = Date.now() - Date.parse(open.fromAt) > 24 * 3_600_000;
          const busyShift = shifts.some((s) => s.branchId === r.branchId && (s.device ?? "").toUpperCase() === code);
          return (
            <Card key={r.id} className="grid gap-2 p-4">
              <div className="flex items-center gap-2">
                <MonitorSmartphone className="size-5 text-brass" />
                <b className="text-[15px]">{boxOf(r)!.name || code}</b>
                <span className="num text-[12.5px] text-muted" dir="ltr">{code}</span>
                <Badge size="sm" tone={oldOpen ? "warn" : "neutral"} className="ms-auto">يوم {dayLabel(open.day)} مفتوح</Badge>
              </div>
              <div className="text-[13px] text-ink-2">
                مفتوح من <span className="num">{formatStamp(open.fromAt)}</span>
                {oldOpen ? <span className="font-semibold text-warning"> · أكتر من يوم من غير إقفال</span> : null}
              </div>
              <div className="text-[12.5px] text-muted">{last ? <>آخر إقفال: يوم {dayLabel(last.day)} · <span className="num">{formatStamp(last.toAt)}</span>{last.auto ? " (تلقائي)" : ""}</> : "لسه ما اتقفلش قبل كده"}</div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="danger" icon={<CalendarCheck />} disabled={busyShift} title={busyShift ? "فيه وردية مفتوحة على الجهاز ده" : undefined}
                  onClick={async () => { if (await approve({ kind: "day.close" }, `إقفال يوم الجهاز ${code}`)) setAsk({ code, branchId: r.branchId ?? "", day: open.day, fromAt: open.fromAt }); }}>
                  اقفل يوم {dayLabel(open.day)}
                </Button>
                <Link to="/finance/safe-moves"><Button size="sm" variant="secondary" icon={<Landmark />}>ترحيل الكاش للخزينة</Button></Link>
              </div>
              {busyShift ? <p className="text-[12px] text-muted">فيه وردية مفتوحة: الإقفال بيتعمل بعد ما تتقفل، أو لوحده بالليل.</p> : null}
            </Card>
          );
        })}
      </div>
      <Dialog open={!!ask} onClose={() => (busy ? undefined : setAsk(null))} size="sm" title={ask ? `إقفال يوم ${dayLabel(ask.day)} للجهاز ${ask.code}؟` : ""}
        description={ask ? `فواتير الجهاز من ${formatStamp(ask.fromAt)} لحد دلوقتي بتتحسب على يوم ${dayLabel(ask.day)}، ويومه الجديد بيبدأ من لحظة الإقفال.` : ""}
        footer={<div className="flex justify-end gap-2"><Button variant="ghost" disabled={busy} onClick={() => setAsk(null)}>رجوع</Button><Button variant="danger" loading={busy} icon={<CalendarCheck />} onClick={() => void close()}>اقفل اليوم</Button></div>}>
        <p className="text-[13px] text-muted">لو فيه فواتير مفتوحة في الفرع، الإقفال بيتمنع لحد ما تتقفل.</p>
      </Dialog>
    </section>
  );
}
