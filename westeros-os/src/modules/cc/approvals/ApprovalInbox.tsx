/**
 * موبايل المدير (Saqr 2026-12-04): طلب موافقة جاله بيظهر على أي صفحة مع رنة كل 3 ثواني (وإشعار لو الموبايل مقفول):
 * مين طلب، الطلب، السبب، والوقت، ويوافق بالرقم السري بتاعه أو يرفض.
 */
import { useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useSession } from "@/auth/session";
import { approversFor, type Action } from "@/auth/permissions";
import { useDb, useLive, useRepo } from "@/data/hooks";
import type { StaffRequest } from "@/data/types";
import { Button, Dialog, PinPad, useToast } from "@/ui";
import { pushSupported, subscribeStaff } from "../hall/staffPush";
import { listsOf } from "../lib";
import { memberCan } from "../perms";
import { approvalOf, fresh } from "./remote";

function ring() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [1175, 880, 1175, 880].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.15);
      g.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + i * 0.15 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.15 + 0.13);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.15);
      o.stop(ctx.currentTime + i * 0.15 + 0.14);
    });
    setTimeout(() => void ctx.close(), 900);
  } catch {
    /* no sound */
  }
}

const hm = (iso: string) => new Intl.DateTimeFormat("ar-EG", { timeZone: "Africa/Cairo", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

export function ApprovalInbox() {
  const { staff, restaurant, branchId } = useSession();
  const repo = useRepo();
  const lists = listsOf(useLive("mfgSettings").data[0] ?? null);
  const can = !!staff && (staff.role === "owner" || staff.role === "admin" || staff.role === "manager");
  const rows = useLive("staffRequests", { where: { kind: "approval", status: "pending" } }, { enabled: can }).data;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!can) return;
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, [can]);
  const mine = rows.filter((r) => r.kind === "approval" && r.status === "pending" && staff && approvalOf(r).to.includes(staff.id) && approversFor(approvalOf(r).action as unknown as Action).includes(staff.role as never) && fresh(r, now));
  const req = mine.sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null;
  // a manager who receives approvals gets the push on his phone even when it is locked
  const subbed = useRef(false);
  const receives = can && memberCan(staff, lists, "approve.remote");
  useEffect(() => {
    if (!receives || !staff || !restaurant || subbed.current || !pushSupported()) return;
    const go = () => {
      if (subbed.current || Notification.permission !== "granted") return;
      subbed.current = true;
      void subscribeStaff(repo, restaurant.id, branchId, staff.id, "radio").then((ok) => void (subbed.current = ok));
    };
    go();
    const ask = () => void (Notification.permission === "default" ? Notification.requestPermission().then(go) : go());
    window.addEventListener("pointerdown", ask, { once: true });
    return () => window.removeEventListener("pointerdown", ask);
  }, [receives, staff, restaurant, branchId, repo]);
  useEffect(() => {
    if (!req) return;
    ring();
    const t = setInterval(ring, 3000);
    return () => clearInterval(t);
  }, [req?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return req ? <Ask key={req.id} req={req} more={mine.length - 1} /> : null;
}

function Ask({ req, more }: { req: StaffRequest; more: number }) {
  const db = useDb();
  const repo = useRepo();
  const { staff, restaurant } = useSession();
  const { toast } = useToast();
  const d = approvalOf(req);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const approve = async (pin: string) => {
    if (!staff || !restaurant) return false;
    const m = await repo.auth.verifyPin(restaurant.id, staff.id, pin).catch(() => null);
    if (!m) {
      setErr("الرقم السري غلط");
      return false;
    }
    const cur = await db.get("staffRequests", req.id);
    if (!cur || cur.status !== "pending") {
      toast({ title: "الطلب اتلغى أو حد تاني رد عليه", tone: "warn" });
      return true;
    }
    await db.update("staffRequests", req.id, { status: "approved", data: { ...req.data, approvedBy: { id: staff.id, name: staff.name, role: staff.role }, decidedBy: staff.name, decidedAt: new Date().toISOString() } });
    void db.audit(`approval.${String(d.action.kind ?? "action")}`, "approval", null, { action: d.action, label: d.label, remote: true, requestedBy: d.by, reason: d.reason }, staff.id).catch(() => undefined);
    toast({ tone: "success", title: "تمت الموافقة" });
    return true;
  };
  const decline = async () => {
    if (!staff) return;
    setBusy(true);
    try {
      await db.update("staffRequests", req.id, { status: "declined", data: { ...req.data, decidedBy: staff.name, decidedAt: new Date().toISOString() } });
      void db.audit(`approval.declined`, "approval", null, { action: d.action, label: d.label, remote: true, requestedBy: d.by, reason: d.reason }, staff.id).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={() => undefined} size="sm" title="طلب موافقة" description={more > 0 ? `وفيه ${more} طلب تاني مستني` : undefined}>
      <div className="grid gap-4">
        <div className="grid gap-1.5 rounded-2xl border border-line bg-surface-2 p-3 text-[14.5px]">
          <div className="flex items-center gap-2 text-[16px] font-bold"><ShieldCheck className="size-5 text-primary" />{d.label}</div>
          <div><span className="text-muted">طلب من: </span><b>{d.by}</b> · <span className="num text-muted">{hm(req.createdAt)}</span></div>
          <div><span className="text-muted">السبب: </span>{d.reason || <span className="text-muted">ما اتكتبش سبب</span>}</div>
          {d.escalated ? <div className="text-[12.5px] font-semibold text-warn">المديرين ما ردوش فالطلب اتبعت للمالك</div> : null}
        </div>
        <p className="text-center text-[13.5px] font-semibold">اكتب الرقم السري بتاعك للموافقة</p>
        <PinPad onComplete={approve} error={err} size="md" />
        <Button variant="secondary" block loading={busy} onClick={() => void decline()}>رفض</Button>
      </div>
    </Dialog>
  );
}
