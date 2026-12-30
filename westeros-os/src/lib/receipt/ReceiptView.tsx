/**
 * Receipt / invoice renderer: 58 mm and 80 mm thermal, A4. Pure HTML/CSS in physical units, so the on-screen preview,
 * the designer and `window.print()` produce the same thing. Paper is always white-on-black (thermal is monochrome);
 * the accent colour only shows on A4.
 */
import { Fragment, useMemo, type ReactNode } from "react";
import { formatMoney, type Units } from "@/lib/money";
import type { Localized } from "@/data/types";
import { PAPER_MM } from "./design";
import type { ReceiptModel } from "./model";
import { qrMatrix } from "./qr";

const CSS = `
.sfr{--sfr-fs:12px;background:#fff;color:#000;font-family:"IBM Plex Sans Arabic",system-ui,sans-serif;font-size:var(--sfr-fs);line-height:1.35;box-sizing:border-box;margin:0 auto;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sfr *{box-sizing:border-box}
.sfr .n{font-family:"Inter",ui-monospace,monospace;font-variant-numeric:tabular-nums;direction:ltr;unicode-bidi:isolate;white-space:nowrap}
.sfr .c{text-align:center}
.sfr .muted{color:#333}
.sfr .en{display:block;font-size:.82em;color:#222;direction:ltr}
.sfr[dir=rtl] .en{text-align:right}
.sfr .c .en{text-align:center}
.sfr .title .en{text-align:center}
.sfr .hr{border:0;border-top:1px dashed #000;margin:1.2mm 0}
.sfr .hr2{border:0;border-top:2px solid #000;margin:2mm 0}
.sfr .row{display:flex;justify-content:space-between;align-items:baseline;gap:2mm}
.sfr .row>:first-child{min-width:0}
.sfr .brand{font-weight:700;font-size:1.32em;line-height:1.2}
.sfr .title{margin:1.2mm 0 .8mm;padding:.6mm 0;border-top:1px solid #000;border-bottom:1px solid #000;font-weight:700;text-align:center}
.sfr .logo{display:block;margin:0 auto 2mm;height:24mm;max-width:70%;object-fit:contain;filter:grayscale(1) contrast(1.2)}
.sfr .item{margin:0 0 .5mm;line-height:1.2}
.sfr .item .nm{font-weight:600}
.sfr .item .sub{padding-inline-start:3mm;font-size:.88em;color:#222}
.sfr .tot .row{padding:.3mm 0}
.sfr .tot .strong{font-weight:700;font-size:1.25em;border-top:1px solid #000;border-bottom:1px solid #000;padding:1mm 0;margin:1mm 0}
.sfr .qr{display:block;margin:1.5mm auto}
.sfr .uuid{font-size:.72em;word-break:break-all;white-space:normal;text-align:center}
.sfr .tiny{font-size:.8em;color:#000;font-weight:600;text-align:center;margin-top:1mm}
.sfr .ordno{display:flex;justify-content:center;align-items:baseline;gap:2.5mm;font-weight:800;font-size:1.6em;line-height:1.15;text-align:center;flex-wrap:wrap}
.sfr .ordno .n{font-size:1.15em}
.sfr.a4{padding:14mm 14mm 12mm}
.sfr.a4 .head{display:flex;justify-content:space-between;gap:8mm;align-items:flex-start}
.sfr.a4 .logo{margin:0;max-height:22mm;max-width:50mm;filter:none}
.sfr.a4 .band{margin:6mm 0 4mm;padding:2.5mm 4mm;color:#fff;font-weight:700;font-size:1.25em;border-radius:2mm;display:flex;justify-content:space-between}
.sfr.a4 .grid{display:grid;grid-template-columns:1fr 1fr;gap:1mm 10mm}
.sfr.a4 table{width:100%;border-collapse:collapse;margin-top:5mm}
.sfr.a4 th{text-align:start;font-size:.85em;border-bottom:2px solid #000;padding:1.5mm 1mm}
.sfr.a4 td{border-bottom:1px solid #ccc;padding:1.8mm 1mm;vertical-align:top}
.sfr.a4 .tot{width:80mm;margin-inline-start:auto;margin-top:4mm}
.sfr.a4 .foot{display:flex;gap:6mm;align-items:center;margin-top:8mm;border-top:1px solid #ccc;padding-top:4mm}
.sfr.a4 .qr{margin:0}
.sfr.a4 .uuid{text-align:start}
`;

