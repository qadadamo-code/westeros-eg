/** أجهزة الموظفين (Mohammed 2026-12-12): اعتماد موبايل كل موظف، وتغيير الجهاز، وقفل «كل موظف من جهازه بس». */
import { useMemo, useState } from "react";
import { Check, Smartphone, Unlink, X } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import type { StaffRequest } from "@/data/types";
import { Badge, Button, Card, CardHeader, IconButton, Segmented, Switch, Table, useToast } from "@/ui";
import { useArea } from "../useAccess";
import { listsOf } from "../lib";
import { approveDevice, declineDevice, unbindDevice, USER_DEVICE, userDeviceOf } from "../devices/staffDevice";
import { useHrx } from "./useHrx";

const when = (iso: string) => new Date(iso).toLocaleString("ar-EG", { day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" });

export default function StaffDevices() {
  const db = useDb();
  const hrx = useHrx();
  const { toast } = useToast();
  const { staff } = useSession();
  const edit = useArea().edit;
  const settings = useLive("mfgSettings").data[0] ?? null;
  const lists = listsOf(settings);
  const all = useLive("staffRequests", { where: { kind: USER_DEVICE }, orderBy: [{ field: "createdAt", dir: "desc" }] }).data.filter((r) => r.kind === USER_DEVICE);
  const rows = useMemo(() => all.filter((r) => hrx.visible.some((m) => m.id === r.memberId)), [all, hrx.visible]);
  const [tab, setTab] = useState<"pending" | "active" | "old">("pending");
  const by = staff?.name ?? "";
  // one line per device: its newest waiting request
  // one line per employee: their newest waiting request (deciding it decides the rest)
  const pending = rows.filter((r, i) => r.status === "pending" && !rows.slice(0, i).some((o) => o.status === "pending" && o.memberId === r.memberId));
  const active = rows.filter((r) => r.status === "active");
  const shown = tab === "pending" ? pending : tab === "active" ? active : rows.filter((r) => r.status !== "pending" && r.status !== "active");
  const noDevice = hrx.visible.filter((m) => m.active && m.role !== "owner" && m.role !== "admin" && !active.some((r) => r.memberId === m.id));

  const setLock = (on: boolean) => {
    if (!settings) return;
    if (on && noDevice.length) toast({ tone: "warn", title: `${noDevice.length} موظف لسه من غير جهاز معتمد`, description: "هيطلب منهم رقم الموبايل ويستنوا موافقتك أول ما يدخلوا." });
    void db.update("mfgSettings", settings.id, { lists: { ...lists, staffDeviceLock: on } });
  };
  const oops = (e: unknown) => toast({ tone: "error", title: "ما اتسجلش", description: String((e as Error)?.message ?? e) });
  const approve = (r: StaffRequest) => void approveDevice(db, all, r, by).then(() => toast({ tone: "success", title: `اتعتمد جهاز ${hrx.name(r.memberId)}` }), oops);
  const decline = (r: StaffRequest) => void declineDevice(db, r, by).then(() => toast({ tone: "warn", title: `اترفض طلب ${hrx.name(r.memberId)}` }), oops);
  const approveAll = async () => {
    // one device per person: the newest request of each
    const seen = new Set<string>();
    for (const r of pending) if (r.memberId && !seen.has(r.memberId) && !active.some((a) => a.memberId === r.memberId)) { seen.add(r.memberId); await approveDevice(db, all, r, by); }
    toast({ tone: "success", title: `اتعتمد ${seen.size} جهاز` });
  };

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader title="كل موظف يدخل من جهازه بس" subtitle="أجهزة المطعم المسجلة (الكاشير، المطبخ، الكول سنتر…) مفتوحة لأي موظف بالـ PIN بتاعه. الموبايل الشخصي بيتعتمد لموظف واحد. المالك والأدمن مش مربوطين بجهاز." icon={<Smartphone />} />
        <div className="grid gap-2 p-4 pt-0">
          <Switch checked={!!lists.staffDeviceLock} disabled={!edit || !settings} onChange={setLock} label="تشغيل القفل" description="وهو مقفول، كل موبايل بيدخل منه موظف بيتسجل هنا لوحده علشان تعتمده الأول، وبعدين شغّل القفل." />
          {noDevice.length ? <p className="text-[13px] text-muted">من غير جهاز معتمد: {noDevice.map((m) => m.name).join("، ")}</p> : null}
        </div>
      </Card>
      <Card>
        <div className="flex flex-wrap items-center gap-2 p-4">
          <Segmented label="الأجهزة" value={tab} onChange={setTab} options={[{ value: "pending", label: `طلبات (${pending.length})` }, { value: "active", label: `معتمدة (${active.length})` }, { value: "old", label: "قديمة ومرفوضة" }]} />
          {tab === "pending" && pending.length > 1 && edit ? <Button size="sm" onClick={() => void approveAll()}><Check className="size-4" /> اعتمد الكل</Button> : null}
        </div>
        <Table rows={shown} rowKey={(r) => r.id} empty={tab === "pending" ? "مفيش طلبات." : "مفيش أجهزة."}
          columns={[
            { key: "m", header: "الموظف", cell: (r) => <span className="font-semibold">{hrx.name(r.memberId)}</span> },
            { key: "d", header: "الجهاز", cell: (r) => { const d = userDeviceOf(r); return <span>{d.label || "جهاز"} {d.change ? <Badge size="sm" tone="warn">تغيير جهاز</Badge> : null}</span>; } },
            { key: "p", header: "الموبايل", hideOnMobile: true, cell: (r) => { const d = userDeviceOf(r); return d.phone ? <span dir="ltr" className="num">{d.phone} {d.phoneOk ? "✓" : ""}</span> : d.auto ? <span className="text-muted">اتسجل لوحده</span> : "—"; } },
            { key: "t", header: "التاريخ", hideOnMobile: true, cell: (r) => when(r.createdAt) },
            { key: "s", header: "", align: "end", cell: (r) => !edit ? null : r.status === "pending" ? (
              <span className="inline-flex items-center gap-1">{active.some((a) => a.memberId === r.memberId) ? <Badge size="sm" tone="warn">فك ربط جهازه القديم الأول</Badge> : <Button size="sm" onClick={() => approve(r)}><Check className="size-4" /> اعتمد</Button>}<IconButton label="ارفض" onClick={() => decline(r)}><X /></IconButton></span>
            ) : r.status === "active" ? <Button size="sm" variant="ghost" onClick={() => void unbindDevice(db, r, by).then(() => toast({ tone: "success", title: `اتفك ربط جهاز ${hrx.name(r.memberId)}` }), oops)}><Unlink className="size-4" /> فك الربط</Button> : r.status === "declined" ? <span className="inline-flex items-center gap-1"><Badge size="sm">مرفوض</Badge>{active.some((a) => a.memberId === r.memberId) ? null : <Button size="sm" variant="ghost" onClick={() => approve(r)}><Check className="size-4" /> اعتمده</Button>}</span> : <Badge size="sm">متوقف</Badge> },
          ]} />
      </Card>
    </div>
  );
}
