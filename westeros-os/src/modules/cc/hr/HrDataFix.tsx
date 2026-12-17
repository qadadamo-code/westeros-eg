/**
 * تصحيح مرة واحدة (Saqr 2026-12-17): رقم البصمة رقم صحيح من غير فواصل، والجنسية من شيت الموظفين (السجل القديم).
 * بيشتغل لوحده أول مرة حد معاه صلاحية تعديل الموظفين يفتح الصفحة، وبيتعلّم في إعدادات الموارد البشرية.
 */
import { useEffect, useRef } from "react";
import { useDb, useLive } from "@/data/hooks";
import { useToast } from "@/ui";
import { K } from "./model";
import { fingerNo, nationCode } from "./nations";
import { saveSettings } from "./ops";
import type { Hrx } from "./useHrx";

export function HrDataFix({ hrx }: { hrx: Hrx }) {
  const db = useDb();
  const { toast } = useToast();
  const archive = useLive("hrDocs", { where: { kind: K.archive } });
  const ran = useRef(false);
  const done = (hrx.settingsRow?.data as { dataFix1217?: string } | undefined)?.dataFix1217;
  useEffect(() => {
    if (done || ran.current || hrx.loading || archive.loading || !hrx.profileBy.size) return;
    ran.current = true;
    void (async () => {
      try {
        await saveSettings(db, hrx, { dataFix1217: new Date().toISOString() } as never);
        // the newest sheet row of each person that has a nationality
        const nat = new Map<string, { at: string; code: string }>();
        for (const d of archive.data) {
          const code = nationCode((d.data as { nationality?: string }).nationality);
          if (!d.memberId || !code) continue;
          const at = d.date ?? "";
          if (!nat.has(d.memberId) || nat.get(d.memberId)!.at < at) nat.set(d.memberId, { at, code });
        }
        let fp = 0, nn = 0;
        for (const p of hrx.profileBy.values()) {
          const patch: Record<string, unknown> = {};
          const f = p.deviceUserId ? fingerNo(p.deviceUserId) : "";
          if (p.deviceUserId && f !== p.deviceUserId) { patch.deviceUserId = f || null; fp++; }
          const n = nat.get(p.membershipId)?.code;
          if (n && n !== p.nationality) { patch.nationality = n; nn++; }
          if (Object.keys(patch).length) await db.update("staffProfiles", p.id, patch);
        }
        if (fp || nn) toast({ tone: "success", title: "اتظبطت بيانات الموظفين", description: [nn ? `الجنسية من الشيت لـ ${nn}` : "", fp ? `رقم البصمة لـ ${fp}` : ""].filter(Boolean).join(" · ") });
      } catch { ran.current = false; }
    })();
  }, [done, hrx.loading, archive.loading, hrx.profileBy.size]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