function Bi({ v, lang, inline }: { v: Localized | string; lang: ReceiptModel["language"]; inline?: boolean }) {
  if (typeof v === "string") return <>{v}</>;
  if (lang === "ar") return <>{v.ar}</>;
  if (lang === "en") return <>{v.en}</>;
  if (inline || v.ar === v.en) return <>{v.ar === v.en ? v.ar : `${v.ar} · ${v.en}`}</>;
  return (
    <>
      {v.ar}
      <span className="en">{v.en}</span>
    </>
  );
}

function Qr({ text, mm, label = "ETA QR" }: { text: string; mm: number; label?: string }) {
  const m = useMemo(() => qrMatrix(text, "M"), [text]);
  const q = 2;
  return (
    <svg className="qr" viewBox={`${-q} ${-q} ${m.size + 2 * q} ${m.size + 2 * q}`} style={{ width: `${mm}mm`, height: `${mm}mm` }} shapeRendering="crispEdges" role="img" aria-label={label}>
      <rect x={-q} y={-q} width={m.size + 2 * q} height={m.size + 2 * q} fill="#fff" />
      <path d={m.path} fill="#000" />
    </svg>
  );
}

/** الإضافات المتكررة بتتجمع: نفس الاسم والسعر = سطر واحد بكميته */
function modGroups(l: { modifiers: Localized[]; modPrices?: Units[] }): { m: Localized; price: Units; qty: number }[] {
  const out: { m: Localized; price: Units; qty: number }[] = [];
  l.modifiers.forEach((m, j) => {
    const price = (l.modPrices?.[j] ?? 0) as Units;
    const g = out.find((x) => x.m.ar === m.ar && x.m.en === m.en && x.price === price);
    if (g) g.qty += 1; else out.push({ m, price, qty: 1 });
  });
  return out;
}

/** سعر الصنف الرئيسي لوحده تحت اسمه (Saqr 2026-12-21): سعر الوحدة من غير الإضافات، والإضافات بأسعارها تحته */
function basePrice(l: { unitPrice: Units; modPrices?: Units[] }): Units {
  const mods = (l.modPrices ?? []).reduce((a, p) => a + (p || 0), 0);
  return Math.max(0, l.unitPrice - mods) as Units;
}

