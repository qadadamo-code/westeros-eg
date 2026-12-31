/**
 * طلب جماعي (Saqr 2026-12-26 22:06، اتعدّل 2026-12-30): صاحب الطلب بيفتح سلة مشتركة ويبعت لينك للشلة.
 * - اللي بيفتح اللينك سلته القديمة بتتمسح، وبيظهرله شريط ملوّن ثابت فوق «طلب جماعي مع فلان» + السلة الكاملة + خروج.
 * - أصناف كل واحد بتنزل في السلة المشتركة على طول باسمه ومجموعه؛ المشارك ما بيقدرش يأكد طلب.
 * - صاحب الطلب لما يضغط «متابعة» الإضافة والتعديل بيتقفلوا، وطلباتهم بتنضاف لسلته من غير أسماء
 *   (الكاشير والمطبخ والفاتورة بيشوفوه طلب عادي باسم صاحب الطلب، والنقاط له بس).
 * - بعد التأكيد الشريط بيوري حالة الطلب ووقته، والطلب الجماعي بينتهي لما الطلب يخلص.
 * السيرفر: 0151 (guest_group_*) من غير تعديل: القفل ورقم الطلب أعضاء خاصة «__lock» و«__order».
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Lock, LogOut, Share2, ShoppingBag, Users, X } from "lucide-react";
import type { Repo } from "@/data/repo";
import type { MenuItem, Modifier } from "@/data/types";
import { loadJSON, saveJSON } from "@/lib/storage";
import { Button, Dialog } from "@/ui";
import { groupClose, groupGet, groupOpen, groupPut, onlineStatus, unitPrice, type GroupCart, type GroupLine, type OnlineStage } from "./setup";
import { nmL, openWhatsApp, type Lang } from "./shopKit";

type T = (ar: string, en: string) => string;
type Line = { item: MenuItem; mods: { m: Modifier; qty: number }[]; qty: number; notes: string; gone?: boolean; who?: string };
type State = { id: string; host: boolean; merged?: boolean } | null;

const LOCK = "__lock";
const ORDER = "__order";
const isSys = (k: string) => k === LOCK || k === ORDER;
const ENDED: OnlineStage[] = ["done", "rejected", "cancelled", "void"];

/** تقسيمة الطلب الجماعي (Saqr 2026-12-30 10:49): صاحب الطلب بيرجعلها من «طلباتي» */
export type GroupSplit = { host: string; at: string; total: number; people: { name: string; items: string[]; sum: number; host?: boolean }[] };
export const splitKey = (id: string) => `westeros.online.gsplit.${id}`;

const memberKey = () => {
  let k = loadJSON<string>("westeros.online.gm", "");
  if (!k) { k = crypto.randomUUID().replace(/-/g, "").slice(0, 12); saveJSON("westeros.online.gm", k); }
  return k;
};

