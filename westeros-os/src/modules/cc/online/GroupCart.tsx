/**
 * طلب جماعي (Saqr 2026-12-26 22:06): صاحب الطلب بيفتح سلة مشتركة ويبعت لينك للشلة؛ كل واحد بيكتب اسمه ويختار أكله،
 * وطلبه بيوصل لصاحب الطلب أول بأول. صاحب الطلب بيضمّ طلباتهم لسلته ويأكد طلب واحد (والطلب الجماعي بيتقفل).
 * السيرفر: 0151 (guest_group_*). قبل ما يتحدث، الزرار بيقول إن الخدمة هتشتغل خلال ساعات.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Share2, Users, X } from "lucide-react";
import type { Repo } from "@/data/repo";
import type { MenuItem, Modifier } from "@/data/types";
import { loadJSON, saveJSON } from "@/lib/storage";
import { Button, Input } from "@/ui";
import { groupClose, groupGet, groupOpen, groupPut, unitPrice, type GroupCart, type GroupLine } from "./setup";
import { nmL, type Lang } from "./shopKit";

type T = (ar: string, en: string) => string;
type Line = { item: MenuItem; mods: { m: Modifier; qty: number }[]; qty: number; notes: string; gone?: boolean };
type State = { id: string; host: boolean } | null;

const memberKey = () => {
  let k = loadJSON<string>("westeros.online.gm", "");
  if (!k) { k = crypto.randomUUID().replace(/-/g, "").slice(0, 12); saveJSON("westeros.online.gm", k); }
  return k;
};

export function useGroupCart(p: {
  repo: Repo; slug: string; t: T; lang: Lang; money: (u: number) => string; myName: string; lines: Line[]; dine: boolean;
  menu: { items: MenuItem[]; mods: Modifier[] };
  add: (item: MenuItem, mods: { m: Modifier; qty: number }[], qty: number, notes: string) => void;
}) {
  const { repo, slug, t, lang, money } = p;
  const KEY = `westeros.online.group.${slug}`;
  const usable = repo.kind !== "local" && !p.dine;
  const [st, setSt] = useState<State>(() => {
    const g = new URLSearchParams(window.location.search).get("g");
    if (g && /^[0-9a-f-]{36}$/i.test(g)) {
      const cur = loadJSON<State>(KEY, null);
      const next = cur?.id === g ? cur : { id: g, host: false };
      saveJSON(KEY, next);
      return next;
    }
    return loadJSON<State>(KEY, null);
  });
  const set = (s: State) => { setSt(s); saveJSON(KEY, s); };
  const [data, setData] = useState<GroupCart | null>(null);
  const [name, setName] = useState(p.myName);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const me = useMemo(memberKey, []);

  // poll every 6 s while a group is open and the page is visible
  useEffect(() => {
    if (!st || !usable) return;
    let on = true;
    const load = () => { if (document.visibilityState === "visible") void groupGet(repo, slug, st.id).then((d) => on && setData(d), () => undefined); };
    load();
    const iv = setInterval(load, 6000);
    return () => { on = false; clearInterval(iv); };
  }, [st?.id, usable]); // eslint-disable-line react-hooks/exhaustive-deps

  // a member's cart goes to the group as they change it
  const sent = useRef("");
  const mine: GroupLine[] = useMemo(() => p.lines.filter((l) => !l.gone).map((l) => ({ itemId: l.item.id, qty: l.qty, mods: l.mods.map((x) => ({ id: x.m.id, qty: x.qty })), notes: l.notes })), [p.lines]);
  useEffect(() => {
    if (!st || st.host || !usable || !name.trim() || data?.status === "closed") return;
    const body = JSON.stringify([name.trim(), mine]);
    if (body === sent.current) return;
    const id = setTimeout(() => { void groupPut(repo, slug, st.id, me, name.trim(), mine).then(() => { sent.current = body; }, () => setMsg(t("ما قدرناش نبعت طلبك، جرّب تاني", "Couldn't send your items, try again"))); }, 900);
    return () => clearTimeout(id);
  }, [mine, name, st?.id, data?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const link = st ? `${window.location.origin}${window.location.pathname}?g=${st.id}` : "";
  const share = async () => {
    const text = t(`اطلب أكلك معايا من هنا وأنا هأكد الطلب: ${link}`, `Add your food to my order here: ${link}`);
    try { if (navigator.share) { await navigator.share({ text }); return; } } catch { /* cancelled */ }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
  };
  const start = async () => {
    setMsg("");
    setBusy(true);
    try {
      const id = await groupOpen(repo, slug, p.myName || t("صاحب الطلب", "Host"));
      set({ id, host: true });
    } catch (e) {
      setMsg(/function|schema cache|guest_group/i.test(String((e as Error)?.message)) ? t("الطلب الجماعي هيشتغل خلال ساعات، جرّب بعدين", "Group orders go live within hours, try later") : t("حصلت مشكلة، جرّب تاني", "Something went wrong, try again"));
    } finally {
      setBusy(false);
    }
  };
  const others = Object.entries(data?.members ?? {}).filter(([k]) => k !== me);
  const itemOf = (id: string) => p.menu.items.find((i) => i.id === id && i.available);
  const modsOf = (l: GroupLine) => l.mods.flatMap((x) => { const m = p.menu.mods.find((mm) => mm.id === x.id); return m ? [{ m, qty: x.qty }] : []; });
  const merge = async () => {
    if (!st) return;
    for (const [, m] of others) for (const l of m.lines) { const it = itemOf(l.itemId); if (it) p.add(it, modsOf(l), l.qty, [m.name, l.notes].filter(Boolean).join(": ").slice(0, 200)); }
    await groupClose(repo, slug, st.id).catch(() => undefined);
    set(null);
    setData(null);
  };
  const leave = async () => {
    if (st && !st.host) await groupPut(repo, slug, st.id, me, name.trim() || "-", []).catch(() => undefined);
    else if (st) await groupClose(repo, slug, st.id).catch(() => undefined);
    set(null);
    setData(null);
  };

  const closed = data?.status === "closed";
  const member = !!st && !st.host && !closed;
  let panel: ReactNode = null;
  if (usable && !st) {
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
    const n = others.reduce((a, [, m]) => a + m.lines.reduce((b, l) => b + l.qty, 0), 0);
    panel = (
      <div className="grid gap-2 rounded-2xl border border-brass/50 bg-brass/10 p-3">
        <p className="flex items-center gap-2 text-[14px] font-black"><Users className="size-4" />{t("طلب جماعي مفتوح", "Group order open")}<button type="button" onClick={() => void leave()} className="ms-auto text-[12px] font-semibold text-muted underline">{t("إلغاء", "Cancel")}</button></p>
        <Button size="sm" variant="secondary" icon={<Share2 />} onClick={() => void share()}>{t("ابعت اللينك للشلة", "Send the link")}</Button>
        {others.length ? (
          <ul className="grid gap-1.5">
            {others.map(([k, m]) => {
              const sum = m.lines.reduce((a, l) => { const it = itemOf(l.itemId); return a + (it ? unitPrice(it, modsOf(l)) * l.qty : 0); }, 0);
              return (
                <li key={k} className="rounded-xl bg-surface p-2.5 text-[13px]">
                  <span className="flex justify-between font-bold"><span>{m.name}</span><span className="num">{money(sum)}</span></span>
                  <span className="block text-muted">{m.lines.map((l) => `${l.qty}× ${itemOf(l.itemId) ? nmL(itemOf(l.itemId)!.name, lang) : t("صنف خلص", "unavailable")}`).join("، ")}</span>
                </li>
              );
            })}
          </ul>
        ) : <p className="text-[12.5px] text-muted">{t("لسه محدش ضاف حاجة. طلباتهم هتظهر هنا أول بأول.", "Nobody has added anything yet. Their items show up here live.")}</p>}
        {others.length ? <Button onClick={() => void merge()}>{t(`ضمّ طلباتهم لسلتي (${n})`, `Add their items to my cart (${n})`)}</Button> : null}
      </div>
    );
  } else if (usable && st && !st.host) {
    panel = closed ? (
      <div className="flex items-center gap-2 rounded-2xl bg-surface-2 p-3 text-[13px]">
        <span className="flex-1">{t("الطلب الجماعي اتقفل. تقدر تطلب لنفسك عادي.", "The group order is closed. You can order for yourself.")}</span>
        <button type="button" onClick={() => { set(null); setData(null); }} aria-label={t("قفل", "Close")}><X className="size-4" /></button>
      </div>
    ) : (
      <div className="grid gap-2 rounded-2xl border border-brass/50 bg-brass/10 p-3">
        <p className="flex items-center gap-2 text-[14px] font-black"><Users className="size-4" />{t(`طلب جماعي مع ${data?.host || "صاحبك"}`, `Group order with ${data?.host || "your friend"}`)}</p>
        <Input label={t("اسمك", "Your name")} value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} />
        <p className="text-[12.5px] text-muted">{name.trim() ? t("اختار أكلك من المنيو، وهو بيوصل لصاحب الطلب أول بأول. هو اللي بيأكد ويدفع.", "Pick your food; it reaches the host live. The host places and pays.") : t("اكتب اسمك الأول عشان طلبك يوصله", "Enter your name first so the host gets your items")}</p>
        {msg ? <p className="text-[12.5px] font-semibold text-danger">{msg}</p> : null}
        <button type="button" onClick={() => void leave()} className="justify-self-start text-[12.5px] font-semibold text-muted underline">{t("اطلع من الطلب الجماعي", "Leave the group order")}</button>
      </div>
    );
  }
  return { panel, member, host: data?.host ?? "" };
}
