/** العقد التلقائي والتوقيع الإلكتروني: بناء نص العقد من البيانات، لوحة التوقيع بالصباع، والطباعة بالتوقيعات. */
import { useEffect, useRef, useState } from "react";
import type { HrDoc } from "@/data/hrDocTypes";
import { Button, Dialog } from "@/ui";
import { esc, printDoc } from "../finance/ui";
import { contractFrom, type ContractInput } from "./contractDoc";
import { EMPLOYER_BLANK, WESTEROS_EMPLOYER, K, addDays, dataOf, optName, ruleOf, type ContractData, type Employer, type Signature } from "./model";
import type { Hrx } from "./useHrx";

const NAT: Record<string, string> = { EG: "مصري", PS: "فلسطيني", SD: "سوداني", SY: "سوري", NG: "نيجيري", ET: "إثيوبي", SO: "صومالي", SA: "سعودي", JO: "أردني" };

export function employerOf(hrx: Hrx, restaurantName: string): Employer {
  const saved = hrx.settings.employer ?? {};
  const westeros = /وستروس|ويستروس|westeros/i.test(restaurantName);
  const base = westeros ? WESTEROS_EMPLOYER : EMPLOYER_BLANK;
  // a field left empty takes the template's value (for Westeros: Saqr's contract 2026)
  const e = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String((saved as Record<string, unknown>)[k] ?? "").trim() || v])) as unknown as Employer;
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
    employee: { name: f.cardName || m?.name || "", nationality: NAT[p?.nationality ?? ""] ?? p?.nationality ?? "", idKind: passport ? "passport" : "national", idNo: (passport ? f.passportNo : p?.nationalId) ?? "", birth: p?.birthDate ?? "", address: f.address || p?.address || "", phone: f.phone || m?.phone || "", governorate: "", email: f.email || m?.email || "" },
  };
}

/** عقد جديد جاهز لموظف معتمد من غير عقد: نوع تعاقده، وراتبه، وفترة التجربة من قواعد النوع، والنص مكتوب */
export function autoContract(hrx: Hrx, restaurantName: string, memberId: string) {
  const f = hrx.fileOfMember(memberId);
  const typeId = f.contractTypeId || hrx.settings.contractTypes.find((t) => t.active !== false)?.id || "";
  const rule = ruleOf(hrx.settings, typeId);
  const d: ContractData = { typeId, start: hrx.today, end: null, probationEnd: rule.probationDays ? addDays(hrx.today, rule.probationDays) : null, salary: hrx.salaryOf(memberId), hours: rule.hoursPerDay, terms: "", renewedFrom: null, custom: {}, sentAt: null, signEmployer: null };
  d.terms = contractFrom(contractInput(hrx, restaurantName, memberId, d, hrx.today), hrx.settings.contractTemplate);
  return { kind: K.contract, name: hrx.name(memberId), memberId, date: hrx.today, status: "active", data: d as never };
}

/** توقيع الموظف على العقد (ack فيه contractId) */
export const employeeSign = (hrx: Hrx, c: HrDoc): Signature | null => {
  const since = dataOf<ContractData>(c).textAt ?? "";
  const a = hrx.by(K.ack).filter((x) => (x.data as { contractId?: string }).contractId === c.id && x.createdAt >= since).sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
  return a ? (a.data as unknown as Signature) : null;
};

/** العقد على ورقة A4 طولية: العنوان في النص، كل بند بعنوانه، النص مضبوط على الجانبين، والتوقيعات تحت (Mohammed 2026-12-12) */
export function contractHtml(terms: string): string {
  const blocks = terms.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return blocks.map((b, i) => {
    const [first, ...rest] = b.split("\n");
    if (/^بسم الله/.test(first)) return `<p class="c-basmala">${esc(first)}</p>`;
    if (i <= 1 && /^عقد/.test(first)) return `<h1 class="c-title">${esc(first)}</h1>`;
    if (/^(البند|بند تمهيدي)/.test(first) && rest.length) return `<section class="c-item"><h2>${esc(first)}</h2>${rest.map((l) => `<p>${esc(l)}</p>`).join("")}</section>`;
    if (/^الطرف (الأول|الثاني)/.test(first)) return `<div class="c-party">${b.split("\n").map((l) => `<p>${esc(l).replace(/^([^:]{1,22}):/, "<b>$1:</b>")}</p>`).join("")}</div>`;
    return `<div class="c-par">${b.split("\n").map((l) => `<p>${esc(l)}</p>`).join("")}</div>`;
  }).join("");
}
const CONTRACT_CSS = `
  body{font-size:13.5px;line-height:1.85;max-width:180mm;margin:0 auto}
  .c-basmala{text-align:center;font-weight:700;margin:0 0 4px}
  .c-title{font-size:18px;margin:0 0 14px;padding-bottom:8px;border-bottom:2px solid #000}
  .c-party{border:1px solid #999;border-radius:6px;padding:6px 12px;margin:8px 0}
  .c-party p,.c-par p{margin:2px 0}
  .c-item{margin:10px 0;break-inside:avoid}
  .c-item h2{font-size:14px;text-align:center;margin:0 0 4px;text-decoration:underline;text-underline-offset:4px}
  .c-item p{margin:0 0 4px;text-align:justify}
  .c-sign{display:flex;gap:24px;margin-top:28px;break-inside:avoid}
  .c-sign>div{flex:1;border:1px solid #999;border-radius:6px;padding:8px 12px;min-height:110px}
  .c-sign b{display:block;margin-bottom:6px}
  .c-sign .ln{border-bottom:1px dotted #666;height:22px;margin:4px 0}`;
const signBox = (who: string, s: Signature | null | undefined, name: string) =>
  `<div><b>${who}</b>الاسم: ${esc(s?.name || name || "")}${s ? `<div><img src="${s.img}" style="height:64px;max-width:220px"/></div><div style="font-size:11px">${new Date(s.at).toLocaleString("ar-EG")}</div>` : `<div class="ln"></div>التوقيع:<div class="ln"></div>`}</div>`;

export function printContract(hrx: Hrx, c: HrDoc) {
  const d = dataOf<ContractData>(c);
  printDoc(`عقد ${c.name}`, `${contractHtml(d.terms)}<div class="c-sign">${signBox("الطرف الأول (صاحب العمل)", d.signEmployer, hrx.settings.employer?.rep ?? "")}${signBox("الطرف الثاني (الموظف)", employeeSign(hrx, c), c.name)}</div>`, { page: "A4 portrait", css: CONTRACT_CSS });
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
