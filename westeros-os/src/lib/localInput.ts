/**
 * <input type="datetime-local"> works in the device's local time, but the system keeps instants as ISO (UTC).
 * Showing `iso.slice(0, 16)` showed UTC as if it were local, so every edit moved the time by the UTC offset
 * (Saqr 2026-12-20). These convert both ways in local time.
 */
const pad = (n: number) => String(n).padStart(2, "0");
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function localInputToIso(v: string): string | null {
  if (!v) return null;
  const d = new Date(v); // "YYYY-MM-DDTHH:MM" without a zone is local time
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
