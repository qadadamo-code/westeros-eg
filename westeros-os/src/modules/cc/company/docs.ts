/** مستندات الشركة: private bucket "company-docs" (0130). Path <restaurant_id>/<uuid>.<ext>; opened with a short signed link. */
import { trimImage } from "@/lib/trimImage";
import type { Repo } from "@/data/repo";
import { uuid } from "@/lib/id";

export const DOC_MAX_MB = 20;
type Bucket = { upload(p: string, f: Blob, o: object): Promise<{ error: unknown }>; createSignedUrl(p: string, s: number): Promise<{ data: { signedUrl: string } | null; error: unknown }>; remove(p: string[]): Promise<unknown> };
type Client = { storage: { from(b: string): Bucket } };
const clientOf = (repo: Repo) => (repo.kind === "local" ? null : ((repo as unknown as { client?: Client }).client ?? null));
const OK = /^(image\/(jpeg|png|webp)|application\/pdf)$/;

export async function uploadCompanyDoc(repo: Repo, restaurantId: string, file: File): Promise<{ path: string } | { error: string }> {
  if (!OK.test(file.type)) return { error: "الملف لازم يكون PDF أو صورة" };
  if (file.size > DOC_MAX_MB * 1024 * 1024) return { error: `الملف أكبر من ${DOC_MAX_MB} ميجا` };
  const c = clientOf(repo);
  if (!c) {
    if (file.size > 2 * 1024 * 1024) return { error: "في نسخة التجربة الملف لازم يكون أقل من 2 ميجا" };
    return { path: await new Promise<string>((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result)); fr.readAsDataURL(file); }) };
  }
  const ext = file.type === "application/pdf" ? "pdf" : file.type.split("/")[1].replace("jpeg", "jpg");
  const path = `${restaurantId}/${uuid()}.${ext}`;
  const { error } = await c.storage.from("company-docs").upload(path, file, { contentType: file.type, upsert: false });
  if (error) return { error: "الرفع ما نجحش. لو أول مرة، مكان حفظ المستندات بيتجهز مع تحديث قاعدة البيانات" };
  return { path };
}

export async function openCompanyDoc(repo: Repo, path: string): Promise<string | null> {
  if (path.startsWith("data:")) return path;
  const c = clientOf(repo);
  if (!c) return null;
  const { data } = await c.storage.from("company-docs").createSignedUrl(path, 300);
  return data?.signedUrl ?? null;
}

export async function removeCompanyDoc(repo: Repo, path: string): Promise<void> {
  const c = clientOf(repo);
  if (c && !path.startsWith("data:")) await c.storage.from("company-docs").remove([path]).catch(() => undefined);
}

/** a small PNG (keeps transparency) for logos, signatures and the stamp */
export async function shrinkPng(file: File, max = 480): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    if (file.type === "image/svg+xml" && file.size < 200_000) return await new Promise<string>((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result)); fr.readAsDataURL(file); });
    // الهوامش الزيادة بتتقص (Saqr 2026-12-26) عشان اللوجو يملا خانته
    const k = Math.min(1, Math.max(max * 2, 960) / Math.max(img.width, img.height));
    const cv = document.createElement("canvas");
    cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext("2d")!.drawImage(img, 0, 0, cv.width, cv.height);
    return await trimImage(cv.toDataURL("image/png"), max);
  } finally { URL.revokeObjectURL(url); }
}
