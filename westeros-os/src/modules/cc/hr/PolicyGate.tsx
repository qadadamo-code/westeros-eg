/**
 * تنبيه تعديلات اللائحة (Mohammed 2026-12-12 «يجب إشعار الموظفين بكل تعديل في بوب آب يظهر لليوزر الموظف»):
 * بعد الدخول، أي تعديل لسه الموظف ما قراهوش بيظهر في نافذة لحد ما يضغط «قريت وموافق» (بيتسجل ack فيه policyNotices).
 * المالك والأدمن مش بيظهر لهم.
 */
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { BellRing } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive, useScope } from "@/data/hooks";
import { Button, Card } from "@/ui";
import { freeRole } from "../devices/staffDevice";
import { K, settingsOf } from "./model";
import { policyOf, unreadNotices } from "./policy";

const todayCairo = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

export function PolicyGate() {
  const s = useSession();
  const { restaurantId } = useScope();
  const staff = s.status === "ready" ? s.staff : null;
  // برا المطعم (شاشة القفل أو الدخول) مفيش قاعدة بيانات: ما نعملش حاجة
  if (!restaurantId || !staff || freeRole(staff.role)) return null;
  return <Gate staff={staff} />;
}

function Gate({ staff }: { staff: { id: string; name: string; role: string } }) {
  const db = useDb();
  const off = false;
  const settings = useLive("hrDocs", { where: { kind: K.settings } }, { enabled: !off });
  const acks = useLive("hrDocs", { where: { kind: K.ack, memberId: staff?.id ?? "-" } }, { enabled: !off });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Set<string>>(new Set());
  const list = useMemo(() => {
    if (off || settings.loading || acks.loading) return [];
    const read = new Set<string>(done);
    for (const a of acks.data) for (const id of ((a.data as { policyNotices?: string[] }).policyNotices ?? [])) read.add(id);
    return unreadNotices(policyOf(settingsOf(settings.data[0] ?? null)), read, null);
  }, [off, settings.loading, settings.data, acks.loading, acks.data, done]);
  if (!staff || !list.length) return null;
  const ok = async () => {
    setBusy(true);
    const ids = list.map((n) => n.id);
    try {
      await db.insert("hrDocs", { kind: K.ack, code: "", name: `قرأ تعديلات اللائحة (${ids.length})`, memberId: staff.id, branchId: null, status: "active", date: todayCairo(), data: { policyNotices: ids } });
    } catch { /* offline or not allowed: hide for now, it shows again next time */ }
    setDone(new Set([...done, ...ids]));
    setBusy(false);
  };
  return createPortal(
    <div className="fixed inset-0 z-[200] grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="تعديلات في لائحة العمل">
      <Card className="max-h-[85vh] w-full max-w-lg overflow-y-auto">
        <div className="mb-3 flex items-center gap-2"><BellRing className="size-5 text-primary" /><h2 className="text-[17px] font-bold">تعديلات في لائحة العمل</h2></div>
        <p className="mb-3 text-[13.5px] text-muted">{staff.name}، الإدارة عدّلت القواعد دي. اقراها كويس، وهتلاقي اللائحة كاملة في صفحتك.</p>
        <div className="grid gap-3">
          {list.map((n) => (
            <div key={n.id} className="rounded-xl border border-line p-3">
              <p className="font-semibold">{n.title}</p>
              <p className="text-[12px] text-muted">{new Date(n.at).toLocaleDateString("ar-EG", { dateStyle: "medium", timeZone: "Africa/Cairo" })}</p>
              <p className="mt-1 whitespace-pre-line text-[14px] leading-7">{n.lines.join("\n")}</p>
            </div>
          ))}
        </div>
        <Button className="mt-4 w-full" disabled={busy} onClick={ok}>قريت وموافق</Button>
      </Card>
    </div>,
    document.body,
  );
}
