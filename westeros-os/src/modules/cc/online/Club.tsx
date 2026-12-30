/**
 * نادي الولاء على موقع الطلب (Saqr 2026-12-30 12:21، من الاقتراح المصوّر):
 *  - مش عضو: «فاضلك كام طلب وتدخل النادي» بخطوات، وهتاخد إيه لما تدخل.
 *  - عضو: كارت النادي بلون مستواه، عملة لامعة وتاج، نقاطه وقيمتها وكام فاضل للمستوى الجاي.
 *  - المستويات كلها: اللي عدّاها ✓، الحالي «إنت هنا» بشريط، واللي بعده مقفول بس مزاياه باينة.
 *  - العب واكسب: عجلة الحظ وكرت الخربشة (الجايزة بيختارها السيرفر، 0155 guest_club_play).
 *  - التحدي (أسبوعي/شهري)، أيام النقاط المضاعفة، ورشّح صاحبك.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Lock, Share2 } from "lucide-react";
import { useRepo } from "@/data/hooks";
import { loadJSON } from "@/lib/storage";
import { cn } from "@/lib/cn";
import { clubPlay, clubState, type ClubPrize, type ClubState, type ClubTier } from "./setup";
import { openWhatsApp } from "./shopKit";
import { guestBase } from "@/lib/site";

type T = (ar: string, en: string) => string;
type Lang = "ar" | "en";
const nm = (x: { ar: string; en?: string } | undefined, lang: Lang) => (x ? (lang === "en" && x.en ? x.en : x.ar) : "");
const PALETTE = ["#c9a24a", "#1f1b16", "#2a9d8f", "#e76f51", "#8d6e3f", "#264653"];
const DAYS_AR = ["الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];
const DAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** لون المستوى، ولو مش متحدد: برونزي، فضي، ذهبي، بلاتيني، أسود حسب ترتيبه */
const TIER_DEFAULT = ["#b0703c", "#9aa3ad", "#c9a24a", "#8fb8c9", "#2b2b2b"];
const tierColor = (t: ClubTier | undefined, i: number) => (t?.color && /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : TIER_DEFAULT[Math.min(i, TIER_DEFAULT.length - 1)]);
function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k)));
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}

const STYLE = `
@keyframes club-shine { 0% { transform: translateX(-120%) skewX(-20deg); } 60%, 100% { transform: translateX(220%) skewX(-20deg); } }
@keyframes club-glow { 0%, 100% { filter: drop-shadow(0 0 2px rgba(255,220,120,.4)); } 50% { filter: drop-shadow(0 0 10px rgba(255,220,120,.95)); } }
.club-shine::after { content: ""; position: absolute; inset: 0; width: 40%; background: linear-gradient(90deg, transparent, rgba(255,255,255,.35), transparent); animation: club-shine 3.6s ease-in-out infinite; pointer-events: none; }
.club-glow { animation: club-glow 2.4s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .club-shine::after, .club-glow { animation: none; } }
`;

/** العملة اللامعة بلون المستوى */
function Coin({ color, size = 56, letter, locked }: { color: string; size?: number; letter: string; locked?: boolean }) {
  return (
    <span className="relative grid shrink-0 place-items-center overflow-hidden rounded-full club-shine"
      style={{ width: size, height: size, background: `radial-gradient(circle at 32% 28%, ${shade(color, 0.65)}, ${color} 55%, ${shade(color, -0.35)})`, boxShadow: `inset 0 -3px 6px ${shade(color, -0.45)}, inset 0 3px 5px ${shade(color, 0.7)}, 0 3px 10px rgba(0,0,0,.25)` }}>
      <span className="grid place-items-center rounded-full" style={{ width: size * 0.74, height: size * 0.74, border: `1.5px solid ${shade(color, 0.5)}` }}>
        {locked ? <Lock style={{ width: size * 0.3, height: size * 0.3 }} className="text-white/85" /> : <b className="font-black text-white/95" style={{ fontSize: size * 0.36, textShadow: `0 1px 2px ${shade(color, -0.5)}` }}>{letter}</b>}
      </span>
    </span>
  );
}

