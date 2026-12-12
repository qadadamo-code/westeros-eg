/** موبايل الموظف: الكاشير طالب يصرفله سلفة. بتظهر على أي صفحة مع رنة، ويوافق بالرقم السري أو يرفض (Mohammed 2026-12-12). */
import { useEffect, useState } from "react";
import { Wallet } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive, useRepo } from "@/data/hooks";
import type { StaffRequest } from "@/data/types";
import { formatMoney } from "@/lib/money";
import { Button, Dialog, PinPad, useToast } from "@/ui";
import { ring } from "../approvals/ApprovalInbox";
import { ADVANCE, advanceOf, answerAdvance } from "./advance";

const answered = new Set<string>();

export function AdvancePrompt() {
  const { staff } = useSession();
  const rows = useLive("staffRequests", { where: { kind: ADVANCE, memberId: staff?.id ?? "-", status: "pending" } }, { enabled: !!staff }).data;
  const req = rows.filter((r) => r.kind === ADVANCE && r.memberId === staff?.id && r.status === "pending" && !answered.has(r.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  useEffect(() => {
    if (!req) return;
    ring();
    const t = setInterval(ring, 3000);
    return () => clearInterval(t);
  }, [req?.id]);
  return req ? <Ask key={req.id} req={req} /> : null;
}

function Ask({ req }: { req: StaffRequest }) {
  const db = useDb();
  const repo = useRepo();
  const { staff, restaurant } = useSession();
  const { toast } = useToast();
  const d = advanceOf(req);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const approve = async (pin: string) => {
    if (!staff || !restaurant) return false;
    const m = await repo.auth.verifyPin(restaurant.id, staff.id, pin).catch(() => null);
    if (!m) return setErr("الرقم السري غلط"), false;
    answered.add(req.id);
    await answerAdvance(db, req, true);
    toast({ tone: "success", title: "وافقت على السلفة", description: "استلمها من الكاشير" });
    return true;
  };
  const decline = async () => {
    setBusy(true);
    try {
      answered.add(req.id);
      await answerAdvance(db, req, false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={() => undefined} size="sm" title="سلفة من الكاشير" description={`الكاشير ${d.cashier || ""} عايز يصرفلك سلفة`}>
      <div className="grid gap-4">
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface-2 p-4">
          <span className="grid size-11 place-items-center rounded-xl bg-brand/10 text-brand"><Wallet className="size-5" /></span>
          <div className="grid"><span className="text-[13px] text-muted">المبلغ</span><b className="num text-[22px]">{formatMoney(req.amount, { lang: "ar" })}</b></div>
        </div>
        {d.note ? <p className="text-[13.5px] text-muted">{d.note}</p> : null}
        <p className="text-center text-[13.5px] font-semibold">اكتب الرقم السري بتاعك للموافقة (السلفة بتتخصم من مرتبك)</p>
        <PinPad onComplete={approve} error={err} size="md" />
        <Button variant="secondary" block loading={busy} onClick={() => void decline()}>رفض</Button>
      </div>
    </Dialog>
  );
}
