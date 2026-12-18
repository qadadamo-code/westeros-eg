/** زيارة المدير لجهاز عليه وردية كاشير تاني (Saqr 2026-12-18): للموافقات وقفل الوردية بس، وبعدها الجهاز يرجع لصاحب الوردية لوحده */
import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { useSession } from "@/auth/session";
import { setShiftVisit, shiftVisit } from "@/auth/shiftLock";
import { useDb, useLive } from "@/data/hooks";
import { Button, useToast } from "@/ui";

const IDLE_MS = 3 * 60_000;

export function ShiftVisitBar() {
  const { staff, lock } = useSession();
  const visit = shiftVisit();
  const on = !!visit && !!staff && staff.id === visit.managerId;
  const db = useDb();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const { toast } = useToast();
  const shift = useLive("shifts", { where: { id: visit?.shiftId ?? "-" } }, { enabled: on }).data[0] ?? null;
  const done = useRef(false);

  const leave = (why: string) => {
    if (!visit || done.current) return;
    done.current = true;
    void db.audit("shift.manager_leave", "shifts", visit.shiftId, { manager: visit.managerId, owner: visit.ownerId, device: visit.device, why }).catch(() => undefined);
    lock();
  };

  // مسجّل مرة واحدة لكل زيارة
  useEffect(() => {
    if (!on || !visit || (visit as { audited?: boolean }).audited) return;
    setShiftVisit({ ...visit, audited: true } as typeof visit);
    void db.audit("shift.manager_enter", "shifts", visit.shiftId, { manager: visit.managerId, owner: visit.ownerId, device: visit.device }).catch(() => undefined);
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps

  // شاشات الكاشير والوردية بس
  useEffect(() => {
    if (on && !pathname.startsWith("/pos")) nav("/pos", { replace: true });
  }, [on, pathname, nav]);

  // الوردية اتقفلت: الجهاز رجع فاضي لشاشة الدخول
  useEffect(() => {
    if (!on || !shift || shift.status !== "closed") return;
    toast({ tone: "success", title: "الوردية اتقفلت", description: "الجهاز رجع لشاشة الدخول، الكاشير الجاي يفتح وردية جديدة." });
    leave("closed");
  }, [on, shift?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // من غير لمس ٣ دقايق: يرجع لصاحب الوردية
  useEffect(() => {
    if (!on) return;
    let t = setTimeout(() => leave("idle"), IDLE_MS);
    const poke = () => {
      clearTimeout(t);
      t = setTimeout(() => leave("idle"), IDLE_MS);
    };
    window.addEventListener("pointerdown", poke);
    window.addEventListener("keydown", poke);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointerdown", poke);
      window.removeEventListener("keydown", poke);
    };
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!on) done.current = false;
  }, [on]);

  if (!on || !visit) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-[85] flex justify-center px-4">
      <div className="pointer-events-auto flex max-w-full items-center gap-3 rounded-2xl border border-warn/50 bg-surface/95 py-2 ps-3 pe-2 shadow-sf-lg backdrop-blur">
        <ShieldCheck className="size-5 shrink-0 text-warn" />
        <p className="min-w-0 text-[13px] leading-snug">
          <b>دخول مدير على وردية {visit.ownerName || "الكاشير"}</b>
          <span className="block text-muted">للموافقات أو قفل الوردية بس، والجهاز بيرجع لوحده بعد ٣ دقايق من غير لمس</span>
        </p>
        <Button size="sm" variant="outline" onClick={() => leave("button")}>رجّع الجهاز</Button>
      </div>
    </div>
  );
}
