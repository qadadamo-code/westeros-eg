/**
 * اسم مكان الوردية للعرض (Saqr 2026-12-19: جدول الورديات كان بيطلع كود داخلي «job:…:…» بدل الاسم): المحطات القديمة
 * بأسمائها الثابتة، والسطور اللي اتنشرت من «الشيفتات» بتتقري كـ «الوظيفة · الشيفت». الكود نفسه ما بيبانش أبدًا.
 */
import { useMemo } from "react";
import { useLive } from "@/data/hooks";
import { STATION } from "./labels";
import { parseStation } from "@/modules/cc/hr/rota";

type Shift = { id: string; name: string };
export function useStationLabel(): (station: string | null | undefined, lang: "ar" | "en") => string {
  const jobs = useLive("hrDocs", { where: { kind: "job" } }).data;
  return useMemo(() => {
    const byId = new Map(jobs.map((j) => [j.id, j]));
    return (station, lang) => {
      if (!station) return "";
      const fixed = STATION[station];
      if (fixed) return fixed[lang] ?? fixed.ar;
      const p = parseStation(station);
      if (!p) return "";
      const j = byId.get(p.jobId);
      const sh = ((j?.data as { shifts?: Shift[] } | undefined)?.shifts ?? []).find((x) => x.id === p.shiftId);
      return [j?.name, sh?.name].filter(Boolean).join(" · ");
    };
  }, [jobs]);
}
