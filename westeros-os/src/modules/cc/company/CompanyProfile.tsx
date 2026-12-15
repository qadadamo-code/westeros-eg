/**
 * ملف الشركة (Saqr 2026-12-14): كل بيانات الشركة في مكان واحد: البيانات الأساسية، السجلات والتراخيص بتواريخ انتهاءها،
 * التواصل، الهوية البصرية (اللوجو على كل التقارير)، أرشيف المستندات، الحسابات البنكية، والمفوضين بالتوقيع والختم.
 * Saved in mfgSettings.lists.company, so the changes are held as drafts until «حفظ التعديلات» like the other constants.
 */
import { useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Building2, Contact, Store, ExternalLink, FileText, Image as ImageIcon, Landmark, Palette, PenLine, Plus, ScrollText, Stamp, Trash2, Upload } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useRepo } from "@/data/hooks";
import type { CompanyProfile as Company, MfgLists, MfgSettings } from "@/data/types";
import { uuid } from "@/lib/id";
import { cn } from "@/lib/cn";
import { Badge, Button, Card, CardHeader, IconButton, Input, Select, Switch, useToast } from "@/ui";
import { useArea } from "../useAccess";
import { companyOf, completeness, DOC_CATS, expiries, LEGAL_FORMS, LEGAL_KINDS, SIGNER_ROLES } from "./model";
import { openCompanyDoc, shrinkPng, uploadCompanyDoc, DOC_MAX_MB } from "./docs";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const daysText = (d: number) => (d < 0 ? `منتهي من ${-d} يوم` : d === 0 ? "بينتهي النهارده" : `بينتهي بعد ${d} يوم`);

