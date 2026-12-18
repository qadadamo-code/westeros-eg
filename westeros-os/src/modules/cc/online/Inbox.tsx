/**
 * طلبات أونلاين عند الكاشير: زرار فوق بعدد الطلبات الجديدة لفرع الكاشير (بيرن لما طلب يوصل)، وشاشة فيها كل طلب
 * بأصنافه وبيانات الزبون؛ «اقبل» بيفتحه طلب عادي ويبعته للمطبخ، «ارفض» بسبب الزبون بيشوفه في صفحة المتابعة.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Bike, Check, Globe, Phone, Store, UtensilsCrossed, X } from "lucide-react";
import { useSession } from "@/auth/session";
import { useDb, useLive } from "@/data/hooks";
import { channelsOf, onInBranch, soldOn, priced, channelPrice } from "@/data/channels";
import type { Modifier, OnlineOrder } from "@/data/types";
import { formatMoney, type Units } from "@/lib/money";
import { cn } from "@/lib/cn";
import { Button, Dialog, EmptyState, Input, useToast } from "@/ui";
import { useMenu, useSettings } from "@/modules/pos/usePos";
import { listsOf } from "../lib";
import { modsAtLevel } from "../menu/sideOptions";
import { ring, unlockAudio } from "../hall/alert";
import { acceptOnline, rejectOnline, type AcceptMenu } from "./accept";
import { dineInfo, dineOf, onlineOf } from "./setup";

const money = (u: number) => formatMoney(u as Units, { lang: "ar" });
const REASONS = ["الصنف خلص", "المنطقة بعيدة", "زحمة جداً دلوقتي", "المطعم قافل"];
const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 1 ? "دلوقتي" : `من ${m} دقيقة`; };

/** kind "dine" = «المحلي»: orders from the table QR (Saqr 2026-12-18); "online" = delivery / pickup from the link */
export function OnlineInbox({ onOpen, kind = "online" }: { onOpen?: (checkId: string) => void; kind?: "online" | "dine" }) {
  const { branchId } = useSession();
  const { toast } = useToast();
  const mfg = useLive("mfgSettings").data[0];
  const setup = onlineOf(listsOf(mfg));
  const rows = useLive("onlineOrders", { where: { status: "new" }, orderBy: [{ field: "createdAt" }] }).data;
  const mine = useMemo(() => rows.filter((r) => (!branchId || !r.branchId || r.branchId === branchId) && !!dineInfo(r.note) === (kind === "dine")), [rows, branchId, kind]);
  const [open, setOpen] = useState(false);
  // a new order rings (and opens the list when nothing else is open)
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = new Set(mine.map((r) => r.id));
    if (seen.current) {
      const fresh = mine.filter((r) => !seen.current!.has(r.id));
      if (fresh.length) {
        ring("bell", 3);
        const d = dineInfo(fresh[0].note);
        toast({ tone: "success", title: d ? `طلب محلي جديد${d.table ? ` · ترابيزة ${d.table}` : ""}` : `طلب أونلاين جديد ${fresh[0].code}`, description: fresh[0].customer.name });
      }
    }
    seen.current = ids;
  }, [mine]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const u = () => unlockAudio(); window.addEventListener("pointerdown", u, { once: true }); return () => window.removeEventListener("pointerdown", u); }, []);

  const dineOn = setup.on && dineOf(setup).on && (!dineOf(setup).branchId || !branchId || dineOf(setup).branchId === branchId);
  if (kind === "dine" ? !dineOn && !mine.length : !setup.on && !mine.length) return null;
  return (
    <>
      <Button size="sm" variant={mine.length ? "brass" : "secondary"} icon={kind === "dine" ? <UtensilsCrossed className="size-4" /> : <Globe className="size-4" />} onClick={() => setOpen(true)} data-online-inbox={kind}>
        {kind === "dine" ? "المحلي" : "أونلاين"} {mine.length ? <span className="num rounded-full bg-black/20 px-1.5 text-[12px]">{mine.length}</span> : null}
      </Button>
      {open ? <InboxDialog mine={mine} kind={kind} setup={setup} onClose={() => setOpen(false)} onOpen={onOpen} /> : null}
    </>
  );
}

