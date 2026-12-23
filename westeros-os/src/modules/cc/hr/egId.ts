/**
 * الرقم القومي المصري (14 رقم): C YYMMDD GG SSSS K
 *  C    القرن: 2 = 1900-1999، 3 = 2000-2099
 *  YYMMDD تاريخ الميلاد
 *  GG   كود محافظة الميلاد (88 = مولود برة مصر)
 *  SSSS مسلسل؛ آخر رقم فيه (الرقم الـ 13) فردي = ذكر، زوجي = أنثى
 *  K    رقم تحقق
 */
export const EG_GOVS: Record<string, string> = {
  "01": "القاهرة", "02": "الإسكندرية", "03": "بورسعيد", "04": "السويس",
  "11": "دمياط", "12": "الدقهلية", "13": "الشرقية", "14": "القليوبية", "15": "كفر الشيخ", "16": "الغربية", "17": "المنوفية", "18": "البحيرة", "19": "الإسماعيلية",
  "21": "الجيزة", "22": "بني سويف", "23": "الفيوم", "24": "المنيا", "25": "أسيوط", "26": "سوهاج", "27": "قنا", "28": "أسوان", "29": "الأقصر",
  "31": "البحر الأحمر", "32": "الوادي الجديد", "33": "مطروح", "34": "شمال سيناء", "35": "جنوب سيناء",
  "88": "خارج الجمهورية",
};

export type Gender = "male" | "female";
export const GENDER_LABEL: Record<Gender, string> = { male: "ذكر", female: "أنثى" };

/** Arabic-Indic (٠-٩) and Persian (۰-۹) digits to 0-9, everything else that is not a digit dropped */
export const asciiDigits = (s: string): string =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

export interface EgIdInfo { id: string; birthDate: string; governorate: string; govCode: string; gender: Gender; age: number }

/** null when the number is not a valid Egyptian national id (length, century, real date, known governorate) */
export function decodeEgId(raw: string, today = new Date().toISOString().slice(0, 10)): EgIdInfo | null {
  const id = asciiDigits(raw).replace(/\D/g, "");
  if (id.length !== 14) return null;
  const century = id[0] === "2" ? 1900 : id[0] === "3" ? 2000 : 0;
  if (!century) return null;
  const y = century + Number(id.slice(1, 3)), m = Number(id.slice(3, 5)), d = Number(id.slice(5, 7));
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  const birthDate = dt.toISOString().slice(0, 10);
  if (birthDate > today) return null;
  const govCode = id.slice(7, 9);
  const governorate = EG_GOVS[govCode];
  if (!governorate) return null;
  const gender: Gender = Number(id[12]) % 2 ? "male" : "female";
  const [ty, tm, td] = today.split("-").map(Number);
  const age = ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
  return { id, birthDate, governorate, govCode, gender, age };
}

/** the first run of 14 digits in OCR text that decodes to a valid id (OCR often splits or pads the number) */
export function findEgId(text: string, today?: string): EgIdInfo | null {
  const t = asciiDigits(text);
  for (const line of t.split(/\n/)) {
    const digits = line.replace(/\D/g, "");
    for (let i = 0; i + 14 <= digits.length; i++) {
      const hit = decodeEgId(digits.slice(i, i + 14), today);
      if (hit) return hit;
    }
  }
  const all = t.replace(/\D/g, "");
  for (let i = 0; i + 14 <= all.length; i++) {
    const hit = decodeEgId(all.slice(i, i + 14), today);
    if (hit) return hit;
  }
  return null;
}

/** digits the card font makes OCR confuse (the Arabic zero is a small dot) */
const LOOKALIKE: Record<string, string[]> = { "5": ["0"], "0": ["5"], "4": ["0"], "6": ["0"], "9": ["0"], "1": ["0"] };

/**
 * a 14-digit OCR read that does not decode: try changing up to 3 look-alike digits, fewest changes first.
 * Several reads of the same number (different sizes) vote: the most common valid result wins.
 */
export function repairEgId(reads: string[], today?: string): EgIdInfo | null {
  const votes = new Map<string, { n: number; cost: number; info: EgIdInfo }>();
  for (const r of reads) {
    const d = asciiDigits(r).replace(/\D/g, "");
    const tries = d.length === 14 ? [d] : d.length === 15 ? [d.slice(1), d.slice(0, 14)] : [];
    for (const s of tries) {
      const hit = bestFix(s, today);
      if (!hit) continue;
      const v = votes.get(hit.info.id);
      votes.set(hit.info.id, { n: (v?.n ?? 0) + 1, cost: Math.min(v?.cost ?? 99, hit.cost), info: hit.info });
    }
  }
  return [...votes.values()].sort((a, b) => b.n - a.n || a.cost - b.cost)[0]?.info ?? null;
}

function bestFix(s: string, today?: string): { info: EgIdInfo; cost: number } | null {
  const ok = decodeEgId(s, today);
  if (ok) return { info: ok, cost: 0 };
  const spots = [...s].map((c, i) => (LOOKALIKE[c] ? i : -1)).filter((i) => i >= 0);
  for (let k = 1; k <= 3; k++) {
    let found: EgIdInfo | null = null;
    const walk = (from: number, left: number, cur: string[]): boolean => {
      if (!left) { const r = decodeEgId(cur.join(""), today); if (r) { found = r; return true; } return false; }
      for (let j = from; j < spots.length; j++) {
        const i = spots[j], was = cur[i];
        for (const alt of LOOKALIKE[was]) { cur[i] = alt; if (walk(j + 1, left - 1, cur)) return true; }
        cur[i] = was;
      }
      return false;
    };
    if (walk(0, k, [...s]) && found) return { info: found, cost: k };
  }
  return null;
}

/**
 * أرقام البطاقة المصرية مكتوبة بالهندي (Saqr 2026-12-23): «٥» شكلها دايرة فالقارئ بيطلعها صفر إنجليزي (0 / O)،
 * و«٠» نقطة صغيرة. In a read that is mostly Arabic-Indic digits, a Latin 0/O is the ٥ and a dot between digits is the ٠.
 */
export function cardDigits(s: string): string {
  return s.split("\n").map((line) => {
    const indic = (line.match(/[٠-٩]/g) ?? []).length;
    const latin = (line.match(/[1-9]/g) ?? []).length;
    if (!indic || indic < latin) return line;
    return line.replace(/[0OoΟо]/g, "٥").replace(/(?<=[٠-٩])\s*[.·•]\s*(?=[٠-٩])/g, "٠");
  }).join("\n");
}