export default function CompanyProfile({ settings, lists }: { settings: MfgSettings; lists: MfgLists }) {
  const db = useDb();
  const area = useArea();
  const readOnly = !area.edit;
  const c = companyOf(lists);
  const set = (p: Partial<Company>) => db.update("mfgSettings", settings.id, { lists: { ...lists, company: { ...c, ...p } } });
  const pct = completeness(c);
  const soon = expiries(c, today());

  return (
    <div className="grid gap-5">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-4 px-5 py-4">
          <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-line bg-white">
            {c.brand?.logo ? <img src={c.brand.logo} alt="" className="size-full object-contain p-1.5" /> : <Building2 className="size-7 text-muted" />}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[19px] font-bold">{c.nameAr || "اسم الشركة"}</h2>
            <p className="truncate text-[13.5px] text-muted">{[c.nameEn, c.legalForm].filter(Boolean).join(" · ") || "كمّل بيانات الشركة تحت"}</p>
            {c.trade?.nameAr || c.trade?.about ? <p className="mt-1 text-[14px]"><b className="text-brass-text">{c.trade?.nameAr}</b>{c.trade?.about ? <span className="text-ink-2"> · {c.trade.about}</span> : null}</p> : null}
          </div>
          <div className="grid w-full gap-1.5 sm:w-56">
            <div className="flex justify-between text-[12.5px] font-semibold"><span className="text-muted">اكتمال الملف</span><span className="num">{pct}%</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-3"><div className={cn("h-full rounded-full", pct === 100 ? "bg-ok" : "bg-brass")} style={{ width: `${pct}%` }} /></div>
          </div>
        </div>
        {soon.length ? (
          <ul className="grid gap-1.5 border-t border-line bg-warn-soft/40 px-5 py-3">
            {soon.map((x) => (
              <li key={x.id} className={cn("flex items-center gap-2 text-[13.5px] font-semibold", x.days < 0 ? "text-danger" : "text-warn")}>
                <AlertTriangle className="size-4 shrink-0" /> <span className="min-w-0 flex-1 truncate">{x.what}</span> <span className="num shrink-0">{daysText(x.days)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      <fieldset disabled={readOnly} className="contents">
        <div className="sf-masonry">
          <Group title="بيانات الشركة" sub="الكيان القانوني: بتستخدم في الحسابات والعقود والقرارات والكشوفات والتقارير المالية" />
          <Section icon={<Building2 />} title="البيانات الأساسية للشركة" subtitle="اسم الشركة ده بيطلع على التقارير والكشوفات وعقود الموظفين">
            <div className="grid gap-3 sm:grid-cols-2">
              <Text label="اسم الشركة بالعربي" value={c.nameAr} onSave={(nameAr) => set({ nameAr })} />
              <Text label="الاسم بالإنجليزي" value={c.nameEn} onSave={(nameEn) => set({ nameEn })} dir="ltr" />
              <Select label="الشكل القانوني" value={c.legalForm ?? ""} onChange={(e) => void set({ legalForm: e.target.value })} options={[{ value: "", label: "اختار" }, ...LEGAL_FORMS.map((f) => ({ value: f, label: f }))]} />
              <Text label="نوع النشاط (في السجل)" value={c.activity} onSave={(activity) => set({ activity })} placeholder="مطعم وجبات سريعة" />
              <Text label="تاريخ التأسيس" type="date" value={c.founded} onSave={(founded) => set({ founded })} />
              <ImagePick label="لوجو الشركة الرسمي (اختياري)" value={c.companyLogo} onPick={(companyLogo) => set({ companyLogo })} small />
            </div>
          </Section>

          <Section icon={<Contact />} title="عنوان وتواصل الشركة" subtitle="العنوان الرسمي والتليفونات بتطلع تحت اسم الشركة في التقارير والكشوفات">
            <div className="grid gap-3 sm:grid-cols-2">
              <Text label="العنوان" value={c.contact?.address} onSave={(address) => set({ contact: { ...c.contact, address } })} wrap="sm:col-span-2" />
              <Text label="التليفونات" value={c.contact?.phones} onSave={(phones) => set({ contact: { ...c.contact, phones } })} dir="ltr" />
              <Text label="الإيميل" value={c.contact?.email} onSave={(email) => set({ contact: { ...c.contact, email } })} dir="ltr" type="email" />
            </div>
          </Section>

          <Group title="النشاط والعلامة التجارية" sub="اللي بيشوفه الزبون: فاتورة الكاشير، الموقع، شاشات الزبون والمنيو" />
          <Section icon={<Store />} title="النشاط" subtitle="اسم المطعم أو البراند اللي الزبون يعرفه، وتعريف قصير بيه">
            <div className="grid gap-3 sm:grid-cols-2">
              <Text label="اسم النشاط بالعربي" value={c.trade?.nameAr} onSave={(nameAr) => set({ trade: { ...c.trade, nameAr } })} placeholder="وستروس" />
              <Text label="اسم النشاط بالإنجليزي" value={c.trade?.nameEn} onSave={(nameEn) => set({ trade: { ...c.trade, nameEn } })} dir="ltr" placeholder="Westeros" />
              <Text label="تعريف النشاط" value={c.trade?.about} onSave={(about) => set({ trade: { ...c.trade, about } })} wrap="sm:col-span-2" placeholder="برجر وساندويتشات" />
              <Text label="الشعار اللفظي" value={c.slogan} onSave={(slogan) => set({ slogan })} wrap="sm:col-span-2" />
            </div>
          </Section>

          <Section icon={<Contact />} title="تواصل الزبائن" subtitle="الموقع والسوشيال ميديا والواتساب اللي بيظهروا للزبون">
            <div className="grid gap-3 sm:grid-cols-2">
              <Text label="الموقع" value={c.contact?.website} onSave={(website) => set({ contact: { ...c.contact, website } })} dir="ltr" />
              <Text label="واتساب" value={c.contact?.whatsapp} onSave={(whatsapp) => set({ contact: { ...c.contact, whatsapp } })} dir="ltr" />
              <Text label="فيسبوك" value={c.contact?.facebook} onSave={(facebook) => set({ contact: { ...c.contact, facebook } })} dir="ltr" />
              <Text label="إنستجرام" value={c.contact?.instagram} onSave={(instagram) => set({ contact: { ...c.contact, instagram } })} dir="ltr" />
              <Text label="تيك توك" value={c.contact?.tiktok} onSave={(tiktok) => set({ contact: { ...c.contact, tiktok } })} dir="ltr" />
            </div>
          </Section>


          <Section icon={<Palette />} title="الهوية البصرية للنشاط" subtitle="اللوجو والألوان بتاعة البراند: على فاتورة الكاشير وشاشات الزبون، وعلى التقارير لو الشركة ملهاش لوجو رسمي. لوجو الطباعة (أبيض وأسود) بيتفضّل في الطباعة">
            <div className="grid gap-3 sm:grid-cols-3">
              <ImagePick label="اللوجو" value={c.brand?.logo} onPick={(logo) => set({ brand: { ...c.brand, logo } })} />
              <ImagePick label="لوجو الطباعة (أبيض وأسود)" value={c.brand?.logoPrint} onPick={(logoPrint) => set({ brand: { ...c.brand, logoPrint } })} />
              <ImagePick label="أيقونة التطبيق" value={c.brand?.icon} onPick={(icon) => set({ brand: { ...c.brand, icon } })} max={256} />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <ColorPick label="اللون الأساسي" value={c.brand?.primary} onSave={(primary) => set({ brand: { ...c.brand, primary } })} />
              <ColorPick label="اللون الثانوي" value={c.brand?.secondary} onSave={(secondary) => set({ brand: { ...c.brand, secondary } })} />
            </div>
          </Section>

          <Group title="مستندات وحسابات الشركة" sub="البنوك والمفوضين والسجلات الرسمية" />
          <Section icon={<Landmark />} title="الحسابات البنكية" subtitle="الحساب اللي عليه علامة «على المطبوعات» بيطلع في الفواتير والكشوفات للتحويل"
            action={<Button size="sm" variant="outline" icon={<Plus />} onClick={() => void set({ banks: [...(c.banks ?? []), { id: uuid(), bank: "" }] })}>إضافة</Button>}>
            {(c.banks ?? []).length ? (
              <div className="grid gap-2">
                {(c.banks ?? []).map((b) => {
                  const up = (p: Partial<typeof b>) => set({ banks: (c.banks ?? []).map((x) => (x.id === b.id ? { ...x, ...p } : x)) });
                  return (
                    <div key={b.id} className="grid gap-2 rounded-xl border border-line p-3">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Text label="البنك" value={b.bank} onSave={(bank) => up({ bank })} />
                        <Text label="اسم الحساب" value={b.accountName} onSave={(accountName) => up({ accountName })} />
                        <Text label="رقم الحساب" value={b.accountNo} onSave={(accountNo) => up({ accountNo })} dir="ltr" />
                        <Text label="IBAN" value={b.iban} onSave={(iban) => up({ iban })} dir="ltr" />
                        <Text label="الفرع" value={b.branch} onSave={(branch) => up({ branch })} />
                        <Text label="SWIFT" value={b.swift} onSave={(swift) => up({ swift })} dir="ltr" />
                      </div>
                      <div className="flex items-center justify-between">
                        <Switch checked={!!b.onPrint} onChange={(onPrint) => void up({ onPrint })} label="على المطبوعات" />
                        <IconButton size="sm" label="حذف" onClick={() => void set({ banks: (c.banks ?? []).filter((x) => x.id !== b.id) })}><Trash2 /></IconButton>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : <Empty>مفيش حسابات بنكية.</Empty>}
          </Section>

          <Section icon={<PenLine />} title="المفوضين بالتوقيع والختم" subtitle="أسماءهم بتطلع تحت كشوفات الحساب مكان التوقيع، وصورة التوقيع والختم لو موجودين"
            action={<Button size="sm" variant="outline" icon={<Plus />} onClick={() => void set({ signers: [...(c.signers ?? []), { id: uuid(), role: SIGNER_ROLES.find((r) => !(c.signers ?? []).some((s) => s.role === r)) ?? SIGNER_ROLES[0], name: "" }] })}>إضافة</Button>}>
            <div className="grid gap-2">
              {(c.signers ?? []).map((s) => {
                const up = (p: Partial<typeof s>) => set({ signers: (c.signers ?? []).map((x) => (x.id === s.id ? { ...x, ...p } : x)) });
                return (
                  <div key={s.id} className="grid items-end gap-2 rounded-xl border border-line p-3 sm:grid-cols-[1fr_1.2fr_auto_auto]">
                    <Select label="الصفة" value={s.role} onChange={(e) => void up({ role: e.target.value })} options={[...new Set([...SIGNER_ROLES, s.role])].map((r) => ({ value: r, label: r }))} />
                    <Text label="الاسم" value={s.name} onSave={(name) => up({ name })} />
                    <ImagePick label="التوقيع" value={s.signature} onPick={(signature) => up({ signature })} small />
                    <IconButton size="sm" label="حذف" onClick={() => void set({ signers: (c.signers ?? []).filter((x) => x.id !== s.id) })}><Trash2 /></IconButton>
                  </div>
                );
              })}
              <div className="flex items-center gap-3 rounded-xl border border-dashed border-line p-3">
                <Stamp className="size-5 text-muted" />
                <span className="flex-1 text-[13.5px] font-semibold">ختم الشركة</span>
                <ImagePick label="الختم" value={c.stamp} onPick={(stamp) => set({ stamp })} small />
              </div>
            </div>
          </Section>
        </div>
          <Section icon={<ScrollText />} title="السجلات والتراخيص" subtitle="قبل انتهاء أي واحد بـ 30 يوم بيطلع تنبيه هنا وفي مركز التنبيهات"
            action={<Button size="sm" variant="outline" icon={<Plus />} onClick={() => void set({ legal: [...(c.legal ?? []), { id: uuid(), kind: LEGAL_KINDS.find((k) => !(c.legal ?? []).some((l) => l.kind === k)) ?? LEGAL_KINDS[0], number: "" }] })}>إضافة</Button>}>
            {(c.legal ?? []).length ? (
              <div className="grid gap-2">
                {(c.legal ?? []).map((l) => {
                  const up = (p: Partial<typeof l>) => set({ legal: (c.legal ?? []).map((x) => (x.id === l.id ? { ...x, ...p } : x)) });
                  const e = soon.find((x) => x.id === `legal:${l.id}`);
                  return (
                    <div key={l.id} className="grid items-start gap-2 rounded-xl border border-line p-3 sm:grid-cols-[1.3fr_1.2fr_1fr_1fr_auto]">
                      <Select label="النوع" value={l.kind} onChange={(ev) => void up({ kind: ev.target.value })} options={[...new Set([...LEGAL_KINDS, l.kind])].map((k) => ({ value: k, label: k }))} />
                      <Text label="الرقم" value={l.number} onSave={(number) => up({ number })} dir="ltr" />
                      <Text label="تاريخ الإصدار" type="date" value={l.issued} onSave={(issued) => up({ issued })} />
                      <Text label="تاريخ الانتهاء" type="date" value={l.expires} onSave={(expires) => up({ expires })} hint={e ? daysText(e.days) : undefined} />
                      <div className="sm:pt-7"><IconButton size="sm" label="حذف" onClick={() => void set({ legal: (c.legal ?? []).filter((x) => x.id !== l.id) })}><Trash2 /></IconButton></div>
                    </div>
                  );
                })}
              </div>
            ) : <Empty>لسه مفيش سجلات. ابدأ بالسجل التجاري والبطاقة الضريبية.</Empty>}
          </Section>
      </fieldset>

      <Docs c={c} set={set} />
    </div>
  );
}

/** a heading across the whole width between the two halves of the profile */
function Group({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 [column-span:all] lg:col-span-2">
      <h3 className="flex items-center gap-2 text-[17px] font-bold before:h-5 before:w-1.5 before:rounded-full before:bg-brass">{title}</h3>
      <span className="text-[13px] text-muted">{sub}</span>
    </div>
  );
}

function Section({ icon, title, subtitle, action, wide, children }: { icon: ReactNode; title: string; subtitle?: string; action?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <Card className={cn(wide && "lg:col-span-2")}>
      <CardHeader icon={icon} title={title} subtitle={subtitle} action={action} />
      <div className="px-5 pb-5">{children}</div>
    </Card>
  );
}
const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-[13.5px] text-muted">{children}</p>;

/** saved when the field is left (each keystroke would be a draft change) */
function Text({ label, value, onSave, wrap, hint, ...rest }: { label: string; value?: string; onSave: (v: string) => unknown; wrap?: string; hint?: string; type?: string; dir?: "ltr" | "rtl"; placeholder?: string }) {
  return (
    <Input key={value ?? ""} label={label} defaultValue={value ?? ""} hint={hint} wrapClassName={wrap} {...rest}
      onBlur={(e) => { const v = e.target.value.trim(); if (v !== (value ?? "")) void onSave(v); }} />
  );
}

function ColorPick({ label, value, onSave }: { label: string; value?: string; onSave: (v: string) => unknown }) {
  return (
    <label className="flex items-center gap-3 rounded-xl border border-line px-3 py-2">
      <input type="color" aria-label={label} defaultValue={value || "#c9a24b"} key={value} onBlur={(e) => e.target.value !== value && void onSave(e.target.value)} className="size-9 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent p-0" />
      <span className="min-w-0 flex-1 text-[13.5px] font-semibold">{label}</span>
      <span className="num text-[12.5px] text-muted" dir="ltr">{value || "—"}</span>
    </label>
  );
}

function ImagePick({ label, value, onPick, max = 480, small }: { label: string; value?: string | null; onPick: (v: string | null) => unknown; max?: number; small?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!/^image\//.test(f.type)) return void toast({ tone: "error", title: "اختار صورة (PNG أو JPG أو SVG)" });
    await onPick(await shrinkPng(f, max));
  };
  return (
    <div className={cn("grid gap-1.5", small && "justify-items-start")}>
      {small ? null : <span className="text-[13px] font-semibold">{label}</span>}
      <div className={cn("flex items-center gap-2", !small && "rounded-xl border border-line p-2")}>
        <button type="button" onClick={() => ref.current?.click()} aria-label={`${label}: ${value ? "تغيير" : "رفع"}`}
          className={cn("grid shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-white hover:border-brass", small ? "h-11 w-20" : "h-16 w-full")}>
          {value ? <img src={value} alt="" className="size-full object-contain p-1" /> : <span className="flex items-center gap-1 text-[12px] text-muted"><Upload className="size-3.5" />{small ? label : "رفع"}</span>}
        </button>
        {value ? <IconButton size="sm" label={`شيل ${label}`} onClick={() => void onPick(null)}><Trash2 /></IconButton> : null}
      </div>
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
    </div>
  );
}

/** أرشيف المستندات: needs «إضافة» / «حذف» on ملف الشركة */
function Docs({ c, set }: { c: Company; set: (p: Partial<Company>) => unknown }) {
  const area = useArea();
  const repo = useRepo();
  const { restaurant, staff } = useSession();
  const { toast } = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const [cat, setCat] = useState(DOC_CATS[0]);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const docs = (c.docs ?? []).filter((d) => !filter || d.category === filter);
  const add = async (files: FileList | null) => {
    if (!files?.length || !restaurant) return;
    setBusy(true);
    try {
      const added: NonNullable<Company["docs"]> = [];
      for (const f of Array.from(files)) {
        const r = await uploadCompanyDoc(repo, restaurant.id, f);
        if ("error" in r) { toast({ tone: "error", title: f.name, description: r.error }); continue; }
        added.push({ id: uuid(), name: f.name.replace(/\.[^.]+$/, ""), category: cat, path: r.path, mime: f.type, size: f.size, addedBy: staff?.name, addedAt: new Date().toISOString() });
      }
      if (added.length) {
        await set({ docs: [...added, ...(c.docs ?? [])] });
        toast({ tone: "success", title: added.length === 1 ? "اتضاف المستند" : `اتضاف ${added.length} مستندات` });
      }
    } finally {
      setBusy(false);
    }
  };
  const open = async (path: string) => {
    const url = await openCompanyDoc(repo, path);
    if (url) window.open(url, "_blank", "noopener");
    else toast({ tone: "error", title: "تعذر فتح المستند" });
  };
  const up = (id: string, p: Partial<NonNullable<Company["docs"]>[number]>) => set({ docs: (c.docs ?? []).map((x) => (x.id === id ? { ...x, ...p } : x)) });
  return (
    <Section icon={<FileText />} title="أرشيف المستندات" subtitle={`عقود، سجلات، شهادات… PDF أو صور لحد ${DOC_MAX_MB} ميجا. المستندات خاصة: بتتفتح بلينك مؤقت لمن عنده الصلاحية بس`}
      action={area.add ? (
        <div className="flex items-center gap-2">
          <select aria-label="تصنيف المستند" value={cat} onChange={(e) => setCat(e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2 text-[13px]">
            {DOC_CATS.map((x) => <option key={x}>{x}</option>)}
          </select>
          <Button size="sm" icon={<Upload />} loading={busy} onClick={() => ref.current?.click()}>رفع</Button>
          <input ref={ref} type="file" multiple accept="application/pdf,image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
        </div>
      ) : null}>
      {(c.docs ?? []).length ? (
        <>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {["", ...DOC_CATS.filter((x) => (c.docs ?? []).some((d) => d.category === x))].map((x) => (
              <button key={x || "all"} type="button" onClick={() => setFilter(x)} aria-pressed={filter === x}
                className={cn("rounded-full border px-3 py-1 text-[13px] font-semibold", filter === x ? "border-brass bg-brass/15 text-brass-text" : "border-line text-muted hover:text-ink")}>
                {x || "الكل"}
              </button>
            ))}
          </div>
          <ul className="grid gap-2">
            {docs.map((d) => (
              <li key={d.id} className="grid items-end gap-2 rounded-xl border border-line p-3 sm:grid-cols-[auto_1.6fr_1fr_1fr_auto]">
                <span className="grid size-10 place-items-center rounded-lg bg-surface-3 text-ink-2">{d.mime === "application/pdf" ? <FileText className="size-5" /> : <ImageIcon className="size-5" />}</span>
                <fieldset disabled={!area.edit} className="contents">
                  <Text label="اسم المستند" value={d.name} onSave={(name) => up(d.id, { name })} />
                  <Select label="التصنيف" value={d.category} onChange={(e) => void up(d.id, { category: e.target.value })} options={[...new Set([...DOC_CATS, d.category])].map((x) => ({ value: x, label: x }))} />
                  <Text label="تاريخ الانتهاء" type="date" value={d.expires} onSave={(expires) => up(d.id, { expires })} />
                </fieldset>
                <div className="flex items-center gap-1">
                  <IconButton size="sm" label="فتح" onClick={() => void open(d.path)}><ExternalLink /></IconButton>
                  {area.delete ? <IconButton size="sm" label="حذف" onClick={() => void set({ docs: (c.docs ?? []).filter((x) => x.id !== d.id) })}><Trash2 /></IconButton> : null}
                </div>
                <p className="text-[12px] text-muted sm:col-span-5">{[d.addedBy, new Date(d.addedAt).toLocaleDateString("ar-EG", { timeZone: "Africa/Cairo" }), `${Math.max(1, Math.round(d.size / 1024))} ك.ب`].filter(Boolean).join(" · ")}{d.expires ? <Badge tone="warn" size="sm" className="ms-2">بينتهي {d.expires}</Badge> : null}</p>
              </li>
            ))}
          </ul>
        </>
      ) : <Empty>لسه مفيش مستندات.</Empty>}
    </Section>
  );
}
