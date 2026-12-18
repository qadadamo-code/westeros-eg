/** 5- التصنيع: 5.1 طرق التصنيع (the four methods and their batch records), 5.2 الوصفات, the manufactured products and sale items, and the summary. */
import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { Factory, PlusCircle } from "lucide-react";
import { PageHeader } from "@/shell/PageHeader";
import { AreaGate } from "../useAccess";
import { useMfgTabs } from "./tabs";
import { RouteTabs } from "@/modules/marketing/ui";
import { Button, Skeleton } from "@/ui";
import Recipes from "./Recipes";
import Products from "../catalog/Products";
import SaleItems from "../catalog/SaleItems";
import MfgSummary from "./MfgSummary";
import Plan from "./Plan";
import Yield from "./Yield";
import ChefTablet from "./ChefTablet";

const BatchesPage = lazy(() => import("@/modules/production/BatchesPage"));

export default function MfgPage() {
  const { tabs, first } = useMfgTabs();
  const nav = useNavigate();
  const canMake = tabs.some((t) => t.to === "/manufacturing/make");
  return (
    <div className="grid gap-5">
      <PageHeader icon={<Factory />} title="التصنيع"
        actions={canMake ? <Button size="lg" icon={<PlusCircle className="size-5" />} onClick={() => nav("/manufacturing/make")}>تصنيع صنف</Button> : null} />
      <RouteTabs
        label="التصنيع"
        items={tabs}
      />
      <Suspense fallback={<Skeleton className="h-96" rounded="rounded-[20px]" />}>
        <Routes>
          {/* the menu opens as a normal page (Saqr 2026-12-18); «تصنيع صنف» is the full screen behind the button */}
          <Route index element={<AreaGate id="mfg.make" fallback={first}><Plan /></AreaGate>} />
          <Route path="make" element={<AreaGate id="mfg.make" fallback={first}><ChefTablet /></AreaGate>} />
          <Route path="plan" element={<Navigate to="/manufacturing" replace />} />
          <Route path="recipes" element={<AreaGate id="mfg.recipes" fallback={first}><Recipes /></AreaGate>} />
          <Route path="log" element={<AreaGate id="mfg.log" fallback={first}><BatchesPage /></AreaGate>} />
          <Route path="tablet" element={<Navigate to="/manufacturing" replace />} />
          <Route path="yield" element={<AreaGate id="mfg.log" fallback={first}><Yield /></AreaGate>} />
          <Route path="products" element={<AreaGate id="catalog.products" fallback={first}><Products /></AreaGate>} />
          <Route path="sale" element={<AreaGate id="catalog.sale" fallback={first}><SaleItems /></AreaGate>} />
          <Route path="summary" element={<AreaGate id="mfg.summary" fallback={first}><MfgSummary /></AreaGate>} />
          <Route path="*" element={<Navigate to="/manufacturing" replace />} />
        </Routes>
      </Suspense>
    </div>
  );
}
