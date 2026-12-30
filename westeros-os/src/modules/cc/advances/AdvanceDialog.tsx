/**
 * الكاشير: «سلفة موظف» من الدرج (Mohammed 2026-12-12). يختار الموظف والمبلغ، وبعدين:
 *  - يبعت للموظف يوافق من موبايله (بيستنى هنا لحد ما يرد، من غير ريفرش)، أو
 *  - الموظف يدخل رقمه السري على جهاز الكاشير (Saqr 2026-12-18، كان المدير بالنيابة عنه).
 * Saqr 2026-12-24: الرقم السري يا رقم الموظف يا رقم مدير (صلاحية «الموافقة على سلف الموظفين من الدرج»)، واحد منهم بيكفي.
 * بعد الموافقة «اصرف» بيطلع الفلوس من الدرج ويترحّل على حساب سلف الموظف، وبيطبع وصل استلام يمضي عليه الموظف.
 */
import { useEffect, useMemo, useState } from "react";
import { Check, Hourglass, ShieldCheck, Smartphone, X } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive, useRepo, useRow } from "@/data/hooks";
import { listsOf } from "../lib";
import { memberCan } from "../perms";
import type { Membership, Shift } from "@/data/types";
import { formatMoney, type Units } from "@/lib/money";
import { Button, Dialog, PinPad, Select, useToast } from "@/ui";
import { MoneyKeypad } from "@/modules/pos/components/bits";
import { closeDayOf, useDayCloses } from "@/modules/pos/workDays";
import { advanceRules, askAdvance, payAdvance, type AdvanceData } from "./advance";
import { finEmployeeOf } from "../finance/posSync";

const egp = (u: Units) => formatMoney(u, { lang: "ar" });

