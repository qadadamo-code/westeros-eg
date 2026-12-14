/**
 * جرس مركز التنبيهات في الشريط العلوي (Saqr 2026-12-14): رقم باللي محتاج يتشاف، لون الرقم بأعلى أولوية، والقائمة مترتبة
 * عاجل ← مهم ← للعلم. «شفتها» بتخفي التنبيه على الجهاز ده لحد ما يتغير (صنف جديد، رقم جديد). الصلاحية والحدود
 * القريبة بتطلع كمان كرسالة أول ما السيستم يفتح (مرة في اليوم لكل موظف، أو لو ظهر جديد).
 */
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { Bell, BellRing, Check, CheckCheck, ChevronLeft } from "lucide-react";
import { useSession } from "@/auth/session";
import { cn } from "@/lib/cn";
import { Button, Dialog, EmptyState, IconButton, Popover } from "@/ui";
import { LEVEL, useCenterAlerts, type CenterAlert } from "./useCenter";

const KEY = "westeros.alertsSeen";
type Seen = Record<string, string>;
const read = (who: string): Seen => { try { return JSON.parse(localStorage.getItem(`${KEY}.${who}`) ?? "{}") as Seen; } catch { return {}; } };
const write = (who: string, s: Seen) => { try { localStorage.setItem(`${KEY}.${who}`, JSON.stringify(s)); } catch { /* private mode */ } };

function useSeen() {
  const { staff } = useSession();
  const who = staff?.id ?? "owner";
  const [seen, setSeen] = useState<Seen>(() => read(who));
  const mark = (list: CenterAlert[]) => { const next = { ...read(who) }; for (const a of list) next[a.id] = a.sig; write(who, next); setSeen(next); };
  return { seen, mark, isNew: (a: CenterAlert) => seen[a.id] !== a.sig };
}

function Row({ a, onOpen, onAck }: { a: CenterAlert; onOpen: () => void; onAck?: () => void }) {
  return (
    <li className="group flex items-stretch gap-2 rounded-xl border border-line bg-surface px-2.5 py-2 transition-colors hover:bg-surface-2">
      <span className="w-1 shrink-0 rounded-full" style={{ background: LEVEL[a.level].color }} />
      <button type="button" className="min-w-0 flex-1 text-start" onClick={onOpen}>
        <span className="flex items-center gap-2">
          <b className="text-[14px] leading-snug">{a.title}</b>
        </span>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">{a.detail}</span>
        <span className="mt-1 flex items-center gap-1.5 text-[11.5px] font-semibold" style={{ color: LEVEL[a.level].color }}>{LEVEL[a.level].label} · <span className="text-muted">{a.group}</span></span>
      </button>
      <span className="flex shrink-0 flex-col items-center justify-between gap-1">
        {onAck ? <Button size="sm" variant="ghost" icon={<Check className="size-4" />} aria-label="شفتها" title="شفتها" onClick={onAck} /> : <span />}
        <ChevronLeft className="size-4 text-muted" />
      </span>
    </li>
  );
}

export function CenterBell() {
  const all = useCenterAlerts();
  const { mark, isNew } = useSeen();
  const nav = useNavigate();
  const [showAll, setShowAll] = useState(false);
  const fresh = all.filter(isNew);
  const list = showAll ? all : fresh;
  const top = fresh[0]?.level;
  const Icon = fresh.length ? BellRing : Bell;
  return (
    <Popover
      align="end"
      width="w-[380px] max-w-[calc(100vw-24px)]"
      trigger={({ props }) => (
        <span className="relative inline-flex">
          <IconButton label="مركز التنبيهات" {...props}>
            <motion.span key={fresh.length} initial={{ rotate: 0 }} animate={fresh.length ? { rotate: [0, -14, 12, -8, 5, 0] } : {}} transition={{ duration: 0.6 }} className="grid place-items-center">
              <Icon />
            </motion.span>
          </IconButton>
          {fresh.length ? <span className="num pointer-events-none absolute -end-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[11px] font-bold text-white shadow" style={{ background: LEVEL[top!].color }}>{fresh.length > 99 ? "99+" : fresh.length}</span> : null}
        </span>
      )}
    >
      {(close: () => void) => (
        <div className="grid gap-2 p-2">
          <div className="flex items-center justify-between gap-2 px-1 pt-1">
            <p className="text-[14.5px] font-bold">مركز التنبيهات</p>
            <div className="flex items-center gap-1">
              {all.length > fresh.length || showAll ? <Button size="sm" variant="ghost" onClick={() => setShowAll(!showAll)}>{showAll ? "الجديد بس" : `الكل (${all.length})`}</Button> : null}
              {fresh.length > 1 ? <Button size="sm" variant="ghost" icon={<CheckCheck className="size-4" />} onClick={() => mark(fresh)}>شفتهم</Button> : null}
            </div>
          </div>
          {list.length ? (
            <ul className="grid max-h-[65vh] gap-1.5 overflow-auto thin-scrollbar">
              {list.map((a) => <Row key={a.id} a={a} onOpen={() => { mark([a]); close(); nav(a.path); }} onAck={isNew(a) ? () => mark([a]) : undefined} />)}
            </ul>
          ) : <EmptyState compact icon={<Bell />} title="كله تمام" body="أول ما يظهر حد أو تنبيه بيوصلك هنا لوحده." />}
        </div>
      )}
    </Popover>
  );
}

/** الصلاحية والحد الأدنى كرسالة أول ما السيستم يفتح: مرة لكل تغيير، لحد «شفتها» */
export function CenterPopup() {
  const all = useCenterAlerts();
  const { mark, seen } = useSeen();
  const nav = useNavigate();
  const pop = useMemo(() => all.filter((a) => a.popup && seen[`pop:${a.id}`] !== a.sig), [all, seen]);
  if (!pop.length) return null;
  const ack = () => mark(pop.map((a) => ({ ...a, id: `pop:${a.id}` })));
  return (
    <Dialog open onClose={ack} size="sm" title="⚠️ تنبيهات المخزن" footer={<Button className="w-full" icon={<Check />} onClick={ack}>شفتها</Button>}>
      <ul className="grid gap-1.5">
        {pop.map((a) => <Row key={a.id} a={a} onOpen={() => { ack(); nav(a.path); }} />)}
      </ul>
      <p className={cn("mt-3 text-[12.5px] text-muted")}>التنبيهات دي موجودة دايما في الجرس فوق.</p>
    </Dialog>
  );
}
