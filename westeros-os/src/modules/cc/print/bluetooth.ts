/**
 * طابعة ستيكرات بلوتوث (Saqr 2026-12-17): a label printer that only speaks Bluetooth, used straight from this device's
 * browser (Chrome on Android/Windows, or the free Bluefy browser on iPad / iPhone; Safari has no Bluetooth). The stickers
 * go to it as TSPL bytes, in small pieces. The choice is kept per device; the browser may ask to pick the printer again
 * after the page reloads (one tap on print).
 */
import { useSyncExternalStore } from "react";

/* the parts of Web Bluetooth used here (not in the TypeScript DOM types) */
interface Char { properties: { write: boolean; writeWithoutResponse: boolean }; writeValue(v: BufferSource): Promise<void>; writeValueWithoutResponse?(v: BufferSource): Promise<void> }
interface Service { getCharacteristics(): Promise<Char[]> }
interface Gatt { connected: boolean; connect(): Promise<Gatt>; disconnect(): void; getPrimaryServices(): Promise<Service[]> }
interface Device { id: string; name?: string; gatt?: Gatt; addEventListener(t: "gattserverdisconnected", f: () => void): void }
interface Bt { requestDevice(o: { acceptAllDevices: boolean; optionalServices: string[] }): Promise<Device>; getDevices?(): Promise<Device[]> }

const bt = (): Bt | null => (typeof navigator !== "undefined" && (navigator as Navigator & { bluetooth?: Bt }).bluetooth) || null;
/** the printers' usual Bluetooth services (Xprinter, generic ESC/POS and TSPL printers) */
const SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "0000ffe0-0000-1000-8000-00805f9b34fb",
  "0000fee7-0000-1000-8000-00805f9b34fb",
  "0000ae30-0000-1000-8000-00805f9b34fb",
  "0000ae00-0000-1000-8000-00805f9b34fb",
];
const KEY = "westeros.btSticker";

export const btSupported = () => !!bt();
export const isApple = () => typeof navigator !== "undefined" && /iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent) && "ontouchend" in document;

let dev: Device | null = null;
let ch: Char | null = null;
const subs = new Set<() => void>();
let snap = { name: read(), on: false };
function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
function emit() {
  snap = { name: read(), on: !!dev?.gatt?.connected && !!ch };
  subs.forEach((f) => f());
}
/** this device's Bluetooth sticker printer: its name (null = none) and whether it is connected now */
export function useBtPrinter() {
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => snap, () => snap);
}
/** does this device print its stickers over Bluetooth? */
export const btWanted = () => btSupported() && !!read();

async function open(d: Device): Promise<Char> {
  if (!d.gatt) throw new Error("الطابعة دي مش بتدعم الاتصال من المتصفح");
  const g = d.gatt.connected ? d.gatt : await d.gatt.connect();
  for (const s of await g.getPrimaryServices().catch(() => [] as Service[])) {
    for (const c of await s.getCharacteristics().catch(() => [] as Char[])) {
      if (c.properties.writeWithoutResponse || c.properties.write) {
        dev = d;
        ch = c;
        d.addEventListener("gattserverdisconnected", () => { ch = null; emit(); });
        emit();
        return c;
      }
    }
  }
  throw new Error("الطابعة اتوصلت بس مالقيناش فيها مكان نبعت عليه الطباعة. ممكن تكون بلوتوث كلاسيك مش BLE");
}

/** pick the printer (must start from a tap) */
export async function btPick(): Promise<string> {
  const b = bt();
  if (!b) throw new Error("المتصفح ده مافيهوش بلوتوث. على الآيباد افتح النظام من تطبيق Bluefy");
  const d = await b.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
  await open(d);
  try {
    localStorage.setItem(KEY, d.name || "طابعة بلوتوث");
  } catch {
    /* private mode */
  }
  emit();
  return d.name || "طابعة بلوتوث";
}

export function btForget() {
  try {
    dev?.gatt?.disconnect();
  } catch {
    /* already off */
  }
  dev = null;
  ch = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
  emit();
}

/**
 * ready to print: reconnects the printer picked before, or (after a reload) asks the browser for it again.
 * Call it FIRST in the tap handler, before any other await, so the browser still counts the tap.
 */
export function btReady(): Promise<Char> {
  if (ch && dev?.gatt?.connected) return Promise.resolve(ch);
  if (dev) return open(dev);
  const b = bt();
  if (!b) return Promise.reject(new Error("المتصفح ده مافيهوش بلوتوث"));
  const name = read();
  const ask = () => b.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES }).then(open);
  // a browser that remembers the allowed printers gives it back with no picker
  if (b.getDevices) return b.getDevices().then((all) => { const d = all.find((x) => x.name === name) ?? all[0]; return d ? open(d) : ask(); }, ask);
  return ask();
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** sends the stickers (one TSPL job each) to the printer */
export async function btSend(jobs: Uint8Array[], ready: Promise<Char> = btReady()) {
  const c = await ready;
  const piece = 180;
  for (const job of jobs) {
    for (let i = 0; i < job.length; i += piece) {
      const part = job.slice(i, i + piece);
      if (c.properties.writeWithoutResponse && c.writeValueWithoutResponse) {
        await c.writeValueWithoutResponse(part);
        await wait(8); // the printer's small buffer
      } else await c.writeValue(part);
    }
  }
}
