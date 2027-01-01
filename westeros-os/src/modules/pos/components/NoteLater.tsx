/** ملاحظة على الطلب كله وتأجيل التجهيز (Saqr 2027-01-01), from the cashier's «…» menu and the call center */
import { Clock } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "@/i18n/i18n";
import { cn } from "@/lib/cn";
import { Button, Dialog, Textarea } from "@/ui";
import { holdClock } from "../hold";

export function OrderNoteDialog({ open, initial, onClose, onSave }: { open: boolean; initial: string; onClose: () => void; onSave: (text: string) => void }) {
  const { L } = useT();
  const [text, setText] = useState(initial);
  useEffect(() => void (open && setText(initial)), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Dialog open={open} onClose={onClose} size="sm" title={L("ملاحظة على الطلب", "Order note")} description={L("بتطلع في المطبخ (الشاشة والورقة) على الطلب كله", "Shows in the kitchen on the whole order")}
      footer={<div className="flex justify-end gap-2">{initial ? <Button variant="ghost" onClick={() => onSave("")}>{L("امسح الملاحظة", "Clear")}</Button> : null}<Button onClick={() => onSave(text)} disabled={!text.trim() && !initial}>{L("حفظ", "Save")}</Button></div>}>
      <Textarea autoFocus rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={L("مثلاً: الطلب كله بدون بصل، تغليف هدية…", "e.g. no onions on anything")} aria-label={L("الملاحظة", "Note")} />
    </Dialog>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

export function LaterDialog({ open, initial, onClose, onSave }: { open: boolean; initial: Date | null; onClose: () => void; onSave: (at: Date | null) => void }) {
  const { L } = useT();
  const [day, setDay] = useState<0 | 1>(0);
  const [time, setTime] = useState("");
  useEffect(() => {
    if (!open) return;
    const base = initial ?? new Date(Date.now() + 60 * 60_000);
    const today = new Date();
    setDay(base.toDateString() === today.toDateString() ? 0 : 1);
    setTime(`${pad(base.getHours())}:${pad(base.getMinutes())}`);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = (() => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(time);
    if (!m) return null;
    const d = new Date();
    d.setDate(d.getDate() + day);
    d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    return d;
  })();
  const past = !!at && at.getTime() <= Date.now();
  const quick = (min: number) => {
    const d = new Date(Date.now() + min * 60_000);
    setDay(d.toDateString() === new Date().toDateString() ? 0 : 1);
    setTime(`${pad(d.getHours())}:${pad(d.getMinutes())}`);
  };
  return (
    <Dialog open={open} onClose={onClose} size="sm" title={L("تأجيل الطلب", "Schedule the order")} description={L("الطلب بيدخل المطبخ وعليه «⏰ جاهز الساعة …». ابعته وقت ما بدك، وإذا ما انبعت بيدخل لحاله قبل الموعد بـ20 دقيقة", "Shows the ready time in the kitchen; send it any time, or it goes in by itself 20 minutes before")}
      footer={<div className="flex justify-end gap-2">{initial ? <Button variant="ghost" onClick={() => onSave(null)}>{L("إلغاء التأجيل", "Unschedule")}</Button> : null}<Button icon={<Clock className="size-4" />} disabled={!at || past} onClick={() => at && onSave(at)}>{at && !past ? L(`جاهز الساعة ${holdClock(at)}`, `Ready at ${holdClock(at)}`) : L("أجّل", "Schedule")}</Button></div>}>
      <div className="grid gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[30, 60, 90, 120, 180].map((m) => (
            <button key={m} type="button" onClick={() => quick(m)} className="num h-10 rounded-full border border-line px-3.5 text-[14px] font-semibold hover:bg-surface-2">
              {m < 60 ? L(`بعد ${m} دقيقة`, `+${m} min`) : L(`بعد ${m / 60} ساعة`, `+${m / 60} h`)}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[auto_1fr] items-center gap-2">
          <div className="flex rounded-xl border border-line p-0.5">
            {([0, 1] as const).map((d) => (
              <button key={d} type="button" onClick={() => setDay(d)} className={cn("h-10 rounded-lg px-3 text-[14px] font-semibold", day === d ? "bg-primary text-white" : "text-muted")}>
                {d === 0 ? L("النهارده", "Today") : L("بكرة", "Tomorrow")}
              </button>
            ))}
          </div>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label={L("الساعة", "Time")} className="num h-11 rounded-xl border border-line bg-surface px-3 text-[16px] outline-none focus:border-primary" />
        </div>
        {past ? <p className="text-[13px] font-medium text-danger">{L("الوقت ده فات", "That time has passed")}</p> : null}
      </div>
    </Dialog>
  );
}