export function AdvanceDialog({ shift, members, onClose, onPaid }: { shift: Shift; members: Membership[]; onClose: () => void; onPaid: (info: { employee: string; amount: Units; approver: string | null }) => void }) {
  const db = useDb();
  const repo = useRepo();
  const { staff, restaurant } = useSession();
  const { toast } = useToast();
  const lists = listsOf(useLive("mfgSettings").data[0] ?? null);
  const people = useMemo(() => members.filter((m) => m.active && m.role !== "owner").sort((a, b) => a.name.localeCompare(b.name, "ar")), [members]);
  const [memberId, setMemberId] = useState("");
  const [amount, setAmount] = useState<Units>(0);
  const [rule, setRule] = useState<{ problem: string | null; left: Units | null } | null>(null);
  const [reqId, setReqId] = useState<string | null>(null);
  const [mgr, setMgr] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const req = useRow("staffRequests", reqId).data;
  // Saqr 2026-12-24: يوم السلف بيخلص بإقفال اليوم بتاع الجهاز ده مش بالساعة
  const closes = useDayCloses(shift.branchId, shift.device);
  const pick = people.find((m) => m.id === memberId) ?? null;
  // Saqr 2026-12-30: اسم الموظف في السلفة (الوصل والإقرار) يتكتب كامل: الاسم في البطاقة، وإلا الأطول بين ملف الموظف وحسابه
  const [full, setFull] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    if (!memberId) return;
    let on = true;
    void db.list("hrDocs", { where: { kind: "file", memberId }, limit: 1 }).then(([f]) => {
      const card = ((f?.data as { cardName?: string } | undefined)?.cardName ?? "").trim();
      const doc = (f?.name ?? "").trim();
      if (on) setFull({ id: memberId, name: card || doc });
    }).catch(() => undefined);
    return () => { on = false; };
  }, [db, memberId]);
  const who = pick ? { ...pick, name: full?.id === pick.id && full.name.length > pick.name.trim().length ? full.name : pick.name } : null;

  useEffect(() => {
    if (!memberId) return setRule(null);
    let on = true;
    const t = setTimeout(() => void advanceRules(db, memberId, amount, closeDayOf(closes)).then((r) => on && setRule(r)).catch(() => undefined), 250);
    return () => { on = false; clearTimeout(t); };
  }, [db, memberId, amount, closes]);

  const base = async (): Promise<AdvanceData> => ({ name: who?.name ?? "", cashier: staff?.name ?? "", cashierId: staff?.id ?? null, finEmployeeId: await finEmployeeOf(db, memberId).catch(() => null), shiftId: shift.id, device: shift.device });
  const sendToEmployee = async () => {
    setBusy(true);
    try {
      const r = await askAdvance(db, { memberId, branchId: shift.branchId, amount, data: await base() });
      setReqId(r.id);
    } catch (e) {
      toast({ tone: "error", title: "ما اتبعتش", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  const pay = async (id: string | null, boss: { id: string; name: string } | null = null) => {
    const r = id ? await db.get("staffRequests", id) : null;
    if (!r) return;
    setBusy(true);
    try {
      await payAdvance(db, shift, r, boss?.id ?? null);
      toast({ tone: "success", title: `اتصرفت سلفة ${who?.name ?? ""}`, description: egp(r.amount) });
      onPaid({ employee: who?.name ?? "", amount: r.amount, approver: boss?.name ?? null });
    } catch (e) {
      toast({ tone: "error", title: "ما اتصرفتش", description: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };
  // Saqr 2026-12-18: موافقة الموظف نفسه برقمه السري على جهاز الكاشير
  const employeePin = async (pin: string) => {
    if (!restaurant || !memberId) return false;
    const m = await repo.auth.verifyPin(restaurant.id, memberId, pin).catch(() => null);
    if (m) {
      const r = await askAdvance(db, { memberId, branchId: shift.branchId, amount, data: await base(), onBehalf: { id: m.id, name: m.name } });
      await pay(r.id);
      return true;
    }
    // أو رقم المدير (Saqr 2026-12-24 20:40): صلاحية «الموافقة على سلف الموظفين من الدرج» في الأدوار
    const boss = await repo.auth.verifyAnyPin(restaurant.id, pin).catch(() => null);
    if (!boss) return setErr("الرقم السري غلط"), false;
    if (boss.role !== "owner" && !memberCan(boss, lists, "pos.advanceApprove")) return setErr(`${boss.name}: مش عنده صلاحية «الموافقة على سلف الموظفين من الدرج»`), false;
    const r = await askAdvance(db, { memberId, branchId: shift.branchId, amount, data: await base(), onBehalf: { id: boss.id, name: boss.name } });
    await pay(r.id, { id: boss.id, name: boss.name });
    return true;
  };

  const ready = !!memberId && amount > 0;
  const status = req?.status;
  return (
    <Dialog open onClose={onClose} size="md" title="سلفة موظف" description="بتطلع من الدرج وبتتخصم من مرتب الموظف">
      {reqId && req ? (
        <div className="grid gap-4 text-center">
          {status === "pending" ? <><Hourglass className="mx-auto size-10 text-gold" /><p className="text-[15px] font-semibold">مستنيين {who?.name} يوافق من موبايله على {egp(req.amount)}</p><p className="text-[13px] text-muted">الشاشة دي هتتحدث لوحدها أول ما يرد.</p>
            <div className="grid grid-cols-2 gap-2"><Button variant="secondary" icon={<ShieldCheck />} onClick={() => (setReqId(null), setMgr(true))}>رقم الموظف أو المدير هنا</Button><Button variant="ghost" icon={<X />} onClick={() => void db.update("staffRequests", req.id, { status: "cancelled" }).then(onClose)}>إلغاء الطلب</Button></div></> : null}
          {status === "approved" ? <><Check className="mx-auto size-10 text-ok" /><p className="text-[15px] font-semibold">{who?.name} وافق على {egp(req.amount)}</p><Button size="lg" loading={busy} onClick={() => void pay(req.id)}>اصرف وافتح الدرج</Button></> : null}
          {status === "declined" ? <><X className="mx-auto size-10 text-danger" /><p className="text-[15px] font-semibold">{who?.name} رفض السلفة</p><Button variant="secondary" onClick={onClose}>تمام</Button></> : null}
          {status === "used" ? <p className="text-[15px] font-semibold">اتصرفت.</p> : null}
        </div>
      ) : mgr ? (
        <div className="grid gap-3">
          <Steps at={1} />
          <p className="text-center text-[14px]"><b>{who?.name}</b> بيوافق على سلفة <b>{egp(amount)}</b></p>
          {rule?.problem ? <p className="rounded-lg bg-warn/10 px-3 py-2 text-[13px] text-warn">{rule.problem}. الحد مش بيسمح بالسلفة دي.</p> : null}
          <p className="text-center text-[13.5px] font-semibold">الرقم السري بتاع {who?.name} أو بتاع المدير</p>
          <PinPad onComplete={employeePin} error={err} size="md" disabled={!!rule?.problem} />
          <Button variant="ghost" onClick={() => setMgr(false)}>رجوع</Button>
        </div>
      ) : (
        <div className="grid gap-3">
          <Steps at={0} />
          <Select label="الموظف" value={memberId} onChange={(e) => setMemberId(e.target.value)} options={[{ value: "", label: "— اختار الموظف —" }, ...people.map((m) => ({ value: m.id, label: m.name }))]} />
          <MoneyKeypad value={amount} onChange={setAmount} />
          {rule?.problem ? <p className="rounded-lg bg-warn/10 px-3 py-2 text-[13px] text-warn">{rule.problem}</p> : rule?.left != null ? <p className="text-[13px] text-muted">المتاح له الشهر ده: {egp(rule.left)}</p> : null}
          <div className="grid grid-cols-2 gap-2">
            <Button icon={<Smartphone />} disabled={!ready || !!rule?.problem} loading={busy} onClick={() => void sendToEmployee()}>يوافق من موبايله</Button>
            <Button variant="secondary" icon={<ShieldCheck />} disabled={!ready || !!rule?.problem} onClick={() => setMgr(true)}>رقم الموظف أو المدير هنا</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** خطوات السلفة (Saqr 2026-12-24): المبلغ، موافقة الموظف أو المدير، الصرف والوصل */
function Steps({ at }: { at: number }) {
  const all = ["المبلغ", "موافقة الموظف أو المدير", "الصرف والوصل"];
  return (
    <ol className="flex flex-wrap items-center justify-center gap-1.5 text-[12px]">
      {all.map((t, i) => (
        <li key={t} className={i === at ? "rounded-full bg-gold/15 px-2.5 py-1 font-semibold text-gold" : i < at ? "rounded-full bg-ok/10 px-2.5 py-1 text-ok" : "rounded-full bg-surface-3 px-2.5 py-1 text-muted"}>{i + 1}. {t}</li>
      ))}
    </ol>
  );
}