/** the list and accepting: the menu is read only while it is open (Saqr 2026-12-11: the till must stay light) */
function InboxDialog({ mine, kind, setup, onClose, onOpen }: { mine: OnlineOrder[]; kind: "online" | "dine"; setup: ReturnType<typeof onlineOf>; onClose: () => void; onOpen?: (checkId: string) => void }) {
  const { branchId, staff } = useSession();
  const db = useDb();
  const { toast } = useToast();
  const mfg = useLive("mfgSettings").data[0];
  const settings = useSettings();
  const menu = useMenu();
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<OnlineOrder | null>(null);
  const [reason, setReason] = useState("");

  const channelFor = (mode: OnlineOrder["mode"] | "dine_in") => {
    const list = channelsOf(settings).filter((c) => onInBranch(c, branchId));
    const id = mode === "dine_in" ? dineOf(setup).channelId : mode === "delivery" ? setup.deliveryChannelId : setup.takeawayChannelId;
    return list.find((c) => c.id === id) ?? list.find((c) => c.kind === mode && c.visible) ?? list.find((c) => c.kind === mode) ?? null;
  };
  const menuFor = (mode: OnlineOrder["mode"] | "dine_in"): AcceptMenu & { channel: ReturnType<typeof channelFor> } => {
    const channel = channelFor(mode);
    const lv = channel?.level ?? 1;
    const items = menu.items.filter((i) => soldOn(i, channel) && !(branchId && (i.offBranches ?? []).includes(branchId))).map((i) => (!priced(channel) ? i : { ...i, price: channelPrice(i, channel), discount: 0 as Units }));
    return { channel, cats: menu.cats, items, mods: modsAtLevel(listsOf(mfg), branchId, menu.mods, lv), all: menu.items };
  };
  const nameOf = (id: string) => menu.items.find((i) => i.id === id)?.name.ar ?? "صنف";
  const modName = (id: string) => menu.mods.find((m: Modifier) => m.id === id)?.name.ar ?? "";

  const accept = async (oo: OnlineOrder) => {
    setBusy(oo.id);
    try {
      const m = menuFor(dineInfo(oo.note) ? "dine_in" : oo.mode);
      const r = await acceptOnline(db, oo, { menu: m, channel: m.channel, setup, staffId: staff?.id ?? null });
      toast({ tone: r.missed ? "warn" : "success", title: `طلب ${r.number} اتقبل واتبعت للمطبخ`, description: [r.firstOrder ? "اتطبق خصم أول طلب" : "", r.missed ? `${r.missed} صنف/اختيار مش متاح اتشال` : ""].filter(Boolean).join(" · ") || undefined });
      if (mine.length <= 1) onClose();
      onOpen?.(r.checkId);
    } catch (e) {
      toast({ tone: "error", title: "تعذر قبول الطلب", description: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  };
  const reject = async () => {
    if (!rejecting || !reason.trim()) return;
    setBusy(rejecting.id);
    try {
      await rejectOnline(db, rejecting, reason, staff?.id ?? null);
      toast({ tone: "success", title: `طلب ${rejecting.code} اترفض` });
      setRejecting(null);
      setReason("");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Dialog open onClose={onClose} size="lg" title={kind === "dine" ? "طلبات محلي جديدة (من الترابيزة)" : "طلبات أونلاين جديدة"} description={kind === "dine" ? "اتأكد من الدفع لو تحويل، واقبل الطلب يتفتح صالة على الترابيزة ويتبعت للمطبخ" : "اقبل الطلب يتفتح ويتبعت للمطبخ على طول"}>
        {!mine.length ? <EmptyState icon={kind === "dine" ? <UtensilsCrossed /> : <Globe />} title="مفيش طلبات جديدة" body={kind === "dine" ? "أول ما زبون يطلب من QR الترابيزة هيظهر هنا ويرن" : "أول ما زبون يطلب من اللينك هيظهر هنا ويرن"} /> : (
          <ul className="grid gap-3">
            {mine.map((oo) => (
              <li key={oo.id} className="grid gap-2 rounded-2xl border border-line bg-surface p-3" data-online={oo.code}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="num rounded-lg bg-brass px-2 py-0.5 text-[14px] font-black text-black">{oo.code}</span>
                  <span className="flex items-center gap-1 text-[13.5px] font-bold">{dineInfo(oo.note) ? <><UtensilsCrossed className="size-4" />محلي{dineInfo(oo.note)!.table ? ` · ترابيزة ${dineInfo(oo.note)!.table}` : ""}</> : oo.mode === "delivery" ? <><Bike className="size-4" />توصيل</> : <><Store className="size-4" />استلام</>}</span>
                  <span className="text-[12.5px] text-muted">{ago(oo.createdAt)}</span>
                  <span className="flex-1" />
                  <span className="num font-black">{money(oo.totalEst)}</span>
                </div>
                <div className="text-[13.5px]">
                  <b>{oo.customer.name}</b> · <a href={`tel:${oo.customer.phone}`} className="num inline-flex items-center gap-1 underline" dir="ltr"><Phone className="size-3.5" />{oo.customer.phone}</a>
                  {oo.address ? <div className="text-muted">{oo.address.area} · {oo.address.address}{oo.address.notes ? ` · ${oo.address.notes}` : ""}</div> : null}
                </div>
                <ul className="grid gap-0.5 rounded-xl bg-surface-2 p-2 text-[13.5px]">
                  {oo.lines.map((l, i) => (
                    <li key={i}><span className="num font-bold">{l.qty}×</span> {nameOf(l.itemId)}{l.mods.length ? <span className="text-muted"> ({l.mods.map((x) => `${modName(x.id)}${x.qty > 1 ? ` ×${x.qty}` : ""}`).join("، ")})</span> : null}{l.notes ? <span className="text-muted"> · {l.notes}</span> : null}</li>
                  ))}
                </ul>
                {oo.note || oo.coupon || oo.payment === "card" ? (
                  <p className="text-[13px]">{[oo.payment === "card" && !dineInfo(oo.note) ? "💳 كارت عند الاستلام" : "", oo.coupon ? `🎟️ كوبون ${oo.coupon} (طبّقه من عرض/كوبون)` : "", (dineInfo(oo.note)?.rest ?? oo.note) ? `📝 ${dineInfo(oo.note)?.rest ?? oo.note}` : ""].filter(Boolean).join(" · ")}</p>
                ) : null}
                <div className="flex gap-2">
                  <Button className="flex-1" icon={<Check className="size-4" />} loading={busy === oo.id} onClick={() => accept(oo)} data-accept>اقبل وابعت للمطبخ</Button>
                  <Button variant="outline" icon={<X className="size-4" />} disabled={!!busy} onClick={() => (setRejecting(oo), setReason(""))}>ارفض</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
      <Dialog open={!!rejecting} onClose={() => setRejecting(null)} title={`رفض طلب ${rejecting?.code ?? ""}`} description="السبب بيظهر للزبون"
        footer={<Button variant="danger" onClick={reject} disabled={!reason.trim()} loading={!!busy}>ارفض الطلب</Button>}>
        <div className="grid gap-3">
          <div className="flex flex-wrap gap-2">{REASONS.map((r) => <button key={r} type="button" onClick={() => setReason(r)} className={cn("h-9 rounded-full border px-3 text-[13px]", reason === r ? "border-brass bg-brass/15 font-bold" : "border-line")}>{r}</button>)}</div>
          <Input label="السبب" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </Dialog>
    </>
  );
}