export function ReceiptView({ model, className, style }: { model: ReceiptModel; className?: string; style?: React.CSSProperties }) {
  const { design, language: lang } = model;
  const dir = lang === "en" ? "ltr" : "rtl";
  const moneyLang = lang === "en" ? "en" : "ar";
  const M = (u: Units, opts: { bare?: boolean } = {}) => <span className="n">{formatMoney(u, { lang: moneyLang, bare: opts.bare ?? true, currency: model.currency })}</span>;
  const a4 = design.paper === "a4";
  const width = PAPER_MM[design.paper];
  const fs = a4 ? Math.round(design.fontSize * 1.05) : design.fontSize;
  // blank strip above the logo, so the cutter and the tear bar never touch the header
  // هامش أقل فوق وتحت (Saqr 2026-12-21)
  const pad = design.paper === "58" ? "4mm 2mm 0" : "5mm 4mm 0"; // اسم النظام على حافة الورقة تحت (Saqr 2026-12-30)

  const brand = (
    <div className={a4 ? "" : "c"}>
      {model.brand.logo ? <img className="logo" src={model.brand.logo} alt="" /> : null}
      <div className="brand">
        <Bi v={model.brand.header.ar || model.brand.header.en ? model.brand.header : model.brand.name} lang={lang} />
      </div>
      {model.brand.branch ? (
        <div className="muted">
          <Bi v={model.brand.branch} lang={lang} inline />
        </div>
      ) : null}
      {model.brand.address ? (
        <div className="muted">
          <Bi v={model.brand.address} lang={lang} />
        </div>
      ) : null}
      {model.brand.phone ? <div className="n muted">{model.brand.phone}</div> : null}
    </div>
  );

  const rows = (list: ReceiptModel["meta"]) =>
    list.map((r, i) => (
      <div className="row" key={i}>
        <span className="muted">
          <Bi v={r.label} lang={lang} inline />
        </span>
        <span className={r.mono ? "n" : undefined} style={{ textAlign: "end" }}>
          <Bi v={r.value} lang={lang} inline />
        </span>
      </div>
    ));

  const totals = (
    <div className="tot">
      {model.totals.map((t, i) => (
        <div className={t.strong ? "row strong" : "row"} key={i} style={t.key === "includes" ? { fontSize: ".85em", color: "#333" } : undefined}>
          <span>
            <Bi v={t.label} lang={lang} inline />
          </span>
          {M(t.amount, { bare: !t.strong })}
        </div>
      ))}
      {model.payments.length ? <div className="hr" /> : null}
      {model.payments.map((p, i) => (
        <Fragment key={i}>
          <div className="row">
            <span>
              <Bi v={p.label} lang={lang} inline />
            </span>
            {M(p.amount)}
          </div>
          {p.tip ? (
            <div className="row muted" style={{ fontSize: ".88em" }}>
              <span>
                <Bi v={{ ar: "إكرامية", en: "Tip" }} lang={lang} inline />
              </span>
              {M(p.tip)}
            </div>
          ) : null}
        </Fragment>
      ))}
      {/* only when the cashier really took more cash than due (Saqr 2026-12-18: a driver hand-over showed a «paid cash» nobody typed) */}
      {model.tendered != null && (model.change ?? 0) > 0 ? (
        <div className="row">
          <span>
            <Bi v={{ ar: "المدفوع كاش", en: "Cash tendered" }} lang={lang} inline />
          </span>
          {M(model.tendered)}
        </div>
      ) : null}
      {model.change != null && model.change > 0 ? (
        <div className="row" style={{ fontWeight: 700 }}>
          <span>
            <Bi v={{ ar: "الباقي", en: "Change" }} lang={lang} inline />
          </span>
          {M(model.change)}
        </div>
      ) : null}
    </div>
  );

  const zq = model.zatca;
  const eta = zq ? (
    <div className={a4 ? "" : "c"} data-zatca-qr>
      <Qr text={zq.qr} mm={a4 ? 30 : design.paper === "58" ? 32 : 38} label="ZATCA QR" />
      {!zq.signed ? <div className="tiny" style={{ marginTop: "0.5mm" }}>QR مؤقت — في انتظار الختم الإلكتروني · Provisional QR</div> : null}
      {zq.demo ? <div className="tiny" style={{ marginTop: "0.5mm" }}>تجريبي — ختم غير معتمد · DEMO stamp, not ZATCA</div> : null}
      {design.fields.etaUuid ? <div className="uuid n">{zq.uuid}</div> : null}
    </div>
  ) : model.eta ? (
    <div className={a4 ? "" : "c"}>
      <Qr text={model.eta.qr} mm={a4 ? 30 : design.paper === "58" ? 30 : 36} />
      {design.fields.etaUuid ? <div className="uuid n">{model.eta.uuid}</div> : null}
    </div>
  ) : null;

  const pickup: ReactNode = model.pickup ? (
    <div data-pickup-qr style={{ border: "1.5px solid currentColor", borderRadius: "2mm", padding: "2mm", margin: "2mm 0", textAlign: "center" }}>
      <div style={{ fontWeight: 800 }}>{model.pickup.title}</div>
      {model.pickup.body ? <div style={{ fontSize: ".9em" }}>{model.pickup.body}</div> : null}
      <Qr text={model.pickup.qr} mm={a4 ? 26 : 30} label="QR" />
    </div>
  ) : null;
  const promo0: ReactNode = model.promo ? (
    <div className="promo" style={{ border: "1px dashed currentColor", borderRadius: "2mm", padding: "2mm", margin: "2mm 0", textAlign: "center" }}>
      <div style={{ fontWeight: 700 }}>
        <Bi v={model.promo.title} lang={lang} />
      </div>
      <div style={{ fontSize: ".9em" }}>
        <Bi v={model.promo.body} lang={lang} />
      </div>
      {model.promo.code ? (
        <div className="n" style={{ fontWeight: 700, fontSize: "1.25em", letterSpacing: ".08em", margin: "1mm 0" }}>
          {model.promo.code}
        </div>
      ) : null}
      {model.promo.qr ? <Qr text={model.promo.qr} mm={a4 ? 22 : 24} /> : null}
    </div>
  ) : null;
  const ly = model.loyalty;
  const loyalty: ReactNode = ly ? (
    <div data-loyalty style={{ border: "1px solid currentColor", borderRadius: "2mm", padding: "1.5mm 2mm", margin: "2mm 0", textAlign: "center" }}>
      <div style={{ fontWeight: 800 }}>
        {ly.earned > 0 ? <>كسبت <span className="n">{ly.earned.toLocaleString("en")}</span> نقطة</> : "نقاطك"}
        {ly.tier ? <> · <Bi v={ly.tier} lang={lang} inline /></> : null}
      </div>
      <div>
        رصيدك <span className="n" style={{ fontWeight: 700 }}>{ly.balance.toLocaleString("en")}</span> نقطة
      </div>
      {ly.next ? (
        <div style={{ fontSize: ".9em" }}>
          فاضلك {ly.next.unit === "spend" ? M(ly.next.missing) : <span className="n">{ly.next.missing.toLocaleString("en")}</span>}
          {ly.next.unit === "points" ? " نقطة" : ly.next.unit === "visits" ? " زيارة" : ""} وتوصل <Bi v={ly.next.name} lang={lang} inline />
        </div>
      ) : null}
    </div>
  ) : null;
  const promo: ReactNode = pickup || promo0 || loyalty ? <>{loyalty}{pickup}{promo0}</> : null;

  // الخصومات والعروض and the data rows the design moved under the totals
  const below: ReactNode = (
    <>
      {model.discounts ? (
        <>
          <div className="hr" />
          <div className="title" style={{ fontSize: "1em" }}>{model.discounts.title}</div>
          {model.discounts.rows.map((r, i) => (
            <div className="row" key={i}>
              <span><Bi v={r.label} lang={lang} inline /></span>
              {M(r.amount, { bare: true })}
            </div>
          ))}
        </>
      ) : null}
      {model.metaBottom?.length ? (
        <>
          <div className="hr" />
          {rows(model.metaBottom)}
        </>
      ) : null}
    </>
  );

  const footer: ReactNode = model.footer.ar || model.footer.en ? (
    <div className="c" style={{ marginTop: "2mm", fontWeight: 600 }}>
      <Bi v={model.footer} lang={lang} />
    </div>
  ) : null;

  return (
    <div
      className={`sfr ${a4 ? "a4" : "thermal"} ${className ?? ""}`}
      dir={dir}
      lang={lang === "en" ? "en" : "ar"}
      style={{ width: `${width}mm`, padding: a4 ? undefined : pad, ["--sfr-fs" as string]: `${fs}px`, ...style }}
      data-paper={design.paper}
    >
      <style>{CSS}</style>
      {a4 ? (
        <>
          <div className="head">
            {brand}
            <div style={{ minWidth: "60mm" }}>{rows(model.legal)}</div>
          </div>
          <div className="band" style={{ background: design.accent }}>
            <span>
              <Bi v={model.title} lang={lang} inline />
            </span>
            {model.meta[0] ? <span className="n">{typeof model.meta[0].value === "string" ? model.meta[0].value : ""}</span> : null}
          </div>
          <div className="grid">{rows(model.meta)}</div>
          <table>
            <thead>
              <tr>
                <th>
                  <Bi v={{ ar: "الصنف", en: "Item" }} lang={lang} inline />
                </th>
                <th style={{ textAlign: "center" }}>
                  <Bi v={{ ar: "الكمية", en: "Qty" }} lang={lang} inline />
                </th>
                <th style={{ textAlign: "end" }}>
                  <Bi v={{ ar: "السعر", en: "Unit" }} lang={lang} inline />
                </th>
                <th style={{ textAlign: "end" }}>
                  <Bi v={{ ar: "القيمة", en: "Amount" }} lang={lang} inline />
                </th>
              </tr>
            </thead>
            <tbody>
              {model.lines.map((l, i) => (
                <tr key={i}>
                  <td>
                    <div style={{ fontWeight: 600 }}>
                      <Bi v={l.name} lang={lang} inline />
                    </div>
                    {modGroups(l).map((g, j) => (
                      <div key={j} className="muted" style={{ fontSize: ".88em" }}>+ {g.price || g.qty > 1 ? <bdi className="n">{g.qty > 1 || g.price ? `${g.qty} × ` : ""}{g.price ? formatMoney(g.price, { lang: moneyLang, bare: true }) : ""}</bdi> : null} {lang === "en" ? g.m.en : g.m.ar}</div>
                    ))}
                    {l.notes ? <div className="muted" style={{ fontSize: ".88em", fontStyle: "italic" }}>{l.notes}</div> : null}
                  </td>
                  <td className="n" style={{ textAlign: "center" }}>
                    {l.qty}
                  </td>
                  <td style={{ textAlign: "end" }}>{M(basePrice(l))}</td>
                  <td style={{ textAlign: "end" }}>{M(l.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {totals}
          {below}
          <div className="foot">
            {eta}
            <div style={{ flex: 1 }}>
              {promo}
              {footer}
              <div className="tiny" style={{ textAlign: "start" }}>
                Westeros OS · {model.issuedAt.slice(0, 10)}
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          {brand}
          <div className="title">
            <Bi v={model.title} lang={lang} />
          </div>
          {model.legal.length ? rows(model.legal) : null}
          <div className="hr" />
          {/* قناة البيع ورقم الطلب جنب بعض بخط كبير في النص، والتاريخ من غير مسميات (Saqr 2026-12-21) */}
          {(() => {
            const pick = (k: string) => model.meta.find((r) => r.key === k);
            const no = pick("orderNo"), ch = pick("orderType"), dt = pick("date");
            const rest = model.meta.filter((r) => r !== no && r !== ch && r !== dt);
            return (
              <>
                {no || ch ? (
                  <div className="ordno">
                    {ch ? <span><Bi v={ch.value} lang={lang} inline /></span> : null}
                    {no ? <span className="n">{typeof no.value === "string" ? no.value : ""}</span> : null}
                  </div>
                ) : null}
                {dt ? <div className="c n muted" style={{ display: "block", marginTop: no || ch ? "2mm" : 0 }}>{typeof dt.value === "string" ? dt.value : ""}</div> : null}
                {rest.length ? <div style={{ marginTop: no || ch || dt ? "1mm" : 0 }}>{rows(rest)}</div> : null}
              </>
            );
          })()}
          <div className="hr" />
          {model.lines.map((l, i) => (
            <div className="item" key={i}>
              <div className="nm">
                <Bi v={l.name} lang={lang} />
              </div>
              <div className="row">
                <span className="n muted">
                  {l.qty} × {formatMoney(basePrice(l), { lang: moneyLang, bare: true })}
                </span>
                {M(l.amount)}
              </div>
              {/* الإضافة: الكمية والسعر يمين بعد «+» وبعدهم الاسم (Saqr 2026-12-19) */}
              {modGroups(l).map((g, j) => (
                <div className="sub" key={j}>
                  + {g.price || g.qty > 1 ? <bdi className="n">{`${g.qty} × `}{g.price ? formatMoney(g.price, { lang: moneyLang, bare: true }) : ""}</bdi> : null} <Bi v={g.m} lang={lang} inline />
                </div>
              ))}
              {l.notes ? (
                <div className="sub" style={{ fontStyle: "italic" }}>
                  “{l.notes}”
                </div>
              ) : null}
            </div>
          ))}
          <div className="hr" />
          {totals}
          {below}
          {eta ? <div className="hr" /> : null}
          {eta}
          {promo}
          {footer}
          <div className="tiny">Westeros OS</div>
        </>
      )}
    </div>
  );
}
