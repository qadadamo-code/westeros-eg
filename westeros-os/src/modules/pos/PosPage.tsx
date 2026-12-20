import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Route, Routes, useNavigate } from "react-router-dom";
import { useApproval } from "@/auth/approval";
import { useSession } from "@/auth/session";
import { useLive } from "@/data/hooks";
import { listsOf } from "@/modules/cc/lib";
import { memberCan } from "@/modules/cc/perms";
import { PageFallback } from "@/shell/AppShell";
import Register from "./Register";

const ShiftPage = lazy(() => import("./ShiftPage"));
const SafeMoves = lazy(() => import("@/modules/cc/finance/SafeMoves"));
const EtaQueue = lazy(() => import("./EtaQueue"));
const ZatcaQueue = lazy(() => import("@/modules/settings/zatca/ZatcaQueue"));

export default function PosPage() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route index element={<Register />} />
        <Route path="shift" element={<ShiftPage />} />
        {/* حركة الصناديق والخزائن من الكاشير بصلاحية «تقرير حركة الصناديق» (Saqr 2026-12-08) */}
        <Route path="safe" element={<SafeMoves />} />
        <Route path="eta" element={<ManagerOnly what="فتح شاشة ETA"><EtaQueue /></ManagerOnly>} />
        <Route path="zatca" element={<ZatcaQueue />} />
        <Route path="*" element={<Register />} />
      </Routes>
    </Suspense>
  );
}

/** Saqr 2026-12-18: شاشة ETA للمدير بس؛ غيره لازم الرقم السري لمدير، وإلا يرجع للكاشير (حتى لو فتح الرابط مباشرة) */
function ManagerOnly({ what, children }: { what: string; children: ReactNode }) {
  const { staff } = useSession();
  const approve = useApproval();
  const nav = useNavigate();
  // Saqr 2026-12-20: بصلاحية «شاشة الإيصالات الإلكترونية (ETA)» في الأدوار، مش بمستوى الدور
  const q = useLive("mfgSettings");
  const ready = !q.loading;
  const boss = ready && memberCan(staff, listsOf(q.data[0] ?? null), "pos.eta");
  const [ok, setOk] = useState(boss);
  useEffect(() => {
    if (!ready) return;
    if (boss) return setOk(true);
    let alive = true;
    void approve({ kind: "eta.open" }, what).then((m) => {
      if (!alive) return;
      if (m) setOk(true);
      else nav("/pos", { replace: true });
    });
    return () => {
      alive = false;
    };
  }, [boss, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return ok ? <>{children}</> : <PageFallback />;
}
