/**
 * طلب تسجيل جهاز المطبخ المركزي من شاشة «تصنيع صنف» نفسها (Saqr 2026-12-29): الجهاز اللي مش متعرّف بيطلب التسجيل من هنا،
 * والطلب بيستنى موافقة الإدارة (إعدادات التشغيل ← التصنيع ← الأجهزة)، ولما يتوافق عليه الشاشة بتفتح لوحدها.
 */
import { useState } from "react";
import { Hourglass, ShieldCheck } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb } from "@/data/hooks";
import { Button, Card, Dialog, Input, useToast } from "@/ui";
import { deviceCode } from "@/modules/pos/sale";
import { askRegister, kindLabel, useDevices, useThisDevice } from "./model";

export function MfgDeviceAsk({ bare = false }: { bare?: boolean }) {
  const db = useDb();
  const { toast } = useToast();
  const { staff, branches } = useSession();
  const me = useThisDevice();
  const rows = useDevices();
  const central = branches.find((b) => b.isCentral) ?? null;
  const [name, setName] = useState(() => `تابلت المطبخ المركزي ${rows.filter((r) => (r.data as { deviceKind?: string }).deviceKind === "mfg").length + 1}`);
  const [busy, setBusy] = useState(false);
  const pending = me.row?.status === "pending" && me.data?.deviceKind === "mfg";
  const other = me.active && me.data && me.data.deviceKind !== "mfg";

  const ask = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await askRegister(db, { id: me.id, name, kind: "mfg", branchId: central?.id ?? null, who: staff?.name ?? "", approve: false, rows, currentCode: deviceCode(), old: me.row });
      toast({ tone: "success", title: "اتبعت طلب التسجيل", description: "أول ما الإدارة توافق، الشاشة هتفتح لوحدها." });
    } catch (e) {
      toast({ tone: "error", title: "ما اتبعتش", description: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  const Box = bare ? "div" : Card;
  return (
    <Box className={bare ? "grid gap-4 text-center" : "mx-auto mt-8 grid max-w-md gap-4 p-6 text-center"}>
      {pending ? <Hourglass className="mx-auto size-10 text-warn" /> : <ShieldCheck className="mx-auto size-10 text-muted" />}
      <h2 className="text-[19px] font-bold">{pending ? "مستني موافقة الإدارة" : "تصنيع الأصناف من جهاز المطبخ المركزي بس"}</h2>
      {pending ? (
        <p className="text-[14px] text-muted">طلب تسجيل الجهاز ده «{me.data?.name}» وصل للإدارة. أول ما يتوافق عليه من إعدادات التشغيل ← التصنيع ← الأجهزة، الشاشة هتفتح لوحدها.</p>
      ) : (
        <>
          <p className="text-[14px] text-muted">
            {other ? `الجهاز ده متسجل كـ «${kindLabel(me.data!.deviceKind)}». ` : "الجهاز ده مش متسجل جهاز مطبخ مركزي. "}
            اطلب تسجيله من هنا، والإدارة توافق.
          </p>
          <Input label="اسم الجهاز" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          <Button size="lg" loading={busy} disabled={!name.trim()} onClick={() => void ask()}>اطلب تسجيل الجهاز ده</Button>
        </>
      )}
    </Box>
  );
}

/** لسه مفيش جهاز مطبخ مركزي متعرّف: الشاشة شغالة على أي جهاز، وزرار صغير لطلب تسجيل الجهاز ده */
export function MfgDeviceBar() {
  const me = useThisDevice();
  const [open, setOpen] = useState(false);
  if (me.loading || (me.active && me.data?.deviceKind !== "mfg")) return null;
  const pending = me.row?.status === "pending" && me.data?.deviceKind === "mfg";
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
        {pending ? <Hourglass className="size-5 shrink-0 text-warn" /> : <ShieldCheck className="size-5 shrink-0 text-muted" />}
        <span className="min-w-0 flex-1 text-[14px] font-semibold">{pending ? `طلب تسجيل «${me.data?.name}» جهاز مطبخ مركزي مستني موافقة الإدارة` : "لسه مفيش جهاز مطبخ مركزي متعرّف، فأي جهاز بيصنّع. أول ما الإدارة توافق على جهاز، هو بس اللي بيصنّع"}</span>
        {pending ? null : <Button size="sm" onClick={() => setOpen(true)}>اطلب تسجيله</Button>}
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} size="sm" title="تسجيل جهاز المطبخ المركزي">
        <MfgDeviceAsk bare />
      </Dialog>
    </>
  );
}
