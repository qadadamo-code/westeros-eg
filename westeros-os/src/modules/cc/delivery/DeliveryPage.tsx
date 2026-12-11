/** خدمة التوصيل: جوه اعدادات التشغيل > التوصيل من 2026-11-29 (Saqr). The old /delivery link opens that tab. */
import { Navigate } from "react-router-dom";
import { AreaGate, useArea } from "../useAccess";
import DeliveryList from "./DeliveryList";
import { DriversTable, ZonesTable } from "./DeliveryTables";

export default function DeliveryPage() {
  return <Navigate to="/ops-settings?part=delivery" replace />;
}

/** مقدم خدمة التوصيل والمندوبين، بصلاحية خدمة التوصيل */
export function DeliverySection({ part = "methods" }: { part?: "methods" | "zones" | "drivers" }) {
  return <AreaGate id="delivery"><Body part={part} /></AreaGate>;
}

function Body({ part }: { part: "methods" | "zones" | "drivers" }) {
  const readOnly = !useArea().edit;
  return (
    <div className="grid gap-5">
      {readOnly ? <p className="rounded-xl border border-line px-3 py-2 text-[13.5px] text-muted">للمشاهدة بس: الدور بتاعك مالوش صلاحية تعديل خدمة التوصيل.</p> : null}
      {part === "zones" ? <ZonesTable readOnly={readOnly} /> : part === "drivers" ? <DriversTable readOnly={readOnly} /> : <DeliveryList readOnly={readOnly} methodsOnly />}
    </div>
  );
}
