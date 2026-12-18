/** الموارد البشرية: the sections (same as the drop-down in the main menu) and the pages of the open one. */
import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { IdCard } from "lucide-react";
import { PageHeader } from "@/shell/PageHeader";
import { Skeleton } from "@/ui";
import { ScrollTabs } from "./look";
import { AreaGate } from "../useAccess";
import { useHrSections, type HrPageDef, type HrSection } from "./sections";

const Dashboard = lazy(() => import("./Dashboard"));
const Reports = lazy(() => import("./Reports"));
const Employees = lazy(() => import("./Employees"));
const EmployeeFile = lazy(() => import("./EmployeeFile"));
const Contracts = lazy(() => import("./Contracts"));
const Payslips = lazy(() => import("./Payslips"));
const Org = lazy(() => import("./Org"));
const Jobs = lazy(() => import("./Jobs"));
const Recruit = lazy(() => import("./Recruit"));
const Onboarding = lazy(() => import("./Onboarding"));
const Requests = lazy(() => import("./Requests"));
const Evaluations = lazy(() => import("./Evaluations"));
const Training = lazy(() => import("./Training"));
const Discipline = lazy(() => import("./Discipline"));
const Exit = lazy(() => import("./Exit"));
const Settings = lazy(() => import("./Settings"));
const Fields = lazy(() => import("./Fields"));
const StaffDevices = lazy(() => import("./StaffDevices"));
const Shifts = lazy(() => import("./Shifts"));
const Custody = lazy(() => import("./Custody"));
const Archive = lazy(() => import("./Archive"));
const Schedule = lazy(() => import("@/modules/staff/SchedulePage"));
const Attendance = lazy(() => import("./AttendanceTab"));
const Lateness = lazy(() => import("./Lateness"));
const PolicyPage = lazy(() => import("./Policy"));
const Punch = lazy(() => import("./Punch"));
const FingerDevices = lazy(() => import("./FingerDevices"));
const Points = lazy(() => import("./Points"));
const Targets = lazy(() => import("./Targets"));

function HrNav({ groups, current, at }: { groups: HrSection[]; current: HrSection; at: (p: HrPageDef) => boolean }) {
  return (
    <div className="grid gap-2.5">
      <ScrollTabs label="أقسام الموارد البشرية" items={groups.map((g) => ({ to: g.pages[0].to, label: g.label, icon: <g.Icon />, active: g.id === current.id }))} />
      {current.pages.length > 1 ? <ScrollTabs size="sm" label={current.label} items={current.pages.map((p) => ({ to: p.to, end: p.end, label: p.label, icon: p.icon, active: at(p) }))} /> : null}
    </div>
  );
}

export default function HrPage() {
  const { pathname } = useLocation();
  const groups = useHrSections();
  const first = groups[0]?.pages[0]?.to ?? null;
  const gate = (area: string, el: JSX.Element) => <AreaGate id={area} fallback={first}>{el}</AreaGate>;
  const at = (p: HrPageDef) => (p.end ? pathname.replace(/\/$/, "") === p.to : pathname === p.to || pathname.startsWith(`${p.to}/`) || (p.to === "/hr/employees" && pathname.startsWith("/hr/e/")));
  if (!groups.length) return <AreaGate id="hr.summary">{null}</AreaGate>;
  const current = groups.find((g) => g.pages.some(at)) ?? groups[0];
  return (
    <div className="grid gap-4 sm:gap-5">
      <PageHeader icon={<IdCard />} title="الموارد البشرية" subtitle={current.label} />
      <HrNav groups={groups} current={current} at={at} />
      <Suspense fallback={<Skeleton className="h-96" rounded="rounded-[20px]" />}>
        <Routes>
          <Route index element={gate("hr.summary", <Dashboard />)} />
          <Route path="reports" element={gate("hr.summary", <Reports />)} />
          <Route path="employees" element={gate("hr.employees", <Employees />)} />
          <Route path="e/:memberId/*" element={gate("hr.employees", <EmployeeFile />)} />
          <Route path="contracts" element={gate("hr.contracts", <Contracts />)} />
          <Route path="payslips" element={gate("hr.payslips", <Payslips />)} />
          <Route path="org" element={gate("hr.org", <Org />)} />
          <Route path="jobs" element={gate("hr.org", <Jobs />)} />
          <Route path="recruit" element={gate("hr.recruit", <Recruit />)} />
          <Route path="onboarding" element={gate("hr.onboard", <Onboarding />)} />
          <Route path="devices" element={gate("hr.employees", <StaffDevices />)} />
          <Route path="shifts" element={gate("hr.schedule", <Shifts />)} />
          <Route path="custody" element={gate("hr.employees", <Custody />)} />
          <Route path="archive" element={gate("hr.employees", <Archive />)} />
          <Route path="schedule" element={gate("hr.schedule", <Schedule />)} />
          <Route path="attendance" element={gate("hr.attendance", <Attendance />)} />
          <Route path="lateness" element={gate("hr.attendance", <Lateness />)} />
          <Route path="points" element={gate("hr.evaluations", <Points />)} />
          <Route path="targets" element={gate("hr.evaluations", <Targets />)} />
          <Route path="punch" element={gate("hr.attendance", <Punch />)} />
          <Route path="fingerprint" element={gate("hr.attendance", <FingerDevices />)} />
          <Route path="policy" element={gate("hr.settings", <PolicyPage />)} />
          <Route path="requests" element={gate("hr.requests", <Requests />)} />
          <Route path="evaluations" element={gate("hr.evaluations", <Evaluations />)} />
          <Route path="training" element={gate("hr.training", <Training />)} />
          <Route path="discipline" element={gate("hr.discipline", <Discipline />)} />
          <Route path="exit" element={gate("hr.exit", <Exit />)} />
          <Route path="settings" element={gate("hr.settings", <Settings />)} />
          <Route path="fields" element={gate("hr.settings", <Fields />)} />
          <Route path="*" element={<Navigate to={first ?? "/hr"} replace />} />
        </Routes>
      </Suspense>
    </div>
  );
}
