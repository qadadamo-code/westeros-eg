/** تحويل النقاط لكود خصم (Saqr 2026-12-17): الكاشير يختار كام نقطة، النقاط بتتخصم، والزبون ياخد كود + QR يستخدمه أونلاين أو عند الكاشير. */
import { useState } from "react";
import { Check as CheckIcon, Copy, MessageCircle, TicketPercent } from "lucide-react";
import { useDb } from "@/data/hooks";
import type { Customer, LoyaltyProgram } from "@/data/types";
import { useT } from "@/i18n/i18n";
import { formatMoney } from "@/lib/money";
import { clickToChatUrl } from "@/lib/notify/core";
import { Button, Dialog, Input, useToast } from "@/ui";
import { QrSvg } from "@/modules/guest/qr/QrSvg";
import { pointsToCode, POINTS_CODE_DAYS } from "../ops";

export function PointsCodeDialog({ open, onClose, customer, program }: { open: boolean; onClose: () => void; customer: Customer; program: LoyaltyProgram }) {
  const db = useDb();
  const { lang } = useT();
  const { toast } = useToast();
  const balance = customer.loyaltyPoints ?? 0;
  const min = Math.max(1, program.minRedeem || 1);
  const [pts, setPts] = useState(String(Math.floor(balance / min) * min || balance));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ code: string; value: number; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const n = Math.floor(Number(pts) || 0);
  const ok = n >= min && n <= balance;
  const money = (u: number) => formatMoney(u, { lang });
  const steps = [...new Set([min, min * 2, min * 5, Math.floor(balance / min) * min, balance])].filter((x) => x >= min && x <= balance).sort((a, b) => a - b).slice(0, 5);

  const make = async () => {
    setBusy(true);
    try {
      setDone(await pointsToCode(db, customer.id, n));
    } catch (e) {
      toast({ title: "ما اتعملش الكود", description: /min|below/i.test(String(e)) ? `أقل تحويل ${min} نقطة` : /balance|insufficient/i.test(String(e)) ? "الرصيد مش مكفي" : String((e as Error).message ?? e), tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    setDone(null);
    setCopied(false);
    onClose();
  };
  const until = done ? new Date(done.expiresAt).toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" }) : "";
  const msg = done ? `كود خصم ${money(done.value)} من نقاطك: ${done.code}\nصالح لحد ${until}، استخدمه عند الكاشير أو في الطلب أونلاين.` : "";

  return (
    <Dialog
      open={open}
      onClose={close}
      size="sm"
      title="حوّل النقاط لكود خصم"
      description={done ? undefined : `رصيد ${customer.name}: ${balance.toLocaleString("en")} نقطة = ${money(balance * program.pointValue)}`}
      footer={
        done ? (
          <Button onClick={close}>تمام</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>إلغاء</Button>
            <Button disabled={!ok || busy} loading={busy} onClick={() => void make()}>
              اعمل الكود {ok ? `(${money(n * program.pointValue)})` : ""}
            </Button>
          </>
        )
      }
    >
      {done ? (
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="rounded-2xl bg-white p-3 shadow-sm">
            <QrSvg value={done.code} className="size-44" fg="#111" bg="#fff" title={done.code} />
          </div>
          <div className="num text-[26px] font-extrabold tracking-[.12em]" dir="ltr">{done.code}</div>
          <div className="text-[14px]">
            خصم <b>{money(done.value)}</b> · صالح لحد {until}
          </div>
          <p className="text-[12.5px] text-muted">الزبون يصوّر الكود، أو يبعتهوله واتساب. عند الكاشير بيتمسح من «عروض وكوبونات ونقاط».</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              variant="secondary"
              icon={copied ? <CheckIcon /> : <Copy />}
              onClick={() => {
                void navigator.clipboard?.writeText(done.code).then(() => setCopied(true)).catch(() => undefined);
              }}
            >
              {copied ? "اتنسخ" : "انسخ الكود"}
            </Button>
            {customer.phone ? (
              <Button variant="secondary" icon={<MessageCircle />} onClick={() => window.open(clickToChatUrl(customer.phone, msg), "_blank", "noopener,noreferrer")}>
                ابعته واتساب
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <Input
            type="number"
            inputMode="numeric"
            dir="ltr"
            icon={<TicketPercent />}
            value={pts}
            onChange={(e) => setPts(e.target.value)}
            aria-label="عدد النقاط"
            min={min}
            max={balance}
          />
          {steps.length > 1 ? (
            <div className="flex flex-wrap gap-1.5">
              {steps.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setPts(String(s))}
                  className={`h-8 rounded-full border px-3 text-[12.5px] font-bold transition-colors ${n === s ? "border-brass bg-brass text-white" : "border-line bg-surface hover:border-brass/50"}`}
                >
                  {s === balance ? "الكل" : s.toLocaleString("en")} · {money(s * program.pointValue)}
                </button>
              ))}
            </div>
          ) : null}
          <p className="text-[12.5px] text-muted">
            {n > balance ? "أكتر من رصيده." : n < min ? `أقل تحويل ${min.toLocaleString("en")} نقطة.` : `النقاط بتتخصم دلوقتي، والكود صالح ${POINTS_CODE_DAYS} يوم ولمرة واحدة.`}
          </p>
        </div>
      )}
    </Dialog>
  );
}