export function ClubView({ slug, phone, venue, t, lang, money, onOrder, fallback }: {
  slug: string; phone: string; venue: string; t: T; lang: Lang; money: (u: number) => string; onOrder: () => void; fallback: React.ReactNode;
}) {
  const repo = useRepo();
  const [s, setS] = useState<ClubState | null | undefined>(undefined);
  const load = useCallback(() => { clubState(repo, slug, phone).then(setS).catch(() => setS(null)); }, [repo, slug, phone]);
  useEffect(load, [load]);
  if (s === undefined) return null;
  if (!s?.known || !s.enabled) return <>{fallback}</>;
  const letter = (venue.trim()[0] ?? "W").toUpperCase();
  return (
    <div className="grid gap-4">
      <style>{STYLE}</style>
      {s.member ? <MemberCard s={s} t={t} lang={lang} money={money} letter={letter} /> : <JoinCard s={s} t={t} lang={lang} money={money} onOrder={onOrder} />}
      {s.member ? <Games s={s} slug={slug} phone={phone} t={t} lang={lang} onDone={load} /> : null}
      {s.challenge && s.member ? <Challenge c={s.challenge} t={t} /> : null}
      <Tiers s={s} t={t} lang={lang} letter={letter} />
      {s.boosts?.length ? <Boosts b={s.boosts} t={t} lang={lang} /> : null}
      {s.referral && s.member ? <Referral r={s.referral} slug={slug} venue={venue} t={t} /> : null}
    </div>
  );
}

