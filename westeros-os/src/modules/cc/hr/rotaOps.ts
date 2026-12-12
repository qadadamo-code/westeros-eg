/** تنفيذ الراحة والتبديل: على السيرفر بالدوال rota_day_off و rota_swap_answer (0125)، وفي النسخة التجريبية المحلية بنفس المنطق. */
import type { Db } from "@/data/hooks";
import type { Repo } from "@/data/repo";
import type { RotaShift, ShiftSwap } from "@/data/types";
import { offTag, type SwapKind } from "./rota";

type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };
export type SwapAnswer = "approved" | "accepted" | "rejected" | "cancelled";

const MSG: Record<string, string> = {
  shift_changed: "الشيفت اتغير من وقت الطلب، حدّث الصفحة",
  swap_state: "الطلب ده اترد عليه خلاص",
  "not allowed": "مش مسموح لك",
};
export const rotaErr = (e: unknown) => { const m = e instanceof Error ? e.message : String(e); return Object.entries(MSG).find(([k]) => m.includes(k))?.[1] ?? m; };

export function rotaApi(repo: Repo, db: Db) {
  const client = repo.kind === "supabase" ? (repo as unknown as { client: RpcClient }).client : null;
  const call = async <T,>(fn: string, args: Record<string, unknown>) => {
    const { data, error } = await client!.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data as T;
  };
  return {
    /** ياخد اليوم راحة (on) أو يرجع فيها */
    async dayOff(shift: RotaShift, memberId: string, on: boolean) {
      if (client) return void (await call("rota_day_off", { p_shift: shift.id, p_member: memberId, p_on: on }));
      const r = await db.get("rotaShifts", shift.id);
      if (!r || (on ? r.membershipId !== memberId : r.membershipId || r.note !== offTag(memberId))) throw new Error("shift_changed");
      await db.update("rotaShifts", r.id, on ? { membershipId: null, note: offTag(memberId) } : { membershipId: memberId, note: "" });
    },
    async ask(x: { shift: RotaShift; fromId: string; toId: string; kind: SwapKind; backShiftId: string | null; needsManager: boolean; reason: string }) {
      return db.insert("shiftSwaps", { shiftId: x.shift.id, fromId: x.fromId, toId: x.toId, reason: x.reason.trim(), status: "pending", decidedBy: null, decidedAt: null, kind: x.kind, backShiftId: x.backShiftId, needsManager: x.needsManager });
    },
    /** رد الزميل (أو الإدارة)، أو إلغاء صاحب الطلب */
    async answer(sw: ShiftSwap, accept: boolean, by: string | null, manager = false): Promise<SwapAnswer> {
      if (client) return call<SwapAnswer>("rota_swap_answer", { p_swap: sw.id, p_accept: accept, p_by: by });
      const s = await db.get("shiftSwaps", sw.id);
      if (!s || (s.status !== "pending" && s.status !== "accepted")) throw new Error("swap_state");
      const stamp = { decidedBy: by, decidedAt: new Date().toISOString() };
      if (!accept) { const status = by === s.fromId ? "cancelled" : "rejected"; await db.update("shiftSwaps", s.id, { status, ...stamp }); return status; }
      if (s.status === "pending" && s.needsManager && !(manager && by !== s.toId)) { await db.update("shiftSwaps", s.id, { status: "accepted" }); return "accepted"; }
      const mine = await db.get("rotaShifts", s.shiftId);
      if (!mine || mine.membershipId !== s.fromId) throw new Error("shift_changed");
      await db.update("rotaShifts", mine.id, { membershipId: s.toId, ...(s.kind === "off" ? { note: offTag(s.fromId) } : {}) });
      if (s.kind === "swap" && s.backShiftId) {
        const back = await db.get("rotaShifts", s.backShiftId);
        if (!back || back.membershipId !== s.toId) throw new Error("shift_changed");
        await db.update("rotaShifts", back.id, { membershipId: s.fromId });
      }
      await db.update("shiftSwaps", s.id, { status: "approved", ...stamp });
      return "approved";
    },
  };
}