export function useGroupCart(p: {
  repo: Repo; slug: string; t: T; lang: Lang; money: (u: number) => string; myName: string; lines: Line[]; dine: boolean;
  menu: { items: MenuItem[]; mods: Modifier[] };
  add: (item: MenuItem, mods: { m: Modifier; qty: number }[], qty: number, notes: string, who?: string) => void;
  /** إلغاء الطلب الجماعي بعد القفل: طلبات الشلة بتتشال من سلة صاحب الطلب */
  dropGroup: () => void;
  /** يمسح سلة المشارك (لما يفتح اللينك، وبعد ما الطلب يتأكد) */
  clear: () => void;
  onTrack: (orderId: string) => void;
}) {
  const { repo, slug, t, lang, money } = p;
  const KEY = `westeros.online.group.${slug}`;
  const usable = repo.kind !== "local" && !p.dine;
  const joined = useRef(false);
  const [st, setSt] = useState<State>(() => {
    const g = new URLSearchParams(window.location.search).get("g");
    if (g && /^[0-9a-f-]{36}$/i.test(g)) {
      const cur = loadJSON<State>(KEY, null);
      if (cur?.id === g) return cur;
      // لينك طلب جماعي جديد: السلة القديمة بتتمسح (Saqr 2026-12-30)
      joined.current = true;
      const next = { id: g, host: false };
      saveJSON(KEY, next);
      return next;
    }
    return loadJSON<State>(KEY, null);
  });
  const set = (s: State) => { setSt(s); saveJSON(KEY, s); };
  useEffect(() => { if (joined.current) { joined.current = false; p.clear(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [data, setData] = useState<GroupCart | null>(null);
  const [name, setName] = useState(p.myName);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [full, setFull] = useState(false);
  const [ask, setAsk] = useState(false);
  const me = useMemo(memberKey, []);

  // كل 6 ثواني طول ما الطلب الجماعي مفتوح والصفحة قدامه
  useEffect(() => {
    if (!st || !usable) return;
    let on = true;
    // طلب جماعي مش موجود على السيرفر (انتهى أو اتمسح): بنرجع للسلة العادية عشان زرار «طلب جماعي» يرجع (Saqr 2026-12-30)
    const load = () => { if (document.visibilityState === "visible") void groupGet(repo, slug, st.id).then((d) => { if (!on) return; if (d) setData(d); else { set(null); setData(null); } }, () => undefined); };
    load();
    const iv = setInterval(load, 6000);
    return () => { on = false; clearInterval(iv); };
  }, [st?.id, usable]); // eslint-disable-line react-hooks/exhaustive-deps

  const members = data?.members ?? {};
  const locked = !!members[LOCK];
  const orderBits = members[ORDER]?.lines[0]?.notes.split("|") ?? null;
  const orderId = orderBits?.[0] || null;
  const orderEta = Number(orderBits?.[1] || 0);
  const closed = data?.status === "closed";
  const member = !!st && !st.host;

  // سلة كل واحد (وصاحب الطلب كمان) بتنزل في السلة المشتركة وهو بيعدّلها، لحد ما صاحب الطلب يقفل
  const sent = useRef("");
  const mine: GroupLine[] = useMemo(() => p.lines.filter((l) => !l.gone && !l.who).map((l) => ({ itemId: l.item.id, qty: l.qty, mods: l.mods.map((x) => ({ id: x.m.id, qty: x.qty })), notes: l.notes })), [p.lines]);
  // المشارك بيضيف على طول من غير ما يستنى اسمه (Saqr 2026-12-31): لو ما كتبش اسم بيظهر «ضيف ١٢»
  const guest = useMemo(() => `${t("ضيف", "Guest")} ${(parseInt(me.slice(0, 4), 16) % 90) + 10}`, [me]); // eslint-disable-line react-hooks/exhaustive-deps
  const myName = st?.host ? p.myName || t("صاحب الطلب", "Host") : name.trim() || guest;
  useEffect(() => {
    if (!st || !usable || !myName || closed || locked || st.merged) return;
    const body = JSON.stringify([myName, mine]);
    if (body === sent.current) return;
    const id = setTimeout(() => { void groupPut(repo, slug, st.id, me, myName, mine).then(() => { sent.current = body; }, () => setMsg(t("ما قدرناش نبعت طلبك، جرّب تاني", "Couldn't send your items, try again"))); }, 900);
    return () => clearTimeout(id);
  }, [mine, myName, st?.id, closed, locked]); // eslint-disable-line react-hooks/exhaustive-deps

  const link = st ? `${window.location.origin}${window.location.pathname}?g=${st.id}` : "";
  const share = () => openWhatsApp(t(`اطلب أكلك معايا من هنا وأنا هأكد الطلب: ${link}`, `Add your food to my order here: ${link}`));
  const start = async () => {
    setMsg("");
    setBusy(true);
    try {
      const id = await groupOpen(repo, slug, p.myName || t("صاحب الطلب", "Host"));
      sent.current = "";
      set({ id, host: true });
    } catch (e) {
      setMsg(/function|schema cache|guest_group/i.test(String((e as Error)?.message)) ? t("الطلب الجماعي هيشتغل خلال ساعات، جرّب بعدين", "Group orders go live within hours, try later") : t("حصلت مشكلة، جرّب تاني", "Something went wrong, try again"));
    } finally {
      setBusy(false);
    }
  };
  const itemOf = (id: string) => p.menu.items.find((i) => i.id === id && i.available);
  const modsOf = (l: GroupLine) => l.mods.flatMap((x) => { const m = p.menu.mods.find((mm) => mm.id === x.id); return m ? [{ m, qty: x.qty }] : []; });
  const sumOf = (ls: GroupLine[]) => ls.reduce((a, l) => { const it = itemOf(l.itemId); return a + (it ? unitPrice(it, modsOf(l)) * l.qty : 0); }, 0);
  const people = Object.entries(members).filter(([k, m]) => !isSys(k) && m.lines.length);
  const others = people.filter(([k]) => k !== me);

  const snap = useRef<GroupSplit["people"]>([]);
  /** «متابعة» عند صاحب الطلب: بيقفل الإضافة والتعديل وبيضيف طلباتهم لسلته (من غير أسماء) */
  const lock = async (): Promise<boolean> => {
    if (!st?.host || !usable || st.merged) return true;
    setBusy(true);
    try {
      await groupPut(repo, slug, st.id, LOCK, "-", [{ itemId: "lock", qty: 1, mods: [], notes: "" }]);
      const fresh = await groupGet(repo, slug, st.id);
      snap.current = [];
      for (const [k, m] of Object.entries(fresh?.members ?? {})) {
        if (isSys(k) || k === me || !m.lines.length) continue;
        snap.current.push({ name: m.name, items: m.lines.map((l) => `${l.qty}× ${itemOf(l.itemId) ? nmL(itemOf(l.itemId)!.name, lang) : "-"}`), sum: sumOf(m.lines) });
        for (const l of m.lines) { const it = itemOf(l.itemId); if (it) p.add(it, modsOf(l), l.qty, l.notes.slice(0, 200), m.name || "-"); }
      }
      if (fresh) setData(fresh);
      set({ ...st, merged: true });
      return true;
    } catch {
      setMsg(t("ما قدرناش نقفل الطلب الجماعي، جرّب تاني", "Couldn't lock the group order, try again"));
      return false;
    } finally {
      setBusy(false);
    }
  };
  /** بعد تأكيد صاحب الطلب: رقم الطلب ووقته بيوصلوا للشلة، والطلب الجماعي بيتقفل */
  const placed = async (id: string, eta: number, orderTotal: number, hostItems: string[]) => {
    if (!st?.host) return;
    if (snap.current.length) {
      const others = snap.current.reduce((a, x) => a + x.sum, 0);
      const host = p.myName || t("صاحب الطلب", "Host");
      saveJSON(splitKey(id), { host, at: new Date().toISOString(), total: orderTotal, people: [{ name: host, items: hostItems, sum: Math.max(0, orderTotal - others), host: true }, ...snap.current] } satisfies GroupSplit);
    }
    await groupPut(repo, slug, st.id, ORDER, "-", [{ itemId: "order", qty: 1, mods: [], notes: `${id}|${Math.round(eta) || 0}` }]).catch(() => undefined);
    await groupClose(repo, slug, st.id).catch(() => undefined);
    set(null);
    setData(null);
  };
  const leave = async () => {
    if (member && !locked && !closed) await groupPut(repo, slug, st!.id, me, name.trim() || "-", []).catch(() => undefined);
    else if (st?.host) {
      await groupClose(repo, slug, st.id).catch(() => undefined);
      if (st.merged) p.dropGroup();
    }
    set(null);
    setData(null);
    setFull(false);
  };

  // المشارك بعد التأكيد: حالة الطلب، ولما الطلب يخلص الطلب الجماعي بينتهي
  const [stage, setStage] = useState<OnlineStage | null>(null);
  const [accAt, setAccAt] = useState<number | null>(null);
  useEffect(() => {
    if (!member || !orderId || !usable) return;
    let on = true;
    const load = () => void onlineStatus(repo, slug, orderId).then((s) => {
      if (!on || !s) return;
      setStage(s.stage);
      if (s.stage !== "new" && !ENDED.includes(s.stage)) setAccAt((a) => a ?? Date.now());
    }, () => undefined);
    load();
    const iv = setInterval(load, 20000);
    return () => { on = false; clearInterval(iv); };
  }, [member, orderId, usable]); // eslint-disable-line react-hooks/exhaustive-deps
  // أصناف المشارك اتطلبت مع صاحب الطلب: سلته بتفضى، ولما الطلب يخلص الشريط بيختفي
  const clearedFor = useRef("");
  useEffect(() => { if (member && orderId && clearedFor.current !== orderId) { clearedFor.current = orderId; p.clear(); } }, [member, orderId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (member && stage && ENDED.includes(stage)) { set(null); setData(null); } }, [member, stage]); // eslint-disable-line react-hooks/exhaustive-deps

  const hostName = data?.host || t("صاحبك", "your friend");
  const myCount = mine.reduce((a, l) => a + l.qty, 0);
  const total = people.reduce((a, [, m]) => a + sumOf(m.lines), 0);
  const hhmm = (ms: number) => new Date(ms).toLocaleTimeString(lang === "en" ? "en-GB" : "ar-EG", { hour: "numeric", minute: "2-digit" });
  const stageTxt = !orderId ? "" : !stage || stage === "new" ? t("الطلب اتبعت · بانتظار تأكيد المطعم", "Order sent · waiting for the restaurant")
    : stage === "ready" ? t("الطلب جاهز", "Order ready") : stage === "on_way" ? t("الطلب في الطريق", "On the way")
    : `${t("بيتحضّر", "Being prepared")}${orderEta && accAt ? ` · ${t("جاهز حوالي", "ready around")} ${hhmm(accAt + orderEta * 60000)}` : ""}`;

  // السلة المشتركة: كل واحد باسمه وأصنافه ومجموعه
  const list = (
    <ul className="grid gap-1.5">
      {people.map(([k, m]) => (
        <li key={k} className="rounded-xl bg-surface p-2.5 text-[13px]">
          <span className="flex justify-between font-bold"><span>{m.name}{k === me ? ` (${t("انت", "you")})` : ""}</span><span className="num">{money(sumOf(m.lines))}</span></span>
          <span className="block text-muted">{m.lines.map((l) => `${l.qty}× ${itemOf(l.itemId) ? nmL(itemOf(l.itemId)!.name, lang) : t("صنف خلص", "unavailable")}`).join("، ")}</span>
        </li>
      ))}
    </ul>
  );

  const ended = member && closed && !orderId;
  let panel: ReactNode = null;
  let bar: ReactNode = null;
  // المشارك بعد ما الطلب الجماعي اتأكد أو اتلغى يقدر يفتح طلب جماعي بتاعه (Saqr 2026-12-30: «زر الطلب الجماعي اختفى من السلة»)
  if (usable && (!st || (member && (!!orderId || ended)))) {
    panel = (
      <div className="grid gap-1.5">
        <button type="button" onClick={() => void start()} disabled={busy} className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-brass bg-brass-soft p-3 text-start disabled:opacity-60">
          <Users className="size-5 shrink-0 text-brass-text" />
          <span className="flex-1"><span className="block text-[14px] font-bold">{t("طلب جماعي", "Group order")}</span><span className="block text-[12.5px] text-muted">{t("ابعت لينك للشلة، كل واحد يختار أكله وانت بتأكد طلب واحد", "Send a link, everyone picks their food, you place one order")}</span></span>
        </button>
        {msg ? <p className="text-[12.5px] font-semibold text-danger">{msg}</p> : null}
      </div>
    );
  } else if (usable && st?.host) {
    panel = (
      <div className="grid gap-2 rounded-2xl border border-brass/50 bg-brass/10 p-3">
        <p className="flex items-center gap-2 text-[14px] font-black"><Users className="size-4" />{st.merged ? t("الطلب الجماعي اتقفل", "Group order locked") : t("طلب جماعي مفتوح", "Group order open")}<button type="button" onClick={() => setAsk(true)} className="ms-auto text-[12px] font-semibold text-muted underline">{t("إلغاء", "Cancel")}</button></p>
        <Dialog open={ask} onClose={() => setAsk(false)} title={t("إلغاء الطلب الجماعي؟", "Cancel the group order?")} size="sm">
          <div className="grid gap-3" dir={lang === "en" ? "ltr" : "rtl"}>
            <p className="text-[13.5px]">{st.merged || others.length ? t("طلبات الشلة هتتشال من السلة، والشلة مش هتقدر تضيف تاني. أصنافك انت هتفضل.", "Everyone else's items will be removed from the cart and they can't add more. Your own items stay.") : t("اللينك اللي بعته هيبطل يشتغل.", "The link you sent will stop working.")}</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setAsk(false)}>{t("لا، كمّل", "No, keep it")}</Button>
              <Button variant="danger" onClick={() => { setAsk(false); void leave(); }}>{t("إلغاء الطلب الجماعي", "Cancel group order")}</Button>
            </div>
          </div>
        </Dialog>
        {st.merged ? (
          <p className="text-[12.5px] text-muted">{t("طلبات الشلة اتضافت لسلتك، ومحدش يقدر يضيف أو يعدّل دلوقتي.", "Everyone's items are in your cart; adding and editing are locked.")}</p>
        ) : (
          <>
            <Button size="sm" variant="secondary" icon={<Share2 />} onClick={share}>{t("ابعت اللينك للشلة", "Send the link")}</Button>
            {others.length ? list : <p className="text-[12.5px] text-muted">{t("لسه محدش ضاف حاجة. طلباتهم هتظهر هنا أول بأول.", "Nobody has added anything yet. Their items show up here live.")}</p>}
            {others.length ? <p className="flex justify-between text-[13px] font-black"><span>{t("مجموع الشلة كلها", "Group total")}</span><span className="num">{money(total)}</span></p> : null}
            <p className="text-[12px] text-muted">{t("لما تضغط «متابعة» طلباتهم بتنضاف لسلتك والإضافة والتعديل بيتقفلوا.", "Pressing Continue adds their items to your cart and locks the group.")}</p>
          </>
        )}
        {msg ? <p className="text-[12.5px] font-semibold text-danger">{msg}</p> : null}
      </div>
    );
  } else if (usable && member) {
    // شريط ثابت ملوّن فوق (Saqr 2026-12-30)
    bar = ended ? (
      <div className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-[13px]">
        <span className="flex-1">{t("الطلب الجماعي اتلغى. تقدر تطلب لنفسك عادي.", "The group order was cancelled. You can order for yourself.")}</span>
        <button type="button" onClick={() => { set(null); setData(null); }} aria-label={t("قفل", "Close")} className="grid size-8 place-items-center"><X className="size-4" /></button>
      </div>
    ) : (
      <div className="grid gap-1.5 rounded-xl px-3 py-2 text-white shadow-sf" style={{ background: "linear-gradient(135deg, var(--sf-brass), color-mix(in srgb, var(--sf-brass) 60%, #000))" }} data-group-bar>
      <div className="flex items-center gap-2">
        <Users className="size-5 shrink-0" />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[13.5px] font-black">{t(`طلب جماعي مع ${hostName}`, `Group order with ${hostName}`)}</span>
          <span className="block truncate text-[11.5px] opacity-90">
            {orderId ? stageTxt : locked ? <><Lock className="inline size-3" /> {t("صاحب الطلب قفل الطلب وبيأكده", "The host locked the order and is placing it")}</> : t(`أصنافك (${myCount}) بتوصل أول بأول`, `Your items (${myCount}) go in live`)}
          </span>
        </span>
        {orderId ? (
          <button type="button" onClick={() => p.onTrack(orderId)} className="h-8 shrink-0 rounded-full bg-white/20 px-3 text-[12px] font-bold">{t("تابع", "Track")}</button>
        ) : (
          <button type="button" onClick={() => setFull(true)} className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-white/20 px-2.5 text-[12px] font-bold"><ShoppingBag className="size-3.5" />{t("السلة الكاملة", "Full cart")}</button>
        )}
        {orderId ? null : <button type="button" onClick={() => void leave()} className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-white/20 px-2.5 text-[12px] font-bold"><LogOut className="size-3.5" />{t("ترك المجموعة", "Leave")}</button>}
        <Dialog open={full} onClose={() => setFull(false)} title={t(`السلة الكاملة · طلب ${hostName}`, `Full cart · ${hostName}'s order`)} size="md">
          <div className="grid gap-2 text-ink" dir={lang === "en" ? "ltr" : "rtl"}>
            {people.length ? list : <p className="text-[13px] text-muted">{t("لسه محدش ضاف حاجة", "Nothing added yet")}</p>}
            {people.length ? <p className="flex justify-between rounded-xl bg-surface-2 px-3 py-2 text-[14px] font-black"><span>{t("المجموع", "Total")}</span><span className="num">{money(total)}</span></p> : null}
            <p className="text-[12px] text-muted">{t("صاحب الطلب هو اللي بيأكد ويدفع", "The host places and pays")}</p>
          </div>
        </Dialog>
      </div>
      {/* اسم المشارك في نفس الشريط (Saqr 2026-12-31) */}
      {!locked && !orderId && !closed ? (
        <input value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} placeholder={t("اكتب اسمك", "Your name")} aria-label={t("اسمك", "Your name")}
          className="h-9 w-full rounded-lg border-0 bg-white/90 px-3 text-[14px] font-semibold text-ink placeholder:text-muted outline-none" />
      ) : null}
      </div>
    );
    if (!locked && !orderId && !closed && msg) panel = (
      <div className="grid gap-2 rounded-2xl border border-brass/50 bg-brass/10 p-3">
        <p className="text-[12.5px] text-muted">{t("اختار أكلك من المنيو، وهو بيوصل لصاحب الطلب أول بأول. هو اللي بيأكد ويدفع.", "Pick your food; it reaches the host live. The host places and pays.")}</p>
        {msg ? <p className="text-[12.5px] font-semibold text-danger">{msg}</p> : null}
      </div>
    );
  }
  return {
    panel, bar, host: data?.host ?? "", isHost: !!st?.host, lock, placed,
    /** المشارك ما بيأكدش طلب */
    member: usable && member && !ended && !orderId,
    /** بعد ما صاحب الطلب يقفل أو يأكد: المشارك ما بيضيفش ولا بيعدّل */
    locked: usable && member && locked && !orderId,
  };
}
