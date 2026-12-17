/** صور الموظفين الشخصية اللي رفعوها من «صفحتي» ومستنية اعتماد الإدارة (Saqr 2026-12-17) */
import { Camera, Check, X } from "lucide-react";
import { useDb } from "@/data/hooks";
import type { HrDoc } from "@/data/hrDocTypes";
import { Button, useToast } from "@/ui";
import { K } from "./model";
import type { Hrx } from "./useHrx";
import { err } from "./ui";

export const pendingPhotos = (hrx: Hrx, memberId?: string): HrDoc[] =>
  hrx.by(K.ack).filter((d) => d.status === "pending" && (d.data as { selfPhoto?: string }).selfPhoto && (!memberId || d.memberId === memberId) && hrx.memberById.has(d.memberId ?? ""));

export function PhotoApprovals({ hrx, memberId }: { hrx: Hrx; memberId?: string }) {
  const db = useDb();
  const { toast } = useToast();
  const list = pendingPhotos(hrx, memberId);
  if (!list.length) return null;
  const decide = async (d: HrDoc, ok: boolean) => {
    try {
      const url = (d.data as { selfPhoto: string }).selfPhoto;
      const p = hrx.profileBy.get(d.memberId ?? "");
      if (ok) {
        if (p) await db.update("staffProfiles", p.id, { photoUrl: url });
        else await db.insert("staffProfiles", { membershipId: d.memberId, photoUrl: url, nationalId: null, birthDate: null, address: null, emergencyContact: null, deviceUserId: null, hireDate: hrx.today, contractType: "permanent", position: { ar: hrx.jobOf(d.memberId ?? "")?.name ?? "", en: "" }, nationality: "EG", contractEnd: null, station: null, foodHandler: true, documents: [], weeklyOff: [5], terminatedAt: null, terminationReason: null, notes: "" } as never);
      }
      await db.update("hrDocs", d.id, { status: ok ? "approved" : "rejected" });
      toast({ tone: "success", title: ok ? "اتعتمدت الصورة" : "اترفضت الصورة" });
    } catch (e) { toast({ tone: "error", title: "تعذر", description: err(e) }); }
  };
  return (
    <section className="grid gap-3 rounded-2xl border border-brass/40 bg-brass-soft/30 p-3 sm:p-4">
      <h3 className="flex items-center gap-2 text-[15px] font-bold"><Camera className="size-5 text-brass-text" />{memberId ? "صورة شخصية جديدة مستنية اعتمادك" : `${list.length} صورة شخصية جديدة مستنية اعتمادك`}</h3>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((d) => {
          const old = hrx.profileBy.get(d.memberId ?? "")?.photoUrl;
          return (
            <div key={d.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-2.5">
              <div className="flex shrink-0 items-center gap-1.5">
                {old ? <img src={old} alt="الصورة الحالية" className="size-11 rounded-full object-cover opacity-60" /> : null}
                <img src={(d.data as { selfPhoto: string }).selfPhoto} alt="الصورة الجديدة" className="size-14 rounded-full object-cover ring-2 ring-brass" />
              </div>
              <div className="grid min-w-0 flex-1 gap-1.5">
                <b className="truncate text-[14px]">{hrx.name(d.memberId)}</b>
                <div className="flex gap-1.5">
                  <Button size="sm" icon={<Check />} onClick={() => void decide(d, true)}>اعتمد</Button>
                  <Button size="sm" variant="ghost" icon={<X />} onClick={() => void decide(d, false)}>ارفض</Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
