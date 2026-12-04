/**
 * بوابة الجهاز (Saqr 2026-12-04): لما «الكاشير يفتح على الأجهزة المسجلة بس» شغال، الجهاز اللي مش متسجل بيطلب التسجيل
 * ويستنى موافقة المدير. جهاز الكول سنتر بيروح لشاشة الكول سنتر، وجهاز الكاشير الرئيسي بياخد كود الفواتير بتاعه.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { Ban, Hourglass, MonitorSmartphone } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import { Button, Card, Input, Segmented, Select, Skeleton, useToast } from "@/ui";
import { deviceCode, setDeviceCode } from "@/modules/pos/sale";
import { listsOf } from "../lib";
import { askRegister, DEVICE_KINDS, kindLabel, useDevices, useThisDevice, type DeviceKind } from "./model";

const isManager = (role: string | null | undefined) => role === "owner" || role === "admin" || role === "manager";

/** where: the screen being opened (the cashier, or the call center) */
export function DeviceGate({ where, children }: { where: "pos" | "callcenter"; children: ReactNode }) {
  const me = useThisDevice();
  const settings = useLive("mfgSettings").data[0] ?? null;
  const only = !!listsOf(settings).posDevicesOnly;
  const { branchId, switchBranch, branches } = useSession();
  const d = me.active ? me.data : null;
  // the device works at its own branch
  const devBranch = me.active ? me.row?.branchId ?? null : null;
  useEffect(() => {
    if (devBranch && devBranch !== branchId && branches.some((b) => b.id === devBranch)) switchBranch(devBranch);
  }, [devBranch]); // eslint-disable-line react-hooks/exhaustive-deps
  // the main cashier takes its receipt and shift code
  useEffect(() => {
    if (d?.deviceKind === "main" && d.code && d.code !== deviceCode()) setDeviceCode(d.code);
  }, [d?.deviceKind, d?.code]);

  if (me.loading && !settings) return <Skeleton className="m-6 h-40" />;
  if (d?.deviceKind === "callcenter" && where === "pos") return <Navigate to="/callcenter" replace />;
  if (d && d.deviceKind !== "callcenter" && where === "callcenter") return <Navigate to="/pos" replace />;
  if (!only || d) return <>{children}</>;
  return <Register where={where} />;
}

function Register({ where }: { where: "pos" | "callcenter" }) {
  const db = useDb();
  const { toast } = useToast();
  const { staff, branchId, branches } = useSession();
  const me = useThisDevice();
  const rows = useDevices();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<DeviceKind>(where === "callcenter" ? "callcenter" : "main");
  const tills = branches.filter((b) => !b.isCentral);
  const [branch, setBranch] = useState(branchId && tills.some((b) => b.id === branchId) ? branchId : tills[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const boss = isManager(staff?.role);

  if (me.row?.status === "pending")
    return (
      <Card className="mx-auto mt-12 grid max-w-md gap-3 p-6 text-center">
        <Hourglass className="mx-auto size-10 animate-pulse text-warn" />
        <h2 className="text-[18px] font-bold">مستني موافقة المدير</h2>
        <p className="text-[14px] text-muted">الجهاز «{me.data?.name}» ({kindLabel(me.data?.deviceKind ?? "main")}) طلب يتسجل. المدير يوافق من اعدادات التشغيل ← الكاشير ← أجهزة الكاشير والكول سنتر.</p>
      </Card>
    );
  if (me.row?.status === "off")
    return (
      <Card className="mx-auto mt-12 grid max-w-md gap-3 p-6 text-center">
        <Ban className="mx-auto size-10 text-danger" />
        <h2 className="text-[18px] font-bold">الجهاز ده موقوف</h2>
        <p className="text-[14px] text-muted">الجهاز «{me.data?.name}» اتوقف من اعدادات التشغيل. كلم المدير يشغله تاني.</p>
      </Card>
    );

  const send = async () => {
    if (!name.trim()) return toast({ tone: "warn", title: "اكتب اسم الجهاز" });
    setBusy(true);
    try {
      await askRegister(db, { id: me.id, name, kind, branchId: branch || null, who: staff?.name ?? "", approve: boss, rows, currentCode: deviceCode() });
      toast({ tone: "success", title: boss ? "الجهاز اتسجل" : "طلب التسجيل اتبعت للمدير" });
    } catch (e) {
      toast({ tone: "error", title: "تعذر تسجيل الجهاز", description: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="mx-auto mt-10 grid max-w-lg gap-4 p-6">
      <div className="flex items-center gap-3">
        <MonitorSmartphone className="size-9 text-primary" />
        <div>
          <h2 className="text-[18px] font-bold">الجهاز ده مش متسجل</h2>
          <p className="text-[13.5px] text-muted">{where === "callcenter" ? "شاشة الكول سنتر" : "الكاشير"} بيفتح على الأجهزة المسجلة بس. سجّل الجهاز{boss ? "" : " والمدير يوافق"}.</p>
        </div>
      </div>
      <Input label="اسم الجهاز" placeholder="مثلاً: كاشير 1، تابلت الصالة، كول سنتر 1" value={name} onChange={(e) => setName(e.target.value)} />
      <Segmented label="نوع الجهاز" value={kind} onChange={setKind} options={DEVICE_KINDS.map((k) => ({ value: k.value, label: k.label }))} />
      <p className="-mt-2 text-[12.5px] text-muted">{DEVICE_KINDS.find((k) => k.value === kind)?.note}</p>
      {tills.length > 1 ? <Select label="الفرع" value={branch} onChange={(e) => setBranch(e.target.value)} options={tills.map((b) => ({ value: b.id, label: b.name.ar || b.name.en }))} /> : null}
      <Button block size="lg" loading={busy} onClick={() => void send()}>{boss ? "سجّل الجهاز" : "ابعت طلب التسجيل"}</Button>
    </Card>
  );
}
