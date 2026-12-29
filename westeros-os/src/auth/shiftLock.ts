/**
 * جهاز الكاشير لصاحب الوردية (Saqr 2026-12-18 «نفذ 1 و2 و3»):
 * 1- طول ما فيه وردية مفتوحة على الجهاز، الدخول لصاحبها بس، وأي حد تاني بيطلعله «الجهاز عليه وردية فلان مفتوحة».
 * 2- المدير (ومين فوقه) يدخل بالرقم السري تبعه للموافقات أو لقفل الوردية بس، وبعدها الجهاز يرجع لصاحب الوردية لوحده، وكله متسجل.
 * 3- التسليم لكاشير تاني: صاحب الوردية يقفلها الأول (عدّ الدرج)، والتاني يفتح وردية جديدة.
 */
import type { Repo } from "@/data/repo";
import type { Membership } from "@/data/types";
import { loadJSON, loadRaw, saveJSON } from "@/lib/storage";
import { ROLE_RANK } from "./roles";

const DEVICE_KEY = "sufra-os.pos.device";
const VISIT_KEY = "westeros.shiftVisit";

export type ShiftVisit = { managerId: string; ownerId: string; ownerName: string; shiftId: string; device: string; at: string };
export type ShiftGate = { block: string } | { visit: ShiftVisit } | null;

export const shiftVisit = (): ShiftVisit | null => loadJSON<ShiftVisit | null>(VISIT_KEY, null);
export const setShiftVisit = (v: ShiftVisit | null) => saveJSON(VISIT_KEY, v);

/** who may sign in on this device now; offline or unreadable = no lock (the cashier must not be stuck) */
export async function shiftGate(repo: Repo, restaurantId: string, m: Membership): Promise<ShiftGate> {
  // جهاز من غير كود كاشير محفوظ = مش جهاز كاشير (Saqr 2026-12-29: «اي جهاز كاشير ناقص اعداداته معتبر معطل»)،
  // فما بيتربطش بوردية الكاشير الرئيسي ولا بيدخل «زيارة مدير» عليها
  const device = loadRaw(DEVICE_KEY);
  if (!device) return null;
  let open: { id: string; openedBy: string | null }[] = [];
  try {
    open = await repo.list("shifts", { where: { restaurantId, device, status: "open" } });
  } catch {
    return null;
  }
  if (open.some((s) => s.openedBy === m.id)) return null;
  const other = open.find((s) => s.openedBy && s.openedBy !== m.id);
  if (!other) return null;
  let ownerName = "";
  try {
    ownerName = (await repo.list("memberships", { where: { id: other.openedBy! } }))[0]?.name ?? "";
  } catch { /* name only */ }
  if (ROLE_RANK[m.role] >= ROLE_RANK.manager) return { visit: { managerId: m.id, ownerId: other.openedBy!, ownerName, shiftId: other.id, device, at: new Date().toISOString() } };
  const who = ownerName || "كاشير تاني";
  return { block: `الجهاز عليه وردية ${who} مفتوحة. للتسليم: ${who} يقفل ورديته (يعدّ الدرج) وبعدين تفتح وردية جديدة.` };
}
