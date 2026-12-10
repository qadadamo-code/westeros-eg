/** اعدادات التشغيل > المطبخ > ستيكرات اليومي (Saqr 2026-12-10): the prep items, their shelf life and the sticker design. */
import { useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { useDb } from "@/data/hooks";
import type { MfgSettings } from "@/data/types";
import { listsOf } from "@/modules/cc/lib";
import { Head } from "@/modules/cc/Help";
import { LABEL_SIZES } from "@/modules/production/Label";
import { Button, Card, IconButton, Input, Segmented, Switch, useToast } from "@/ui";
import { DailyLabel } from "./DailyLabel";
import { expiryOf, type DailyItem } from "./model";

const SAMPLE_AT = new Date(new Date().setHours(9, 5, 0, 0)).toISOString();

export function DailySettings({ settings, readOnly }: { settings: MfgSettings; readOnly: boolean }) {
  const db = useDb();
  const { toast } = useToast();
  const lists = listsOf(settings);
  const [rows, setRows] = useState<DailyItem[]>(() => lists.dailyLabels ?? []);
  const [design, setDesign] = useState<1 | 2>(lists.dailyLabelDesign ?? 2);
  const [busy, setBusy] = useState(false);
  const set = (id: string, p: Partial<DailyItem>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const save = async () => {
    const clean = rows.map((r) => ({ ...r, name: r.name.trim(), hours: Math.max(1, Math.round(Number(r.hours) || 0)) })).filter((r) => r.name);
    setBusy(true);
    try {
      await db.update("mfgSettings", settings.id, { lists: { ...listsOf(settings), dailyLabels: clean, dailyLabelDesign: design } });
      setRows(clean);
      toast({ tone: "success", title: "اتحفظ" });
    } finally {
      setBusy(false);
    }
  };
  const sample = rows.find((r) => r.name.trim()) ?? { id: "x", name: "طماطم مقطعة", hours: 12 };
  return (
    <Card className="grid gap-4 p-4">
      <Head title="ستيكرات الأعمال اليومية" help="الأصناف اللي بتتحضر كل يوم في المطبخ (طماطم، خس، صوصات...) ومدة صلاحية كل صنف بالساعات. من شاشة المطبخ زرار «ستيكرات» بيطبعها على طابعة الستيكرات، والمسؤول هو المستخدم الداخل." action={readOnly ? null : <Button size="sm" icon={<Save />} loading={busy} onClick={() => void save()}>حفظ</Button>} />
      <div className="grid gap-2">
        {rows.map((r) => (
          <div key={r.id} className="grid grid-cols-[1fr_7rem_auto] items-end gap-2 rounded-xl border border-line p-2 sm:grid-cols-[1fr_7rem_auto_auto_auto]">
            <Input label="الصنف" value={r.name} disabled={readOnly} onChange={(e) => set(r.id, { name: e.target.value })} placeholder="مثلاً: خس مقطع" />
            <Input label="الصلاحية (ساعة)" type="number" inputMode="numeric" min={1} value={String(r.hours)} disabled={readOnly} onChange={(e) => set(r.id, { hours: Number(e.target.value) })} />
            <IconButton label="حذف" disabled={readOnly} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}><Trash2 /></IconButton>
            <div className="col-span-3 flex flex-wrap gap-4 sm:col-span-1 sm:col-start-4 sm:row-start-1"><Switch checked={!!r.afterOpen} disabled={readOnly} onChange={(v) => set(r.id, { afterOpen: v })} label="من وقت الفتح" /></div>
            <div className="col-span-3 sm:col-span-1 sm:col-start-5 sm:row-start-1"><Switch checked={r.active !== false} disabled={readOnly} onChange={(v) => set(r.id, { active: v })} label="شغال" /></div>
          </div>
        ))}
        {readOnly ? null : <div><Button variant="secondary" icon={<Plus />} onClick={() => setRows((rs) => [...rs, { id: crypto.randomUUID(), name: "", hours: 24, active: true }])}>صنف جديد</Button></div>}
      </div>
      <div className="grid gap-2">
        <Segmented size="sm" label="تصميم الستيكر" value={String(design) as "1" | "2"} onChange={(v) => setDesign(v === "2" ? 2 : 1)} options={[{ value: "1", label: "تصميم 1" }, { value: "2", label: "تصميم 2" }]} />
        <div className="w-fit rounded-lg bg-white p-2 shadow-sf-sm"><DailyLabel s={{ itemId: sample.id, name: sample.name || "طماطم مقطعة", qty: 1, madeAt: SAMPLE_AT, expiresAt: expiryOf(SAMPLE_AT, sample.hours || 12), by: "خالد", afterOpen: sample.afterOpen, hours: sample.hours || 12 }} size={LABEL_SIZES[0]} design={design} /></div>
      </div>
    </Card>
  );
}
