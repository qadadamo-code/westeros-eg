/**
 * Manager-PIN approvals for sensitive actions.
 *
 *   const approve = useApproval();
 *   const approver = await approve({ kind: "discount", pct: 15 }, L("خصم ١٥٪", "15% discount"));
 *   if (!approver) return;            // cancelled / denied
 *   // approver.id → store as discountApprovedBy; an audit_log row is already written
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { BellRing, Hourglass, ShieldCheck } from "lucide-react";
import { useRepo, useScope, makeDb, useLive } from "@/data/hooks";
import type { Membership } from "@/data/types";
import { useT } from "@/i18n/i18n";
import { Avatar, Button, Dialog, Input, PinPad, useToast } from "@/ui";
import { listsOf } from "@/modules/cc/lib";
import { notifyMembers } from "@/modules/cc/hall/staffPush";
import { approvalOf, firstRing, ownersOf, ringOf, type ApprovalData } from "@/modules/cc/approvals/remote";
import { cn } from "@/lib/cn";
import { authorize, approversFor, type Action, type Policy } from "./permissions";
import { ROLE_LABEL } from "./roles";
import { useSession } from "./session";

type Request = { action: Action; label: string; resolve: (m: Membership | null) => void };
const Ctx = createContext<((a: Action, label: string, policy?: Policy) => Promise<Membership | null>) | null>(null);

export function ApprovalProvider({ children }: { children: ReactNode }) {
  const repo = useRepo();
  const scope = useScope();
  const session = useSession();
  const { t, lang } = useT();
  const { toast } = useToast();
  const [req, setReq] = useState<Request | null>(null);
  const [roster, setRoster] = useState<Membership[]>([]);
  const [picked, setPicked] = useState<Membership | null>(null);
  const reqRef = useRef<Request | null>(null);
  // موافقة المدير من موبايله (Saqr 2026-12-04)
  const lists = listsOf(useLive("mfgSettings", undefined, { enabled: !!session.staff }).data[0] ?? null);
  const [everyone, setEveryone] = useState<Membership[]>([]);
  const [remoteId, setRemoteId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [remoteMsg, setRemoteMsg] = useState<string | null>(null);
  const remote = useLive("staffRequests", { where: { id: remoteId ?? "-" } }, { enabled: !!remoteId }).data.find((r) => r.id === remoteId) ?? null;
  const db = () => makeDb(repo, scope.restaurantId!, scope.branchId, scope.actorId);
  const appUrl = () => `${location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}/`;

  const request = useCallback(
    async (action: Action, label: string, policy?: Policy) => {
      const staff = session.staff;
      if (!staff || !scope.restaurantId) return null;
      const d = authorize(staff.role, action, policy);
      if (d.ok) return staff;
      if (d.needs === "denied") {
        toast({ title: t("approval.denied"), tone: "error" });
        return null;
      }
      const all = await repo.auth.pinRoster(scope.restaurantId).catch(() => [] as Membership[]); // the PIN pad shows even if the names fail to load
      const allowed = approversFor(action);
      const list = all.filter((m) => allowed.includes(m.role) && m.id !== staff.id);
      setRoster(list);
      setEveryone(all);
      setRemoteId(null);
      setRemoteMsg(null);
      setReason("");
      setPicked(list.length === 1 ? list[0] : null);
      return new Promise<Membership | null>((resolve) => {
        const r = { action, label, resolve };
        reqRef.current = r;
        setReq(r);
      });
    },
    [repo, scope.restaurantId, session.staff, toast, t],
  );

  const finish = (m: Membership | null) => {
    if (!m && remote && remote.status === "pending" && scope.restaurantId) void db().update("staffRequests", remote.id, { status: "cancelled" }).catch(() => undefined);
    setRemoteId(null);
    reqRef.current?.resolve(m);
    reqRef.current = null;
    setReq(null);
    setPicked(null);
  };

  const check = async (pin: string) => {
    if (!scope.restaurantId || !req) return false;
    // the PIN says who approves (Saqr 2026-12-04): no need to pick the name first; a picked name is only a fallback
    // for an old short PIN two people share
    let m = await repo.auth.verifyAnyPin(scope.restaurantId, pin).catch((e: { code?: string }) => {
      if (e?.code === "pin_locked") toast({ title: lang === "ar" ? "محاولات كتير غلط، استنى 30 ثانية" : "Too many wrong tries, wait 30 seconds", tone: "warn" });
      return null;
    });
    if (!m && picked) m = await repo.auth.verifyPin(scope.restaurantId, picked.id, pin);
    if (!m || m.id === session.staff?.id || !approversFor(req.action).includes(m.role)) return false;
    const db = makeDb(repo, scope.restaurantId, scope.branchId, scope.actorId);
    // the approval never waits on the log: a failed log write must not refuse a correct PIN (Saqr 2026-12-03)
    void db.audit(`approval.${req.action.kind}`, "approval", null, { action: req.action, label: req.label }, m.id).catch((e) => console.error("approval audit", e));
    setTimeout(() => finish(m), 350);
    return true;
  };

  const targets = req && session.staff ? firstRing(everyone, lists, approversFor(req.action), session.staff.id) : [];
  const askRemote = async () => {
    const staff = session.staff;
    if (!req || !staff || !scope.restaurantId || !targets.length) return;
    const ring = ringOf(lists, staff);
    const data: ApprovalData = { label: req.label, reason: reason.trim(), by: staff.name, byId: staff.id, to: targets, escalated: false, action: req.action as unknown as Record<string, unknown>, ringSec: ring.ringSec, onTimeout: ring.onTimeout, ringFrom: new Date().toISOString() };
    try {
      const row = await db().insert("staffRequests", { kind: "approval", memberId: staff.id, checkId: null, branchId: scope.branchId, status: "pending", amount: 0, data: data as unknown as Record<string, unknown>, createdBy: staff.id });
      setRemoteMsg(null);
      setRemoteId(row.id);
      void notifyMembers(repo, scope.restaurantId, targets, { title: `🔔 ${staff.name} طالب موافقتك`, body: `${req.label}${data.reason ? ` · ${data.reason}` : ""}`, url: appUrl(), tag: `approval-${row.id}` });
    } catch (e) {
      toast({ title: lang === "ar" ? "تعذر إرسال الطلب" : "Could not send", description: e instanceof Error ? e.message : String(e), tone: "error" });
    }
  };
  // the manager answered on his phone
  useEffect(() => {
    if (!remote || !req) return;
    const d = approvalOf(remote);
    if (remote.status === "approved" && d.approvedBy) {
      const m = everyone.find((x) => x.id === d.approvedBy!.id) ?? ({ id: d.approvedBy.id, name: d.approvedBy.name, role: d.approvedBy.role } as Membership);
      finish(m);
    } else if (remote.status === "declined") {
      setRemoteMsg(lang === "ar" ? `${d.decidedBy ?? "المدير"} رفض الطلب` : "The manager declined");
      setRemoteId(null);
    }
  }, [remote?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  // nobody answered within the role's ring time: on to the owner, or cancelled
  useEffect(() => {
    if (!remote || remote.status !== "pending" || !scope.restaurantId) return;
    const d = approvalOf(remote);
    const left = Date.parse(d.ringFrom) + d.ringSec * 1000 - Date.now();
    const t = setTimeout(() => {
      const owners = ownersOf(everyone, session.staff?.id ?? "").filter((id) => !d.to.includes(id));
      if (d.onTimeout === "owner" && !d.escalated && owners.length) {
        void db().update("staffRequests", remote.id, { data: { ...remote.data, to: owners, escalated: true, ringFrom: new Date().toISOString() } });
        void notifyMembers(repo, scope.restaurantId!, owners, { title: `🔔 ${d.by} طالب موافقة (المديرين ما ردوش)`, body: `${d.label}${d.reason ? ` · ${d.reason}` : ""}`, url: appUrl(), tag: `approval-${remote.id}` });
        setRemoteMsg(lang === "ar" ? "المديرين ما ردوش، الطلب اتبعت للمالك" : "No answer, sent to the owner");
      } else {
        void db().update("staffRequests", remote.id, { status: "cancelled" });
        setRemoteMsg(lang === "ar" ? "محدش رد، الطلب اتلغى" : "No answer, the request was cancelled");
        setRemoteId(null);
      }
    }, Math.max(0, left));
    return () => clearTimeout(t);
  }, [remote?.id, remote?.status, (remote?.data as { ringFrom?: string } | undefined)?.ringFrom]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Ctx.Provider value={request}>
      {children}
      <Dialog open={!!req} onClose={() => finish(null)} size="sm" title={t("approval.title")} description={req ? t("approval.body", { action: req.label }) : undefined}>
        <div className="grid gap-5 pt-2">
          {roster.length > 1 ? (
            <div>
              <p className="mb-2 text-[13px] font-semibold text-muted">{t("approval.pick")}</p>
              <div className="flex flex-wrap gap-2">
                {roster.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPicked(m)}
                    className={cn("flex min-h-11 items-center gap-2 rounded-full border py-1 ps-1 pe-3.5 text-[14px] font-semibold transition-colors", picked?.id === m.id ? "border-primary bg-primary-soft text-primary" : "border-line hover:bg-surface-2")}
                  >
                    <Avatar name={m.name} color={m.color} size="sm" />
                    {m.name}
                    <span className="text-[12px] font-medium text-muted">{ROLE_LABEL[m.role][lang]}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="grid gap-3">
            <p className="flex items-center justify-center gap-2 text-[14px] font-semibold">
              <ShieldCheck className="size-4 text-primary" aria-hidden />
              {picked ? picked.name : lang === "ar" ? "المدير يكتب الرقم السري بتاعه" : "A manager types their PIN"}
            </p>
            <PinPad key={picked?.id ?? "any"} onComplete={check} size="md" />
          </div>
          {targets.length ? (
            <div className="grid gap-2 border-t border-line pt-4">
              {remote && remote.status === "pending" ? (
                <>
                  <p className="flex items-center gap-2 rounded-xl bg-warn-soft px-3 py-2.5 text-[13.5px] font-semibold text-warn">
                    <Hourglass className="size-4 shrink-0 animate-pulse" />
                    {lang === "ar" ? `مستني ${approvalOf(remote).escalated ? "المالك" : "المدير"} يوافق من موبايله…` : "Waiting for the manager's phone…"}
                  </p>
                  <Button variant="ghost" size="sm" onClick={() => { void db().update("staffRequests", remote.id, { status: "cancelled" }); setRemoteId(null); }}>{lang === "ar" ? "إلغاء الطلب" : "Cancel the request"}</Button>
                </>
              ) : (
                <>
                  <Input label={lang === "ar" ? "السبب (بيظهر للمدير)" : "Reason (the manager sees it)"} value={reason} onChange={(e) => setReason(e.target.value)} />
                  <Button variant="secondary" icon={<BellRing />} onClick={() => void askRemote()}>{lang === "ar" ? "اطلب من المدير على موبايله" : "Ask the manager on their phone"}</Button>
                </>
              )}
              {remoteMsg ? <p className="text-center text-[13px] font-semibold text-muted">{remoteMsg}</p> : null}
            </div>
          ) : null}
        </div>
      </Dialog>
    </Ctx.Provider>
  );
}

export function useApproval() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApproval outside ApprovalProvider");
  return c;
}
