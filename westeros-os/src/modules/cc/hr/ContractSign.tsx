/** العقد التلقائي والتوقيع الإلكتروني: بناء نص العقد من البيانات، لوحة التوقيع بالصباع، والطباعة بالتوقيعات. */
import { useEffect, useRef, useState } from "react";
import type { HrDoc } from "@/data/hrDocTypes";
import { Button, Dialog } from "@/ui";
import { esc, printDoc } from "../finance/ui";
import { contractText, type ContractInput } from "./contractDoc";
import { EMPLOYER_BLANK, K, addDays, dataOf, optName, ruleOf, type ContractData, type Employer, type Signature } from "./model";
import type { Hrx } from "./useHrx";

const NAT: Record<string, string> = { EG: "مصري", PS: "فلسطيني", SD: "سوداني", SY: "سوري", NG: "نيجيري", ET: "إثيوبي", SO: "صومالي", SA: "سعودي", JO: "أردني" };

export function employerOf(hrx: Hrx, restaurantName: string): Employer {
  const e = { ...EMPLOYER_BLANK, ...(hrx.settings.employer ?? {}) };
  const br = hrx.branches.find((b) => b.isDefault) ?? hrx.branches[0];
  return { ...e, name: e.name || restaurantName, address: e.address || br?.address.ar || "" };
}

export function contractInput(hrx: Hrx, restaurantName: string, memberId: string, d: Pick<ContractData, "typeId" | "start" | "end" | "probationEnd" | "salary">, date: string): ContractInput {
  const m = hrx.memberById.get(memberId);
  const f = hrx.fileOfMember(memberId);
  const p = hrx.profileBy.get(memberId);
  const passport = f.idKind === "passport";
  const job = hrx.jobOf(memberId);
  return {
    date, typeName: optName(hrx.settings.contractTypes, d.typeId), job: job?.name ?? p?.position.ar ?? "", branch: m?.branchIds.length ? hrx.branchName(m.branchIds[0]) : "",
    start: d.start, end: d.end, probationEnd: d.probationEnd, salary: d.salary, currency: "ج.م", rule: ruleOf(hrx.settings, d.typeId), employer: employerOf(hrx, restaurantName),
    employee: { name: f.cardName || m?.name || "", nationality: NAT[p?.nationality ?? ""] ?? p?.nationality ?? "", idKind: passport ? "passport" : "national", idNo: (passport ? f.passportNo : p?.nationalId) ?? "", birth: p?.birthDate ?? "", address: f.address || p?.address || "", phone: f.phone || m?.phone || "" },
  };
}

/** عقد جديد جاهز لموظف معتمد من غير عقد: نوع تعاقده، وراتبه، وفترة التجربة من قواعد النوع، والنص مكتوب */
export function autoContract(hrx: Hrx, restaurantName: string, memberId: string) {
  const f = hrx.fileOfMember(memberId);
  const typeId = f.contractTypeId || hrx.settings.contractTypes.find((t) => t.active !== false)?.id || "";
  const rule = ruleOf(hrx.settings, typeId);
  const d: ContractData = { typeId, start: hrx.today, end: null, probationEnd: rule.probationDays ? addDays(hrx.today, rule.probationDays) : null, salary: hrx.salaryOf(memberId), hours: rule.hoursPerDay, terms: "", renewedFrom: null, custom: {}, sentAt: null, signEmployer: null };
  d.terms = contractText(contractInput(hrx, restaurantName, memberId, d, hrx.today));
  return { kind: K.contract, name: hrx.name(memberId), memberId, date: hrx.today, status: "active", data: d as never };
}

/** توقيع الموظف على العقد (ack فيه contractId) */
export const employeeSign = (hrx: Hrx, c: HrDoc): Signature | null => {
  const since = dataOf<ContractData>(c).textAt ?? "";
  const a = hrx.by(K.ack).filter((x) => (x.data as { contractId?: string }).contractId === c.id && x.createdAt >= since).sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
  return a ? (a.data as unknown as Signature) : null;
};

const sigHtml = (who: string, s: Signature | null | undefined) =>
  `<div style="flex:1;text-align:center"><div style="font-weight:700">${who}</div>${s ? `<img src="${s.img}" style="height:70px;max-width:220px"/><div style="font-size:11px">${esc(s.name)} · ${new Date(s.at).toLocaleString("ar-EG")}</div>` : `<div style="height:70px;border-bottom:1px solid #999;margin:0 20px"></div>`}</div>`;

