/**
 * تنبيه الترحيل (Saqr 2026-12-14): الترحيل بيشتغل لوحده أول ما اليوم يتقفل على أي جهاز مدير أو محاسب فاتح السيستم،
 * ولو في فاتورة أو حركة ما اترحلتش (حساب مش مربوط، تاريخ مقفول...) بيطلع بوب أب بالسبب لحد ما يتحل أو «شفتها».
 */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import { useSession } from "@/auth/session";
import { Button, Dialog } from "@/ui";
import { FINANCE_ON } from "./flag";
import { useShiftSyncState } from "./useStockSync";

const WRITERS = new Set(["owner", "admin", "manager", "accountant"]);
const KEY = "westeros.postingAck";
const seenOf = () => { try { return sessionStorage.getItem(KEY) ?? ""; } catch { return ""; } };

export function PostingAlert() {
  const { role } = useSession();
  return FINANCE_ON && role && WRITERS.has(role) ? <Inner /> : null;
}
function Inner() {
  const s = useShiftSyncState();
  const nav = useNavigate();
  const [, bump] = useState(0);
  const sig = s.problems.join("|");
  if (!s.problems.length || seenOf() === sig) return null;
  const ack = () => { try { sessionStorage.setItem(KEY, sig); } catch { /* private mode */ } bump((n) => n + 1); };
  return (
    <Dialog open onClose={ack} size="sm" title="⚠️ في حاجات ما اترحلتش للحسابات"
      footer={<div className="flex w-full gap-2"><Button className="flex-1" variant="secondary" onClick={ack}>شفتها</Button><Button className="flex-1" onClick={() => { ack(); nav("/finance/pos-audit"); }}>افتح تدقيق الورديات</Button></div>}>
      <p className="mb-3 text-[13.5px] text-ink-2">الترحيل بيحاول تاني لوحده مع كل حركة. صلّح السبب وهي بتترحل لحالها.</p>
      <ul className="grid max-h-[50vh] gap-2 overflow-auto">
        {s.problems.slice(0, 30).map((p, i) => (
          <li key={i} className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-[13.5px]"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />{p}</li>
        ))}
      </ul>
      {s.problems.length > 30 ? <p className="mt-2 text-[12.5px] text-muted">و{s.problems.length - 30} كمان</p> : null}
    </Dialog>
  );
}
