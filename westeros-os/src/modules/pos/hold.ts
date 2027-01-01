/**
 * طلب مؤجل وملاحظة على الطلب (Saqr 2027-01-01): both live in the order's note, one segment each, so the kitchen
 * (screen + printer) reads them as they are and no column is needed.
 * - «📝 …» the cashier's note on the whole order
 * - «⏰ جاهز الساعة 18:30 (1/1)» the ready time (Saqr 17:12). The cashier or the entry device sends it whenever they
 *   like; automatic sends wait, and a cashier device sends it by itself HOLD_LEAD_MIN before (useHeldSender). Site «later» orders keep their own «⏰ مطلوب الساعة»
 *   note and go in at once.
 */
export const HOLD_MARK = "⏰ جاهز الساعة";
/** a held order nobody sent goes in by itself this long before its ready time */
export const HOLD_LEAD_MIN = 20;
const NOTE_MARK = "📝 ";
const HOLD_RE = /⏰ جاهز الساعة (\d{1,2}):(\d{2}) \((\d{1,2})\/(\d{1,2})\)/;

const segs = (note: string | null | undefined) => (note ?? "").split(" · ").map((s) => s.trim()).filter(Boolean);

/** the hold time in the note, or null */
export function holdOf(note: string | null | undefined, now = new Date()): Date | null {
  const m = HOLD_RE.exec(note ?? "");
  if (!m) return null;
  const [h, mi, d, mo] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  let y = now.getFullYear();
  // «1/1» written on 31/12 is next year; «31/12» read on 1/1 is last year
  if (mo === 1 && now.getMonth() === 11) y += 1;
  else if (mo === 12 && now.getMonth() === 0) y -= 1;
  return new Date(y, mo - 1, d, h, mi, 0, 0);
}

/** still waiting: its ready time is more than HOLD_LEAD_MIN away */
export const isHeld = (note: string | null | undefined, now = new Date()) => {
  const t = holdOf(note, now);
  return !!t && t.getTime() - HOLD_LEAD_MIN * 60_000 > now.getTime();
};

const pad = (n: number) => String(n).padStart(2, "0");
export const holdText = (at: Date) => `${HOLD_MARK} ${pad(at.getHours())}:${pad(at.getMinutes())} (${at.getDate()}/${at.getMonth() + 1})`;
export const holdClock = (at: Date) => `${pad(at.getHours())}:${pad(at.getMinutes())}`;

export function withHold(note: string | null | undefined, at: Date | null): string {
  const rest = segs(note).filter((s) => !s.startsWith(HOLD_MARK));
  return (at ? [holdText(at), ...rest] : rest).join(" · ");
}

export const userNoteOf = (note: string | null | undefined) => segs(note).find((s) => s.startsWith(NOTE_MARK))?.slice(NOTE_MARK.length) ?? "";

export function withUserNote(note: string | null | undefined, text: string): string {
  const clean = text.replace(/\s*·\s*/g, " - ").replace(/\s+/g, " ").trim();
  const rest = segs(note).filter((s) => !s.startsWith(NOTE_MARK));
  return (clean ? [...rest, NOTE_MARK + clean] : rest).join(" · ");
}
