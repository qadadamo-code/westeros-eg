/**
 * بوابة جهاز الموظف (Mohammed 2026-12-12): بعد الدخول بالـ PIN من موبايل شخصي، الحساب يفتح من جهازه المعتمد بس.
 * القفل بيتشغل من الموارد البشرية > أجهزة الموظفين. وهو مقفول، كل جهاز بيتسجل لوحده عند الدخول علشان الإدارة تعتمده بدري.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Hourglass, LogOut, Smartphone } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive, useScope } from "@/data/hooks";
import type { StaffRequest } from "@/data/types";
import { Button, Card, Input } from "@/ui";
import { listsOf } from "../lib";
import { thisDeviceId, useThisDevice } from "./model";
import { askDevice, deviceLabel, freeRole, samePhone, standOf, USER_DEVICE, userDeviceOf } from "./staffDevice";

export function StaffDeviceGate() {
  const { restaurantId } = useScope();
  // من غير مطعم (شاشة الدخول) مفيش قاعدة بيانات
  return restaurantId ? <Gate /> : null;
}

function Gate() {
  const s = useSession();
  const db = useDb();
  const staff = s.status === "ready" && s.method === "pin" ? s.staff : null;
  const exempt = !staff || freeRole(staff.role);
  const shared = useThisDevice();
  const settings = useLive("mfgSettings", undefined, { enabled: !exempt });
  const lock = !!listsOf(settings.data[0] ?? null).staffDeviceLock;
  const live = useLive("staffRequests", { where: { kind: USER_DEVICE, memberId: staff?.id ?? "-" } }, { enabled: !exempt });
  const deviceId = useMemo(thisDeviceId, []);
  // while waiting, look again every 10 s too: the approval must open the phone even if a live update is missed
  const [polled, setPolled] = useState<{ at: number; rows: StaffRequest[] } | null>(null);
  const rows = polled?.rows ?? live.data;
  const st = staff ? standOf(rows, staff.id, deviceId) : null;
  const waiting = !exempt && st?.stand === "pending";
  useEffect(() => {
    if (!waiting || !staff) return;
    const look = () => void db.list("staffRequests", { where: { kind: USER_DEVICE, memberId: staff.id } }).then((r) => setPolled({ at: Date.now(), rows: r })).catch(() => undefined);
    const t = setInterval(look, 10_000);
    return () => clearInterval(t);
  }, [waiting, staff?.id, db]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setPolled(null), [live.data]);
  const ready = !exempt && !live.loading && !shared.loading && !settings.loading;
  const onShared = shared.active;

  // القفل مش شغال: الجهاز بيتسجل لوحده (مرة) علشان الإدارة تعتمده قبل ما تشغّل القفل
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || onShared || lock || !staff || !st || st.mine || st.stand !== "new") return;
    const key = `${staff.id}|${deviceId}`;
    if (asked.current === key) return;
    asked.current = key;
    // ask the database itself first: a cached empty list on opening used to register the same phone again and again
    void db.list("staffRequests", { where: { kind: USER_DEVICE, memberId: staff.id } }).then((fresh) => {
      if (standOf(fresh, staff.id, deviceId).mine) return;
      return askDevice(db, staff.id, s.branchId, { deviceId, label: deviceLabel(), auto: true });
    }).catch(() => undefined);
  }, [ready, onShared, lock, staff?.id, st?.stand, st?.mine?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready || onShared || !lock || !staff || !st || st.stand === "ok") return null;
  return createPortal(<Blocked stand={st.stand} name={staff.name} phone={staff.phone} otherLabel={st.active ? userDeviceOf(st.active).label : ""} onAsk={(phone, ok) => askDevice(db, staff.id, s.branchId, { deviceId, label: deviceLabel(), phone, phoneOk: ok, change: !!st.active })} onOut={s.lock} />, document.body);
}

function Blocked({ stand, name, phone, otherLabel, onAsk, onOut }: { stand: "pending" | "declined" | "other" | "new"; name: string; phone: string | null; otherLabel: string; onAsk: (phone: string, ok: boolean) => Promise<unknown>; onOut: () => void }) {
  const [typed, setTyped] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    const known = !!phone && phone.replace(/\D/g, "").length >= 8;
    if (known && !samePhone(typed, phone)) return setErr("الرقم ده مش هو رقم موبايلك المتسجل عندنا");
    if (!known && typed.replace(/\D/g, "").length < 8) return setErr("اكتب رقم موبايلك");
    setBusy(true);
    setErr("");
    try {
      await onAsk(typed.trim(), known);
    } catch {
      setErr("الطلب ما اتبعتش، جرّب تاني");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-bg/95 p-4 backdrop-blur" dir="rtl">
      <Card className="grid w-full max-w-sm gap-3 p-6 text-center">
        {stand === "pending" ? (
          <>
            <Hourglass className="mx-auto size-10 text-gold" />
            <h2 className="text-[18px] font-bold">في انتظار اعتماد الإدارة</h2>
            <p className="text-[14px] text-muted">أهلاً {name}. طلب اعتماد الجهاز ده وصل للإدارة، وأول ما يتعتمد هيفتح لوحده.</p>
          </>
        ) : stand === "other" ? (
          <>
            <Smartphone className="mx-auto size-10 text-gold" />
            <h2 className="text-[18px] font-bold">حسابك مربوط بجهاز تاني</h2>
            <p className="text-[14px] text-muted">{name}، حسابك بيفتح من جهازك المعتمد{otherLabel ? ` (${otherLabel})` : ""} بس. لو غيّرت موبايلك، كلّم المدير يفك ربط الجهاز القديم الأول، وبعدها تقدر تطلب اعتماد الجهاز ده.</p>
          </>
        ) : stand === "declined" ? (
          <>
            <Smartphone className="mx-auto size-10 text-danger" />
            <h2 className="text-[18px] font-bold">الإدارة رفضت الجهاز ده</h2>
            <p className="text-[14px] text-muted">{name}، حسابك مش هيفتح من الجهاز ده. لو ده موبايلك فعلاً كلّم المدير يعتمده من الموارد البشرية ← أجهزة الموظفين.</p>
          </>
        ) : (
          <>
            <Smartphone className="mx-auto size-10 text-gold" />
            <h2 className="text-[18px] font-bold">{stand === "other" ? "حسابك مربوط بجهاز تاني" : "اعتماد الجهاز ده"}</h2>
            <p className="text-[14px] text-muted">
              {stand === "other" ? `حسابك بيفتح من جهازك المعتمد${otherLabel ? ` (${otherLabel})` : ""}. لو غيّرت موبايلك اطلب تغيير الجهاز والإدارة توافق.` : `أهلاً ${name}. حسابك بيفتح من موبايلك أنت بس. اكتب رقم موبايلك والإدارة تعتمد الجهاز.`}
            </p>
            <Input label="رقم موبايلك" value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="tel" dir="ltr" className="num" />
            {err ? <p className="text-[13px] text-danger">{err}</p> : null}
            <Button onClick={() => void send()} disabled={busy}>{stand === "other" ? "اطلب تغيير الجهاز" : "ابعت طلب الاعتماد"}</Button>
          </>
        )}
        <Button variant="ghost" onClick={onOut}><LogOut className="size-4" /> خروج</Button>
      </Card>
    </div>
  );
}
