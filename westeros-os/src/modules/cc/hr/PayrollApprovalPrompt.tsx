/**
 * كشف رواتب مستني موافقة الإدارة (Mohammed 2026-12-12): بوب آب على أي صفحة للي بيوافق، فيه «افتح الكشوف» و«بعدين».
 * خفيف عشان بيتحمل مع الشاشة الرئيسية: مفيش استيراد من الحسابات.
 */
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Wallet } from "lucide-react";
import { useSession } from "@/auth/session";
import { useLive } from "@/data/hooks";
import { Button, Dialog } from "@/ui";
import { listsOf } from "../lib";
import { memberCan } from "../perms";
import { ring } from "../approvals/ApprovalInbox";

const later = new Set<string>();

export function PayrollApprovalPrompt() {
  const { staff } = useSession();
  const lists = listsOf(useLive("mfgSettings").data[0] ?? null);
  const can = !!staff && (staff.role === "owner" || staff.role === "admin" || (staff.role === "manager" && memberCan(staff, lists, "hr.approve")));
  const rows = useLive("finDocs", { where: { kind: "payroll", status: "review" } }, { enabled: can }).data;
  const loc = useLocation();
  const nav = useNavigate();
  const [, bump] = useState(0);
  const here = loc.pathname.startsWith("/hr/payslips");
  const doc = can && !here ? rows.find((d) => d.status === "review" && !later.has(d.id)) ?? null : null;
  useEffect(() => { if (doc) ring(); }, [doc?.id]);
  if (!doc) return null;
  const sent = (doc.data as { sentBy?: string }).sentBy;
  const close = () => (later.add(doc.id), bump((n) => n + 1));
  return (
    <Dialog open onClose={close} size="sm" title={`${doc.name} مستني موافقتك`} description={sent ? `بعته ${sent} من الموارد البشرية.` : undefined}
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={close}>بعدين</Button><Button icon={<Wallet />} onClick={() => (close(), nav("/hr/payslips"))}>افتح الكشف</Button></div>}>
      <p className="text-[14px] text-muted">راجع الكشف ووافق عليه عشان يروح الحسابات «جاهز للصرف»، أو رجّعه بملاحظة.</p>
    </Dialog>
  );
}