export function printContract(hrx: Hrx, c: HrDoc) {
  const d = dataOf<ContractData>(c);
  printDoc(`عقد ${c.name}`, `<div style="white-space:pre-wrap;line-height:1.9;font-size:14px">${esc(d.terms)}</div>
    <div style="display:flex;gap:16px;margin-top:28px">${sigHtml("الطرف الأول (صاحب العمل)", d.signEmployer)}${sigHtml("الطرف الثاني (العامل)", employeeSign(hrx, c))}</div>`);
}

/** لوحة توقيع بالصباع أو الماوس */
export function SignDialog({ title, name, onClose, onSign }: { title: string; name: string; onClose: () => void; onSign: (s: Signature) => Promise<void> | void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const ctx = cv.getContext("2d")!; ctx.lineWidth = 2.5; ctx.lineCap = "round"; ctx.strokeStyle = "#111";
    let on = false;
    const pt = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) * cv.width) / r.width, ((e.clientY - r.top) * cv.height) / r.height] as const; };
    const down = (e: PointerEvent) => { on = true; cv.setPointerCapture(e.pointerId); const [x, y] = pt(e); ctx.beginPath(); ctx.moveTo(x, y); };
    const move = (e: PointerEvent) => { if (!on) return; const [x, y] = pt(e); ctx.lineTo(x, y); ctx.stroke(); setDrawn(true); };
    const up = () => { on = false; };
    cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move); cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    return () => { cv.removeEventListener("pointerdown", down); cv.removeEventListener("pointermove", move); cv.removeEventListener("pointerup", up); cv.removeEventListener("pointercancel", up); };
  }, []);
  const clear = () => { const cv = ref.current!; cv.getContext("2d")!.clearRect(0, 0, cv.width, cv.height); setDrawn(false); };
  const save = async () => { setBusy(true); try { await onSign({ name, at: new Date().toISOString(), img: ref.current!.toDataURL("image/png") }); } finally { setBusy(false); } };
  return (
    <Dialog open onClose={onClose} title={title} description="وقّع بصباعك جوه المربع. التوقيع بيتحفظ على العقد بالاسم والتاريخ والساعة."
      footer={<><Button variant="ghost" onClick={clear}>امسح</Button><Button disabled={!drawn} loading={busy} onClick={() => void save()}>احفظ التوقيع</Button></>}>
      <canvas ref={ref} width={600} height={220} className="w-full touch-none rounded-xl border border-line bg-white" style={{ maxWidth: "none" }} />
      <p className="mt-2 text-[12.5px] text-muted">باسم: {name}</p>
    </Dialog>
  );
}

/** صفحتي ← عقدي: العقود اللي الإدارة بعتتها، يقراها ويوقّعها ويطبعها */
export function MyContracts({ hrx, onSign }: { hrx: Hrx; onSign: (c: HrDoc, s: Signature) => Promise<void> }) {
  const me = hrx.staff!;
  const rows = hrx.by(K.contract).filter((c) => c.memberId === me.id && dataOf<ContractData>(c).sentAt).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const [sign, setSign] = useState<HrDoc | null>(null);
  if (!rows.length) return <p className="rounded-2xl border border-line p-4 text-[13.5px] text-muted">مفيش عقد متبعتلك لسه.</p>;
  return (
    <div className="grid gap-4">
      {rows.map((c) => {
        const d = dataOf<ContractData>(c); const mine = employeeSign(hrx, c);
        return (
          <div key={c.id} className="rounded-2xl border border-line bg-surface p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <b className="text-[15px]">{optName(hrx.settings.contractTypes, d.typeId)}</b>
              <span className="flex-1" />
              {mine ? <span className="text-[13px] font-semibold text-ok">وقّعت عليه ✓</span> : <Button size="sm" onClick={() => setSign(c)}>اقرا ووقّع</Button>}
              <Button size="sm" variant="ghost" onClick={() => printContract(hrx, c)}>اطبع</Button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto whitespace-pre-wrap rounded-xl bg-surface-2 p-3 text-[14px] leading-7">{d.terms}</div>
          </div>
        );
      })}
      {sign ? <SignDialog title="توقيعك على العقد" name={me.name} onClose={() => setSign(null)} onSign={async (s) => { await onSign(sign, s); setSign(null); }} /> : null}
    </div>
  );
}
