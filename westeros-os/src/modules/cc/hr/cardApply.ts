/** قراءة البطاقة/الباسبور بتتحفظ في ملف الموظف: البيانات، الصورة في المستندات، وصورة الوش لو مطلوبة */
import type { StaffDocument } from "@/data/types";
import { decodeEgId } from "./egId";
import { cardDocKind, type CardApply } from "./IdCard";
import { newId } from "./model";
import { saveFile } from "./ops";
import type { Hrx } from "./useHrx";

export const CARD_NOTE = "من قراءة البطاقة";
type Db = Parameters<typeof saveFile>[0];

/** the card image as an employee document */
const cardDoc = (hrx: Hrx, r: CardApply): StaffDocument => ({ id: newId(), kind: cardDocKind(hrx.settings.docTypes, r.kind) as StaffDocument["kind"], number: r.number.trim(), issuedAt: null, expiresAt: null, fileUrl: r.front, note: CARD_NOTE });

export async function applyCardRead(db: Db, hrx: Hrx, memberId: string, r: CardApply): Promise<void> {
  const f = hrx.fileOfMember(memberId);
  const p = hrx.profileBy.get(memberId);
  const d = r.kind === "national" ? decodeEgId(r.number) : null;
  const doc = cardDoc(hrx, r);
  await saveFile(db, hrx, memberId, { idKind: r.kind, idFront: r.front, idBack: r.back, cardName: r.name || f.cardName, employee: true, ...(r.gender ? { gender: r.gender } : {}), ...(d ? { birthGov: d.governorate } : {}), ...(r.kind === "passport" && r.number ? { passportNo: r.number } : {}) });
  const c = { ...(d ? { nationalId: d.id, birthDate: d.birthDate } : r.birthDate ? { birthDate: r.birthDate } : {}), ...(r.address ? { address: r.address } : {}), ...(r.useFace && r.face ? { photoUrl: r.face } : {}) };
  const docs = [...(p?.documents ?? []).filter((x) => !(x.kind === doc.kind && (x.number === doc.number || x.note === CARD_NOTE))), doc];
  if (p) await db.update("staffProfiles", p.id, { ...c, documents: docs });
  else await db.insert("staffProfiles", { nationalId: null, birthDate: null, address: null, photoUrl: null, emergencyContact: null, deviceUserId: null, ...c, membershipId: memberId, hireDate: hrx.today, contractType: "permanent", position: { ar: hrx.jobOf(memberId)?.name ?? "", en: "" }, nationality: "EG", contractEnd: null, station: null, foodHandler: true, documents: docs, weeklyOff: [5], terminatedAt: null, terminationReason: null, notes: "" } as never);
  const mem = hrx.memberById.get(memberId);
  if (r.useName && r.name.trim() && mem && r.name.trim() !== (mem.fullName ?? mem.name)) await db.update("memberships", memberId, { name: r.name.trim() });
}
