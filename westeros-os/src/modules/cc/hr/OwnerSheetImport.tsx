/**
 * استيراد شيت «الموظفين 2026» لوحده (Mohammed 2026-12-12 «انت استورده تلقائي»): الشيت متشفّر في hr-import.bin
 * (المستودع عام، فمفيش بيانات موظفين مقروءة فيه). المفتاح الخاص في قاعدة البيانات (owner_keys، المالك بس يقراه).
 * أول ما المالك يفتح البرنامج: يفك التشفير على جهازه، يستورد بنفس خطوات «سجل الشيت القديم»، ويمسح المفتاح.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "@/auth/session";
import { useDb, useRepo } from "@/data/hooks";
import { useToast } from "@/ui";
import { readWorkbook } from "../xlsx";
import { userTypesOf } from "../lib";
import { useCc } from "../useCc";
import { applyPeople, groupPeople, guessRole, matchPeople } from "./sheetApply";
import { parseWorkbook } from "./sheetImport";
import { useHrx } from "./useHrx";

type Sb = { from(t: string): { select(c: string): { like(k: string, v: string): Promise<{ data: { id: string; value: string }[] | null }> }; delete(): { eq(k: string, v: string): PromiseLike<{ error: unknown }> } } };
/** the import ran on this device: never again, even if deleting the key failed */
const DONE = "westeros.hrImportDone";
const doneHere = (id: string) => { try { return (localStorage.getItem(DONE) ?? "").split(",").includes(id); } catch { return false; } };
const markDone = (id: string) => { try { localStorage.setItem(DONE, [localStorage.getItem(DONE) ?? "", id].filter(Boolean).join(",")); } catch { /* private mode */ } };
let started = false;

const b64 = (pem: string) => Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
/** [2 bytes key length][RSA-OAEP(SHA-256) AES key][12 bytes iv][AES-256-GCM ciphertext+tag] */
async function decrypt(pem: string, buf: ArrayBuffer): Promise<ArrayBuffer> {
  const all = new Uint8Array(buf);
  const n = (all[0] << 8) | all[1];
  const priv = await crypto.subtle.importKey("pkcs8", b64(pem), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["decrypt"]);
  const raw = await crypto.subtle.decrypt({ name: "RSA-OAEP" }, priv, all.slice(2, 2 + n));
  const aes = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(2 + n, 14 + n) }, aes, all.slice(14 + n));
}

export function OwnerSheetImport() {
  const { staff } = useSession();
  const repo = useRepo();
  const [job, setJob] = useState<{ id: string; data: ArrayBuffer } | null>(null);
  useEffect(() => {
    const client = (repo as unknown as { client?: Sb }).client;
    if (started || staff?.role !== "owner" || !client) return;
    started = true;
    void (async () => {
      const { data } = await client.from("owner_keys").select("id,value").like("id", "hr-import:%");
      const key = data?.[0];
      if (!key) return;
      // already imported (Saqr 2026-12-12: «تم استيراد 0» kept showing): the key delete never ran, so finish it quietly
      if (doneHere(key.id)) return void client.from("owner_keys").delete().eq("id", key.id).then(() => undefined, () => undefined);
      const res = await fetch(`${import.meta.env.BASE_URL}hr-import.bin`, { cache: "no-store" });
      if (!res.ok) return;
      setJob({ id: key.id, data: await decrypt(key.value, await res.arrayBuffer()) });
    })().catch((e) => console.warn("sheet import", e));
  }, [staff?.role, repo]);
  // a Supabase query runs only when awaited/then-ed: `void builder` never sent the delete, so the import re-ran on every open
  return job ? <Run job={job} onDone={() => { markDone(job.id); (repo as unknown as { client: Sb }).client.from("owner_keys").delete().eq("id", job.id).then(() => undefined, () => undefined); }} /> : null;
}

function Run({ job, onDone }: { job: { id: string; data: ArrayBuffer }; onDone: () => void }) {
  const hrx = useHrx();
  const db = useDb();
  const cc = useCc();
  const { toast } = useToast();
  const types = useMemo(() => userTypesOf(cc.lists), [cc.lists]);
  const [step, setStep] = useState("بيبدأ…");
  const ran = useRef(false);
  const ready = !hrx.loading && hrx.members.length > 0 && !!cc.prod.settings;
  useEffect(() => {
    if (!ready || ran.current) return;
    ran.current = true;
    void (async () => {
      try {
        const r = parseWorkbook(await readWorkbook({ arrayBuffer: async () => job.data } as unknown as File));
        const people = matchPeople(groupPeople(r.periods), hrx.members, hrx.profileBy);
        const roles = Object.fromEntries([...new Set(r.periods.map((p) => p.job))].map((j) => [j, guessRole(j, types)]));
        const count = new Map<string, number>();
        for (const m of hrx.members) for (const b of m.branchIds) count.set(b, (count.get(b) ?? 0) + 1);
        const main = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? cc.branches[0]?.id;
        const out = await applyPeople(db, people, {
          hrx, types, roleOfJob: roles, branchIds: main ? [main] : [], settings: cc.prod.settings ? { id: cc.prod.settings.id, chefCodes: cc.prod.settings.chefCodes } : null,
          lists: cc.lists as never, by: "استيراد الشيت", onStep: (d, t) => setStep(`${d} من ${t}`),
        });
        onDone();
        if (!out.added && !out.linked && !out.problems.length) return;
        toast({ tone: out.problems.length ? "warn" : "success", title: `اتسورد شيت الموظفين: ${out.added} موظف جديد، و${out.linked} اتربطوا بمستخدمين موجودين`, description: out.problems.slice(0, 6).join(" · ") || "تقدر تشوفهم في الموارد البشرية ← الموظفين، وسجلهم القديم في «الموظفين من الشيت»." });
      } catch (e) {
        toast({ tone: "error", title: "استيراد الشيت ما كملش", description: String((e as Error).message ?? e) });
      } finally {
        setStep("");
      }
    })();
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return step ? <div className="fixed bottom-4 start-4 z-[70] rounded-2xl border border-line bg-surface px-4 py-3 text-[13.5px] font-semibold shadow-lg" dir="rtl">بستورد شيت الموظفين… {step}</div> : null;
}
