/** النقاط: بيانات الشهر لكل موظف (الحضور من useLateness، المهام، تغطية الشيفتات، الجزاءات، التقييم، العهدة، الحركات اليدوية) → points.ts */
import { isTempLog } from "@/modules/cc/stores/temps";
import { useMemo } from "react";
import { useLive } from "@/data/hooks";
import { periodBounds } from "@/modules/hr/lib/tz";
import { K, dataOf, type EvaluationData, type WarningData } from "./model";
import { employeeOfMonth, monthPoints, pointsRulesOf, type PointsMonth, type PointsRules } from "./points";
import { useLateness } from "./useLateness";
import type { Hrx } from "./useHrx";

export interface PersonPoints { memberId: string; m: PointsMonth; eligible: boolean; evalAvg: number }

const inMonth = (d: string | null | undefined, month: string) => (d ?? "").slice(0, 7) === month;

export function usePoints(hrx: Hrx, month: string, only?: string): { rows: PersonPoints[]; eotm: string | null; rules: PointsRules } {
  const rules = useMemo(() => pointsRulesOf(hrx.settings.points), [hrx.settings.points]);
  const { rows: late } = useLateness(hrx, month, only);
  const { from, to } = periodBounds(month);
  const tasks = useLive("staffTaskLog", { ...(only ? { where: { doneBy: only } } : {}), gte: { doneAt: `${from}T00:00:00Z` }, lte: { doneAt: `${to}T23:59:59Z` } }).data;
  const swaps = useLive("shiftSwaps", { where: { status: "approved", ...(only ? { toId: only } : {}) } }).data;
  return useMemo(() => {
    const people = only ? [only] : hrx.visible.filter((m) => m.active && hrx.isEmployee(m.id) && hrx.fileOfMember(m.id).empStatus !== "ended").map((m) => m.id);
    const lateBy = new Map(late.map((r) => [r.memberId, r.sum]));
    const taskN = new Map<string, number>();
    for (const t of tasks) if (t.doneBy && !isTempLog(t.taskId)) taskN.set(t.doneBy, (taskN.get(t.doneBy) ?? 0) + 1);
    const coverN = new Map<string, number>();
    for (const s of swaps) if (s.toId && s.kind !== "swap" && inMonth(s.decidedAt ?? s.updatedAt, month)) coverN.set(s.toId, (coverN.get(s.toId) ?? 0) + 1);
    const mine = (kind: string, id: string) => hrx.by(kind).filter((d) => d.memberId === id && d.status !== "cancelled");
    const rows = people.map((id) => {
      const sum = lateBy.get(id);
      const evals = mine(K.evaluation, id).filter((e) => inMonth(e.date, month)).map((e) => ({ id: e.id, date: e.date ?? `${month}-28`, total: dataOf<EvaluationData>(e).total || 0 }));
      const m = monthPoints({
        month, lateCount: sum?.lateCount ?? 0, absent: sum?.absent ?? 0, scheduled: sum?.scheduled ?? 0,
        tasksDone: taskN.get(id) ?? 0, covers: coverN.get(id) ?? 0,
        warnings: mine(K.warning, id).filter((w) => inMonth(w.date, month)).map((w) => ({ id: w.id, date: w.date ?? "", action: dataOf<WarningData>(w).action, name: hrx.settings.violations.find((v) => v.id === dataOf<WarningData>(w).violationId)?.name ?? "مخالفة" })),
        evals,
        custody: mine(K.custody, id).filter((c) => c.status === "charged" && inMonth(c.updatedAt, month)).map((c) => ({ id: c.id, date: c.updatedAt.slice(0, 10), item: String((c.data as { item?: string }).item ?? "") })),
        manual: mine(K.points, id).filter((p) => inMonth(p.date, month)).map((p) => ({ id: p.id, date: p.date ?? "", pts: Number((p.data as { pts?: number }).pts) || 0, reason: p.name })),
      }, rules, rules.probationCash || hrx.fileOfMember(id).empStatus !== "probation");
      const eligible = rules.probationCash || hrx.fileOfMember(id).empStatus !== "probation";
      return { memberId: id, m, eligible, evalAvg: evals.length ? evals.reduce((a, e) => a + e.total, 0) / evals.length : 0 };
    }).sort((a, b) => b.m.total - a.m.total);
    return { rows, eotm: only ? null : employeeOfMonth(rows.map((r) => ({ id: r.memberId, m: r.m, evalAvg: r.evalAvg, eligible: r.eligible }))), rules };
  }, [hrx, late, tasks, swaps, month, only, rules]);
}