function JoinCard({ s, t, lang, money, onOrder }: { s: ClubState; t: T; lang: Lang; money: (u: number) => string; onOrder: () => void }) {
  const n = Math.max(1, s.joinAfter ?? 1);
  const done = Math.min(n, s.counted ?? 0);
  const left = Math.max(1, s.left ?? n - done);
  const gets: [string, string][] = [
    ["🪙", t(`${s.earnPoints ?? 1} نقطة على كل ${money(s.earnSpend ?? 0)} وتبدّلها بأكل ببلاش`, `${s.earnPoints ?? 1} pt per ${money(s.earnSpend ?? 0)}, swap them for free food`)],
    ...((s.welcome ?? 0) > 0 ? [["🎁", t(`${s.welcome} نقطة هدية أول ما تدخل`, `${s.welcome} bonus points when you join`)] as [string, string]] : []),
    ...((s.birthday ?? 0) > 0 ? [["🎂", t("هدية في عيد ميلادك", "A birthday gift")] as [string, string]] : []),
    ...(s.games?.wheel || s.games?.scratch ? [["🎡", t("العب واكسب نقاط زيادة", "Play and win extra points")] as [string, string]] : []),
    ...((s.tiers?.length ?? 0) > 1 ? [["🚀", t("كل ما تطلع مستوى مزاياك بتزيد", "Every level up brings more perks")] as [string, string]] : []),
  ];
  return (
    <>
      <section className="grid justify-items-center gap-2 rounded-3xl border border-line bg-surface p-5 text-center">
        <span className="text-[52px] leading-none">🎁</span>
        <h2 className="text-[20px] font-black">{t("فاضلك", "Only")} <span className="text-brass-text">{left === 1 ? t("طلب واحد", "1 order") : left === 2 ? t("طلبين", "2 orders") : `${left} ${t("طلبات", "orders")}`}</span> {t("وتدخل النادي", "to join the club")}</h2>
        <p className="text-[13px] text-muted">{t(`بعد ${n} طلبات بتنضم تلقائي وتبدأ تجمع نقاط`, `After ${n} orders you join automatically and start earning`)}</p>
        <ol className="mt-2 flex w-full items-start justify-between gap-1">
          {Array.from({ length: n }, (_, i) => (
            <li key={i} className="grid flex-1 justify-items-center gap-1 text-[12px] text-muted">
              <span className={cn("grid size-11 place-items-center rounded-full text-[15px] font-black", i < done ? "bg-ok text-white" : "bg-surface-2 text-ink")}>{i < done ? <Check className="size-5" /> : i + 1}</span>
              {t(`طلب ${i + 1}`, `Order ${i + 1}`)}
            </li>
          ))}
          <li className="grid flex-1 justify-items-center gap-1 text-[12px] font-bold text-brass-text">
            <span className="grid size-11 place-items-center rounded-full bg-brass text-[18px]">👑</span>{t("عضو", "Member")}
          </li>
        </ol>
      </section>
      <section className="grid gap-1 rounded-3xl border border-line bg-surface p-4">
        <h3 className="text-[16px] font-black">{t("هتاخد إيه لما تدخل؟", "What you get")}</h3>
        <ul className="divide-y divide-dashed divide-line">
          {gets.map(([e, x]) => <li key={x} className="flex items-center gap-3 py-2.5 text-[14px]"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-[20px]">{e}</span>{x}</li>)}
        </ul>
        <button type="button" onClick={onOrder} className="mt-2 h-12 rounded-2xl bg-brass text-[15.5px] font-black text-brass-ink">{t("اطلب دلوقتي وقرّب من النادي", "Order now, get closer to the club")}</button>
      </section>
    </>
  );
  void lang;
}

function MemberCard({ s, t, lang, money, letter }: { s: ClubState; t: T; lang: Lang; money: (u: number) => string; letter: string }) {
  const tiers = s.tiers ?? [];
  const life = s.lifetime ?? 0;
  const idx = tiers.reduce((a, x, i) => (x.minPoints <= life ? i : a), -1);
  const tier = tiers[idx];
  const next = tiers[idx + 1];
  const color = tierColor(tier, Math.max(0, idx));
  const pts = Math.max(0, s.points ?? 0);
  const from = tier?.minPoints ?? 0;
  const pct = next ? Math.min(100, Math.max(3, Math.round(((life - from) / Math.max(1, next.minPoints - from)) * 100))) : 100;
  const dark = parseInt(color.slice(1, 3), 16) * 0.3 + parseInt(color.slice(3, 5), 16) * 0.59 + parseInt(color.slice(5, 7), 16) * 0.11 < 90;
  return (
    <section className="relative overflow-hidden rounded-3xl p-5 text-white club-shine" style={{ background: `linear-gradient(135deg, ${shade(color, 0.25)}, ${color} 45%, ${shade(color, -0.45)})`, boxShadow: `0 10px 28px ${color}55` }}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[12.5px] opacity-85">{s.firstName ? t(`أهلاً يا ${s.firstName} · مستواك`, `Hi ${s.firstName} · your level`) : t("مستواك", "Your level")}</p>
          <p className="text-[26px] font-black leading-tight" style={{ textShadow: "0 1px 3px rgba(0,0,0,.35)" }}>{tier ? nm(tier.name, lang) : t("عضو", "Member")}</p>
        </div>
        <span className="club-glow text-[42px] leading-none" aria-hidden>👑</span>
      </div>
      <div className="mt-3 flex items-center gap-4">
        <Coin color={dark ? "#c9a24a" : color} size={68} letter={letter} />
        <div>
          <p className="num text-[38px] font-black leading-none" style={{ textShadow: "0 1px 3px rgba(0,0,0,.35)" }}>{pts.toLocaleString("en")}</p>
          <p className="text-[12.5px] opacity-90">{t("نقطة", "points")}{(s.pointValue ?? 0) > 0 ? <> · {t("قيمتها", "worth")} {money(pts * (s.pointValue ?? 0))}</> : null}</p>
        </div>
      </div>
      <p className="mt-4 text-[13px]">{next ? <>{t("فاضلك", "Only")} <b className="num">{(next.minPoints - life).toLocaleString("en")}</b> {t("نقطة وتوصل", "points to")} <b>{nm(next.name, lang)}</b></> : t("إنت في أعلى مستوى 🎉", "You're at the top level 🎉")}</p>
      <span className="mt-2 block h-2.5 overflow-hidden rounded-full bg-black/25" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <span className="block h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
      </span>
    </section>
  );
}

function perkLine(x: ClubTier, t: T, lang: Lang) {
  const out: string[] = [];
  if (x.multiplier && x.multiplier !== 10_000) out.push(t(`نقاط ×${(x.multiplier / 10_000).toLocaleString("en")}`, `Points ×${(x.multiplier / 10_000).toLocaleString("en")}`));
  if (x.freeDelivery) out.push(t("توصيل ببلاش", "Free delivery"));
  for (const p of x.perks) if (nm(p, lang).trim()) out.push(nm(p, lang).trim());
  return out.join(" · ") || t(`من ${x.minPoints.toLocaleString("en")} نقطة`, `From ${x.minPoints.toLocaleString("en")} points`);
}

function Tiers({ s, t, lang, letter }: { s: ClubState; t: T; lang: Lang; letter: string }) {
  const tiers = s.tiers ?? [];
  if (!tiers.length) return null;
  const life = s.member ? s.lifetime ?? 0 : -1;
  const cur = tiers.reduce((a, x, i) => (x.minPoints <= life ? i : a), -1);
  return (
    <section className="grid gap-2">
      <h3 className="px-1 text-[16px] font-black">{t("مستويات النادي", "Club levels")}</h3>
      {tiers.map((x, i) => {
        const passed = i < cur;
        const here = i === cur;
        const locked = i > cur;
        const c = tierColor(x, i);
        const nx = tiers[i + 1];
        const pct = here && nx ? Math.min(100, Math.max(3, Math.round(((life - x.minPoints) / Math.max(1, nx.minPoints - x.minPoints)) * 100))) : 0;
        return (
          <div key={x.id} className={cn("grid gap-2 rounded-2xl border bg-surface p-3", here ? "border-2" : "border-line", locked && "opacity-70")} style={here ? { borderColor: c, boxShadow: `0 0 0 4px ${c}22` } : undefined}>
            <div className="flex items-center gap-3">
              <Coin color={c} size={48} letter={letter} locked={locked} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <b className="text-[16px]">{nm(x.name, lang)}</b>
                  {here ? <><span aria-hidden>👑</span><span className="rounded-full px-2 py-0.5 text-[11px] font-black text-white" style={{ background: c }}>{t("إنت هنا", "You're here")}</span></> : null}
                  {passed ? <span className="rounded-full bg-ok/15 px-2 py-0.5 text-[11px] font-black text-ok">✓ {t("عدّيته", "Done")}</span> : null}
                </span>
                <span className="block text-[12.5px] text-muted">{perkLine(x, t, lang)}</span>
              </span>
            </div>
            {here && nx ? (
              <>
                <span className="block h-2 overflow-hidden rounded-full bg-surface-3"><span className="block h-full rounded-full" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${shade(c, 0.3)}, ${c})` }} /></span>
                <span className="text-[12px] text-muted"><b className="num text-ink">{(nx.minPoints - life).toLocaleString("en")}</b> {t("نقطة وتفتح", "points to unlock")} {nm(nx.name, lang)}</span>
              </>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

const PROOF_KEY = (slug: string) => `westeros.online.hist.${slug}`;

function Games({ s, slug, phone, t, lang, onDone }: { s: ClubState; slug: string; phone: string; t: T; lang: Lang; onDone: () => void }) {
  const { wheel, scratch } = s.games ?? {};
  if (!wheel && !scratch) return null;
  const proof = loadJSON<{ id: string }[]>(PROOF_KEY(slug), []).map((h) => h.id);
  const left = (s.gameCap ?? 0) > 0 ? Math.max(0, (s.gameCap ?? 0) - (s.gameUsed ?? 0)) : null;
  return (
    <section className="grid gap-3">
      <h3 className="flex items-baseline justify-between gap-2 px-1 text-[16px] font-black">
        {t("العب واكسب", "Play & win")}
        {left !== null ? <span className="text-[12px] font-semibold text-muted">{t(`باقيلك ${left} نقطة من الألعاب الشهر ده`, `${left} game points left this month`)}</span> : null}
      </h3>
      {wheel ? <Wheel g={wheel} proof={proof} slug={slug} phone={phone} t={t} onDone={onDone} /> : null}
      {scratch ? <Scratch g={scratch} proof={proof} slug={slug} phone={phone} t={t} onDone={onDone} /> : null}
    </section>
  );
  void lang;
}

const modeText = (mode: string, can: boolean, t: T) =>
  mode === "daily" ? (can ? t("لفة وحدة كل يوم", "One play a day") : t("لعبت النهاردة، استنى بكرة", "Played today, come back tomorrow"))
  : mode === "order" ? (can ? t("لعبة بعد كل طلب", "One play after every order") : t("اطلب طلب جديد وتلعب تاني", "Order again to play again"))
  : t("العب وقت ما تحب", "Play any time");

function usePlay(slug: string, phone: string, proof: string[], game: "wheel" | "scratch", t: T) {
  const repo = useRepo();
  const [err, setErr] = useState("");
  const play = async (): Promise<ClubPrize | null> => {
    setErr("");
    if (!proof.length) { setErr(t("لازم يكون عندك طلب من الموقع على الموبايل ده عشان تلعب", "You need an order from this site on this phone to play")); return null; }
    let last = "";
    // أحدث طلب ممكن يكون لسه ما اتقبلش: جرّب اللي قبله
    for (const id of proof.slice(0, 5)) {
      try { return await clubPlay(repo, slug, phone, id, game); } catch (e) { last = String((e as Error).message ?? e); if (!last.includes("no_proof")) break; }
    }
    setErr(last.includes("no_proof") ? t("طلبك لسه ما اتقبلش، أول ما يتقبل تقدر تلعب", "Your order isn't accepted yet; you can play once it is")
      : last.includes("not_now") ? t("مش متاحة دلوقتي", "Not available right now") : t("في مشكلة في الاتصال، جرّب تاني", "Connection problem, try again"));
    return null;
  };
  return { play, err };
}

function prizeText(p: ClubPrize, t: T) {
  if (p.kind === "points" && p.points > 0) return t(`كسبت ${p.points} نقطة 🎉`, `You won ${p.points} points 🎉`) + (p.capped ? t(" (وصلت سقف الألعاب الشهر ده)", " (monthly game cap reached)") : "");
  if (p.kind === "points") return t("وصلت سقف نقاط الألعاب الشهر ده", "You've reached this month's game points cap");
  if (p.kind === "reward" && p.code) return t(`كسبت «${p.label}» 🎁 كودك ${p.code} ، اكتبه في خانة الكوبون (صالح ٣٠ يوم)`, `You won «${p.label}» 🎁 Code ${p.code}, enter it as a coupon (30 days)`);
  return t("حظ أوفر المرة الجاية 🍀", "Better luck next time 🍀");
}

function Wheel({ g, proof, slug, phone, t, onDone }: { g: NonNullable<NonNullable<ClubState["games"]>["wheel"]>; proof: string[]; slug: string; phone: string; t: T; onDone: () => void }) {
  const { play, err } = usePlay(slug, phone, proof, "wheel", t);
  const [deg, setDeg] = useState(0);
  const [busy, setBusy] = useState(false);
  const [won, setWon] = useState<ClubPrize | null>(null);
  const n = Math.max(1, g.prizes.length);
  const seg = 360 / n;
  const R = 120;
  const go = async () => {
    if (busy || !g.can) return;
    setBusy(true); setWon(null);
    const p = await play();
    if (!p) { setBusy(false); return; }
    const target = 360 - (p.index + 0.5) * seg;
    setDeg((d) => d - (d % 360) + 360 * 6 + target);
    setTimeout(() => { setWon(p); setBusy(false); onDone(); }, 4300);
  };
  const pt = (a: number, r = R) => [130 + r * Math.sin((a * Math.PI) / 180), 130 - r * Math.cos((a * Math.PI) / 180)];
  return (
    <div className="grid justify-items-center gap-2 rounded-3xl border border-line bg-surface p-4">
      <div className="relative" style={{ width: 260, height: 268 }}>
        <span className="absolute start-1/2 top-0 z-10 -translate-x-1/2 rtl:translate-x-1/2" style={{ width: 0, height: 0, borderInline: "12px solid transparent", borderTop: "20px solid #e63946" }} aria-hidden />
        <svg viewBox="0 0 260 260" width={260} height={260} className="mt-2 drop-shadow-lg" style={{ transform: `rotate(${deg}deg)`, transition: busy ? "transform 4.2s cubic-bezier(.17,.67,.12,1)" : "none" }} role="img" aria-label={t("عجلة الحظ", "Lucky wheel")}>
          <circle cx={130} cy={130} r={128} fill="#fff" />
          {g.prizes.map((p, i) => {
            const [x1, y1] = pt(i * seg);
            const [x2, y2] = pt((i + 1) * seg);
            const [tx, ty] = pt((i + 0.5) * seg, R * 0.66);
            const fill = p.color && /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : PALETTE[i % PALETTE.length];
            const dark = parseInt(fill.slice(1, 3), 16) * 0.3 + parseInt(fill.slice(3, 5), 16) * 0.59 + parseInt(fill.slice(5, 7), 16) * 0.11 < 150;
            return (
              <g key={p.id}>
                <path d={n === 1 ? `M130 130m-${R} 0a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 -${2 * R} 0` : `M130 130 L${x1} ${y1} A${R} ${R} 0 ${seg > 180 ? 1 : 0} 1 ${x2} ${y2} Z`} fill={fill} />
                <text x={tx} y={ty} fill={dark ? "#fff" : "#1f1b16"} fontSize={p.label.length > 8 ? 11 : 14} fontWeight={800} textAnchor="middle" dominantBaseline="middle" transform={`rotate(${(i + 0.5) * seg} ${tx} ${ty})`}>{p.label.slice(0, 14)}</text>
              </g>
            );
          })}
        </svg>
        <button type="button" onClick={go} disabled={busy || !g.can} className="absolute start-1/2 top-[138px] z-10 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-4 border-brass bg-surface text-[15px] font-black shadow-lg disabled:opacity-60 rtl:translate-x-1/2">
          {t("لِف!", "Spin!")}
        </button>
      </div>
      <p className="text-[16px] font-black">{t("عجلة الحظ", "Lucky wheel")}</p>
      <p className="text-[12.5px] text-muted">{modeText(g.mode, g.can, t)}</p>
      {won ? <p className="rounded-xl bg-brass-soft px-3 py-2 text-center text-[14px] font-bold text-ink" role="status">{prizeText(won, t)}</p> : null}
      {err ? <p className="text-center text-[12.5px] font-semibold text-danger" role="alert">{err}</p> : null}
    </div>
  );
}

function Scratch({ g, proof, slug, phone, t, onDone }: { g: NonNullable<NonNullable<ClubState["games"]>["scratch"]>; proof: string[]; slug: string; phone: string; t: T; onDone: () => void }) {
  const { play, err } = usePlay(slug, phone, proof, "scratch", t);
  const ref = useRef<HTMLCanvasElement>(null);
  const [prize, setPrize] = useState<ClubPrize | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "open" | "done">("idle");
  const drawing = useRef(false);
  const W = 300, H = 130;
  useEffect(() => {
    const c = ref.current;
    if (!c || state === "done") return;
    const x = c.getContext("2d");
    if (!x || state !== "idle") return;
    x.globalCompositeOperation = "source-over";
    x.fillStyle = "#c9c9c9";
    x.fillRect(0, 0, W, H);
    x.strokeStyle = "#b5b5b5";
    x.lineWidth = 10;
    for (let i = -H; i < W; i += 22) { x.beginPath(); x.moveTo(i, H); x.lineTo(i + H, 0); x.stroke(); }
    x.fillStyle = "#6b6b6b";
    x.font = "800 20px system-ui, sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(g.can ? t("اخربش بصباعك", "Scratch with your finger") : "🔒", W / 2, H / 2);
  }, [state, g.can, t]);
  const scratchAt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = ref.current;
    const x = c?.getContext("2d");
    if (!c || !x) return;
    const r = c.getBoundingClientRect();
    x.globalCompositeOperation = "destination-out";
    x.beginPath();
    x.arc(((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H, 18, 0, Math.PI * 2);
    x.fill();
    const d = x.getImageData(0, 0, W, H).data;
    let clear = 0;
    for (let i = 3; i < d.length; i += 64) if (d[i] === 0) clear++;
    if (clear / (d.length / 64) > 0.45) { setState("done"); onDone(); }
  };
  const start = async (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!g.can && state === "idle") return;
    if (state === "idle") {
      setState("loading");
      const p = await play();
      if (!p) { setState("idle"); return; }
      setPrize(p); setState("open");
      return;
    }
    if (state === "open") { drawing.current = true; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); scratchAt(e); }
  };
  return (
    <div className="grid gap-2 rounded-3xl border border-line bg-surface p-4">
      <p className="text-[16px] font-black">🪙 {t("كرت الخربشة", "Scratch card")}</p>
      <div className="relative mx-auto w-full max-w-[340px] overflow-hidden rounded-2xl" style={{ aspectRatio: `${W} / ${H}` }}>
        <div className="absolute inset-0 grid place-items-center bg-brass-soft p-3 text-center text-[15px] font-black text-ink">
          {prize ? (prize.kind === "none" ? "🍀 " + t("حظ أوفر", "Better luck") : `🎉 ${prize.kind === "points" ? `${prize.points} ${t("نقطة", "points")}` : prize.label}`) : ""}
        </div>
        {state !== "done" ? (
          <canvas ref={ref} width={W} height={H} className={cn("absolute inset-0 size-full touch-none", g.can || state !== "idle" ? "cursor-pointer" : "cursor-not-allowed")}
            onPointerDown={start} onPointerMove={(e) => { if (drawing.current && state === "open") scratchAt(e); }} onPointerUp={() => { drawing.current = false; }} onPointerLeave={() => { drawing.current = false; }} />
        ) : null}
        {state === "loading" ? <span className="absolute inset-0 grid place-items-center bg-black/10 text-[13px] font-bold">…</span> : null}
      </div>
      <p className="text-[12.5px] text-muted">{state === "open" ? t("كمّل خربشة عشان تشوف جايزتك", "Keep scratching to see your prize") : modeText(g.mode, g.can, t)}</p>
      {state === "done" && prize ? <p className="rounded-xl bg-brass-soft px-3 py-2 text-center text-[14px] font-bold text-ink" role="status">{prizeText(prize, t)}</p> : null}
      {err ? <p className="text-center text-[12.5px] font-semibold text-danger" role="alert">{err}</p> : null}
    </div>
  );
}

function Challenge({ c, t }: { c: NonNullable<ClubState["challenge"]>; t: T }) {
  const done = Math.min(c.visits, c.done);
  const week = c.period === "week";
  return (
    <section className="grid gap-2 rounded-3xl border border-line bg-surface p-4">
      <p className="flex items-center justify-between gap-2 text-[16px] font-black">🏆 {week ? t("تحدي الأسبوع", "Weekly challenge") : t("تحدي الشهر", "Monthly challenge")}
        {c.won ? <span className="rounded-full bg-ok/15 px-2 py-0.5 text-[11.5px] font-black text-ok">✓ {t("كسبته", "Won")}</span> : null}</p>
      <p className="text-[13.5px]">{week ? t(`اطلب ${c.visits} مرات الأسبوع ده وخد ${c.points} نقطة زيادة`, `Order ${c.visits} times this week, get ${c.points} extra points`) : t(`اطلب ${c.visits} مرات الشهر ده وخد ${c.points} نقطة زيادة`, `Order ${c.visits} times this month, get ${c.points} extra points`)}</p>
      <div className="flex gap-1.5">
        {Array.from({ length: c.visits }, (_, i) => <span key={i} className={cn("h-2.5 flex-1 rounded-full", i < done ? "bg-brass" : "bg-surface-3")} />)}
      </div>
      <p className="text-[12px] text-muted"><span className="num">{done}</span> / <span className="num">{c.visits}</span></p>
    </section>
  );
}

function Boosts({ b, t, lang }: { b: NonNullable<ClubState["boosts"]>; t: T; lang: Lang }) {
  const D = lang === "en" ? DAYS_EN : DAYS_AR;
  return (
    <section className="grid gap-2 rounded-3xl border border-line bg-surface p-4">
      <p className="text-[16px] font-black">⚡ {t("أيام النقاط المضاعفة", "Double-points days")}</p>
      <ul className="grid gap-1.5">
        {b.map((x, i) => (
          <li key={i} className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-[13.5px]">
            <b className="num rounded-lg bg-brass px-2 py-0.5 text-brass-ink">×{(x.multiplier / 10_000).toLocaleString("en")}</b>
            <span className="min-w-0 flex-1">{x.days?.length ? x.days.map((d) => D[d]).join("، ") : t("كل يوم", "Every day")}{x.from && x.to ? <span className="text-muted"> · <span dir="ltr">{x.from}–{x.to}</span></span> : null}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Referral({ r, slug, venue, t }: { r: { code: string; points: number }; slug: string; venue: string; t: T }) {
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}${guestBase()}r/${slug}/me`;
  const text = t(`جرّب ${venue}! سجّل في النادي بكود الترشيح بتاعي ${r.code}: ${link}`, `Try ${venue}! Join the club with my referral code ${r.code}: ${link}`);
  return (
    <section className="grid gap-2 rounded-3xl border border-line bg-surface p-4">
      <p className="text-[16px] font-black">🤝 {t("رشّح صاحبك", "Refer a friend")}</p>
      <p className="text-[13.5px]">{t(`أول ما صاحبك يطلب بكودك بتاخد ${r.points} نقطة`, `Get ${r.points} points when your friend orders with your code`)}</p>
      <div className="flex items-center gap-2">
        <span className="num flex-1 rounded-xl bg-surface-2 px-3 py-2.5 text-center text-[17px] font-black tracking-wider" dir="ltr">{r.code}</span>
        <button type="button" aria-label={t("انسخ", "Copy")} onClick={() => { void navigator.clipboard?.writeText(r.code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); }} className="grid size-11 place-items-center rounded-xl border border-line">{copied ? <Check className="size-5 text-ok" /> : <Copy className="size-5" />}</button>
        <button type="button" aria-label={t("ابعت لصاحبك", "Share")} onClick={() => openWhatsApp(text)} className="grid size-11 place-items-center rounded-xl bg-brass text-brass-ink"><Share2 className="size-5" /></button>
      </div>
    </section>
  );
}
