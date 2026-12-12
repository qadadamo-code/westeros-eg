/**
 * اعتماد أجهزة الموظفين (Mohammed 2026-12-12): موظف طلب يدخل من جهاز جديد = بوب آب للإدارة على أي صفحة،
 * فيه مين، الجهاز، ورقم الموبايل، وزرارين اعتمد / ارفض، زي طلبات موافقة الإدارة. الموظف بيفتح عنده لوحده.
 */
import { useEffect, useState } from "react";
import { Check, Smartphone, X } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { StaffRequest } from "@/data/types";
import { Button, Dialog, useToast } from "@/ui";
import { listsOf } from "../lib";
import { memberCan } from "../perms";
import { ring } from "../approvals/ApprovalInbox";
import { approveDevice, declineDevice, USER_DEVICE, userDeviceOf } from "./staffDevice";

const hm = (iso: string) => new Intl.DateTimeFormat("ar-EG", { timeZone: "Africa/Cairo", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
/** «بعدين» on this screen: shown again after a reload or when a new one comes */
// X / «بعدين» is remembered on this device (Saqr 2026-12-12: closing Khaled's request brought it back on every
// refresh); the request keeps waiting on الموارد البشرية ← أجهزة الموظفين
const LATER = "westeros.deviceAskLater";
const later = new Set<string>((() => { try { return (localStorage.getItem(LATER) ?? "").split(",").filter(Boolean); } catch { return []; } })());
const putLater = (id: string) => { later.add(id); try { localStorage.setItem(LATER, [...later].slice(-100).join(",")); } catch { /* private mode */ } };

export function DeviceApprovalPrompt() {
  const { staff } = useSession();
  const lists = listsOf(useLive("mfgSettings").data[0] ?? null);
  const can = !!staff && (staff.role === "owner" || staff.role === "admin" || (staff.role === "manager" && memberCan(staff, lists, "hr.approve")));
  const live = useLive("staffRequests", { where: { kind: USER_DEVICE, status: ["pending", "active"] } }, { enabled: can }).data;
  // an employee with an approved device can't get another until it is unbound: their old waiting requests don't pop up
  const bound = new Set(live.filter((r) => r.status === "active").map((r) => r.memberId));
  const rows = live.filter((r) => r.status === "pending" && !bound.has(r.memberId));
  const [, bump] = useState(0);
  // a device that registered by itself while the lock is off waits quietly on the devices page
  // one ask per employee: their NEWEST request is the phone in their hand now (approving an older one from another
  // browser left the phone they hold waiting, Saqr 2026-12-12)
  const newest = new Map<string, StaffRequest>();
  for (const r of rows) if (r.kind === USER_DEVICE && r.status === "pending" && !userDeviceOf(r).auto && r.memberId && (!newest.has(r.memberId) || newest.get(r.memberId)!.createdAt < r.createdAt)) newest.set(r.memberId, r);
  const asks = [...newest.values()].filter((r) => !later.has(r.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  // the list can open from this device's saved copy, where an approved request still looks pending: ask the database
  // about the request before showing it (Saqr 2026-12-12: Khaled's approved request popped up on every refresh)
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const db = useDb();
  const first = asks.find((r) => checked[r.id] !== false) ?? null;
  useEffect(() => {
    if (!first || first.id in checked) return;
    void db.get("staffRequests", first.id).then((cur) => setChecked((c) => ({ ...c, [first.id]: cur?.status === "pending" }))).catch(() => setChecked((c) => ({ ...c, [first.id]: true })));
  }, [first?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const req = first && checked[first.id] ? first : null;
  useEffect(() => {
    if (!req) return;
    ring();
    const t = setInterval(ring, 4000);
    return () => clearInterval(t);
  }, [req?.id]);
  if (!req) return null;
  return <Ask key={req.id} req={req} all={rows} more={asks.length - 1} onLater={() => { for (const r of rows) if (r.memberId === req.memberId) putLater(r.id); bump((n) => n + 1); }} />;
}

function Ask({ req, all, more, onLater }: { req: StaffRequest; all: StaffRequest[]; more: number; onLater: () => void }) {
  const db = useDb();
  const { staff } = useSession();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<"ok" | "no" | null>(null);
  const d = userDeviceOf(req);
  const [now, setNow] = useState("");
  useEffect(() => {
    if (req.memberId) void db.get("memberships", req.memberId).then((m) => setName(m?.name ?? "")).catch(() => undefined);
    if (req.memberId) void db.list("staffRequests", { where: { kind: USER_DEVICE, memberId: req.memberId, status: "active" } }).then((r) => setNow(r[0] ? userDeviceOf(r[0]).label || "جهاز" : "")).catch(() => undefined);
  }, [req.memberId, db]);
  const go = async (ok: boolean) => {
    setBusy(ok ? "ok" : "no");
    try {
      const cur = await db.get("staffRequests", req.id).catch(() => null);
      if (cur && cur.status !== "pending") return toast({ tone: "warn", title: "حد تاني رد على الطلب ده" });
      if (ok) await approveDevice(db, all.length ? all : await db.list("staffRequests", { where: { kind: USER_DEVICE, memberId: req.memberId } }), req, staff?.name ?? "");
      else await declineDevice(db, req, staff?.name ?? "");
      toast({ tone: ok ? "success" : "warn", title: ok ? `اتعتمد جهاز ${name}` : `اترفض جهاز ${name}` });
    } catch (e) {
      toast({ tone: "error", title: "ما اتسجلش", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(null);
    }
  };
  return (
    <Dialog open onClose={onLater} size="sm" title={d.change ? "طلب تغيير جهاز" : "طلب اعتماد جهاز"} description={more > 0 ? `وفيه ${more} طلب تاني مستني` : undefined}
      footer={<div className="grid w-full grid-cols-[1fr_1fr_auto] gap-2">
        <Button icon={<Check />} loading={busy === "ok"} disabled={!!busy} onClick={() => void go(true)}>اعتمد</Button>
        <Button variant="danger-soft" icon={<X />} loading={busy === "no"} disabled={!!busy} onClick={() => void go(false)}>ارفض</Button>
        <Button variant="ghost" disabled={!!busy} onClick={onLater}>بعدين</Button>
      </div>}>
      <div className="grid gap-2 rounded-2xl border border-line bg-surface-2 p-4 text-[14.5px]">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><Smartphone className="size-5" /></span>
          <div className="grid">
            <b className="text-[16px]">{name || "موظف"}</b>
            <span className="text-[13px] text-muted">{d.label || "جهاز"} · <span className="num">{hm(req.createdAt)}</span></span>
          </div>
        </div>
        {d.phone ? <div className="flex items-center justify-between gap-2 border-t border-line pt-2"><span className="text-muted">رقم الموبايل اللي كتبه</span><span className="num" dir="ltr">{d.phone} {d.phoneOk ? "✓" : ""}</span></div> : null}
        {d.phone && !d.phoneOk ? <p className="text-[12.5px] text-warn">مفيش رقم موبايل متسجل للموظف ده نقارنه بيه.</p> : null}
        {now ? <div className="flex items-center justify-between gap-2 border-t border-line pt-2"><span className="text-muted">جهازه المعتمد دلوقتي</span><span>{now}</span></div> : null}
        {now || d.change ? <p className="text-[12.5px] text-muted">لو اعتمدت الجديد، جهازه القديم هيقف. لو مش عايزه اضغط «ارفض». «بعدين» بتسيبه مستني في أجهزة الموظفين ومش هيطلعلك تاني هنا.</p> : <p className="text-[12.5px] text-muted">«بعدين» بتسيبه مستني في أجهزة الموظفين ومش هيطلعلك تاني هنا.</p>}
      </div>
    </Dialog>
  );
}
