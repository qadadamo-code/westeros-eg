/**
 * «ركّب صنفك بنفسك» (Saqr 2026-12-26، على فكرة فيديوهين بعتهم): الزبون بيبني البرجر طبقة طبقة،
 * وكل إضافة بتسقط على البرجر. الطبقات هي إضافات الصنف نفسها (مجموعات الإضافات بترتيبها)؛
 * شكل كل إضافة صورتها من الجنب لو اترفعت، وإلا رسمة جاهزة حسب نوعها (بيتخمّن من الاسم).
 */
import type { Modifier, ModifierGroup } from "@/data/types";
import type { ByoKind, OnlineByo } from "@/data/productionTypes";

const RULES: [ByoKind, RegExp][] = [
  ["none", /بطاطس|بطاطا|فرايز|fries|مشروب|بيبسي|كولا|pepsi|cola|drink|soda|مياه|water|عصير|juice|ودجز|wedges|كومبو|combo|وجبة/i],
  ["bun", /عيش|خبز|خبزة|بنز|bun|brioche|بريوش|ساوردو|توست|toast|لفّة خس|lettuce wrap/i],
  ["sauce", /صوص|صلصة|مايو|مايونيز|كاتشب|كاتشاب|مسطردة|مستردة|رانش|باربكيو|ثومية|طحينة|sauce|mayo|ketchup|mustard|ranch|bbq|aioli|dressing|دريسنج/i],
  ["cheese", /جبن|جبنة|شيدر|شيدّر|موتزاريلا|موزاريلا|سويس|حلوم|cheese|cheddar|mozz|swiss|american|halloumi|pepper jack/i],
  ["chicken", /فراخ|دجاج|جاج|تشيكن|كرسبي|كريسبي|زنجر|chicken|crispy|zinger|فيليه/i],
  ["bacon", /بيكون|بيف بيكون|تركي|مقدد|bacon|turkey|pastrami|بسطرمة|سلامي|salami/i],
  ["egg", /بيض|بيضة|egg/i],
  ["lettuce", /خس|جرجير|lettuce|rocket|arugula|سلطة|coleslaw|كول سلو/i],
  ["tomato", /طماطم|بندورة|tomato|شمندر|beet/i],
  ["onion", /بصل|onion/i],
  ["pickle", /مخلل|خيار|هالابينو|هالبينو|pickle|jalape|cucumber/i],
  ["mushroom", /مشروم|فطر|mushroom/i],
  ["avocado", /افوكادو|أفوكادو|avocado|guac/i],
  ["patty", /لحم|لحمة|بيف|بيفي|برجر|سماش|كفتة|beef|patty|smash|burger|wagyu|واجيو|veggie|نباتي/i],
];

const text = (n: unknown): string => (n && typeof n === "object" ? Object.values(n as Record<string, string>).join(" ") : String(n ?? ""));

/** يخمّن نوع الطبقة من اسم الإضافة، وإلا من اسم مجموعتها */
export function guessKind(mod: Pick<Modifier, "name">, group?: Pick<ModifierGroup, "name"> | null): ByoKind {
  const n = text(mod.name);
  for (const [k, re] of RULES) if (re.test(n)) return k;
  const g = text(group?.name);
  for (const [k, re] of RULES) if (re.test(g)) return k === "none" ? "none" : k;
  return "other";
}

/** سُمك كل نوع بالبكسل على شاشة البناء (لو الطبقة صورة، الصورة بتطلع فوق السُمك ده شوية) */
export const KIND_H: Record<ByoKind, number> = {
  bun: 30, patty: 30, chicken: 34, cheese: 10, lettuce: 14, tomato: 11, onion: 9, pickle: 9, bacon: 11, egg: 15, sauce: 7, mushroom: 12, avocado: 11, other: 12, none: 0,
};

export type ByoLook = { kind: ByoKind; img: string | null };
export const lookOf = (byo: OnlineByo | undefined, mod: Modifier, group?: ModifierGroup | null): ByoLook => {
  const set = byo?.layers?.[mod.id];
  return { kind: set?.kind ?? guessKind(mod, group), img: set?.img || null };
};

export type ByoLayer = ByoLook & { key: string; modId: string; h: number };
export type ByoPick = { m: Modifier; qty: number };

/**
 * ترتيب البرجر من تحت لفوق: الخبزة التحتانية، وبعدين كل مجموعة بترتيب الصنف وجوّاها بترتيب ما الزبون اختار،
 * والكمية بتكرر الطبقة (لحمتين = طبقتين). الخبزة العليا بتقفل البرجر في الآخر.
 */
export function stackOf(groups: ModifierGroup[], picked: Record<string, Record<string, number>>, mods: Modifier[], byo: OnlineByo | undefined) {
  let bun: ByoLayer | null = null;
  const layers: ByoLayer[] = [];
  for (const g of groups) {
    for (const [id, qty] of Object.entries(picked[g.id] ?? {})) {
      const m = mods.find((x) => x.id === id);
      if (!m) continue;
      const look = lookOf(byo, m, g);
      if (look.kind === "none") continue;
      if (look.kind === "bun") { if (!bun) bun = { ...look, key: `bun:${id}`, modId: id, h: KIND_H.bun }; continue; }
      for (let n = 0; n < qty; n++) layers.push({ ...look, key: `${id}#${n}`, modId: id, h: KIND_H[look.kind] });
    }
  }
  return { bun, layers };
}

/** هل المجموعة دي طبقات (بتبان على البرجر) ولا حاجة جنبه زي البطاطس والمشروب */
export const groupStacks = (g: ModifierGroup, mods: Modifier[], byo: OnlineByo | undefined) =>
  mods.some((m) => m.groupId === g.id && lookOf(byo, m, g).kind !== "none");

export const byoMax = (byo: OnlineByo | undefined) => Math.max(3, byo?.max ?? 12);
export const isByo = (byo: OnlineByo | undefined, itemId: string) => !!byo?.items?.includes(itemId);
