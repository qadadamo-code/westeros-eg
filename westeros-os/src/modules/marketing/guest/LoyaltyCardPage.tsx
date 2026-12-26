/**
 * /r/:slug/me — the guest's loyalty card: points, tier, QR to scan at the POS, stamps, rewards, coupons, history,
 * refer-a-friend. Sign-in for the demo is OTP-less (phone + the number of any past order); production sends a
 * one-time code over WhatsApp (marketing/DESIGN.md → "Guest sign-in").
 */
import { guestBase } from "@/lib/site";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Check, Copy, Crown, Gift, LogOut, Share2, Sparkles, Ticket, Wallet } from "lucide-react";
import { useRepo } from "@/data/hooks";
import { useT } from "@/i18n/i18n";
import { formatMoney } from "@/lib/money";
import { loadJSON, saveJSON } from "@/lib/storage";
import { dayLabel } from "@/lib/time";
import { referralShareText } from "@/lib/promo";
import { clickToChatUrl } from "@/lib/notify/core";
import { Badge, Button, Input, Meter, Money, Spinner, Switch, useToast } from "@/ui";
import { Mark } from "@/shell/Logo";
import { GuestToggles } from "@/modules/guest/ui/bits";
import { FeedbackCard } from "@/modules/guest/ui/AfterMeal";
import { useGuestService } from "@/modules/guest/ui/context";
import { QrSvg } from "@/modules/guest/qr/QrSvg";
import { PromoPublic, PromoError, type LoyaltyCard, type PointsCodes } from "./api";
import { useShopTheme } from "@/modules/cc/online/shopTheme";
import { onlineHello, type OnlineHello } from "@/modules/cc/online/setup";

const normalizePhoneDigits = (p: string) => p.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "");

const KEY = (slug: string) => `sufra-guest.card.${slug}`;

export default function LoyaltyCardPage() {
  const { restaurantSlug = "" } = useParams();
  const [params] = useSearchParams();
  const svc = useGuestService();
  const { L, loc } = useT();
  const [venue, setVenue] = useState<{ name: string; color: string } | null>(null);
  useEffect(() => { svc.venue(restaurantSlug).then((v) => v && setVenue({ name: loc(v.name), color: v.brandColor }), () => undefined); }, [svc, restaurantSlug]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    document.title = `${venue?.name ?? "Westeros"} · ${L("كارت الولاء", "Loyalty card")}`;
  }, [venue, L]);
  useShopTheme(venue?.color);
  return (
    <div className="min-h-dvh bg-bg pb-16">
      <header className="mx-auto flex max-w-xl items-center justify-between px-4 pt-[calc(env(safe-area-inset-top)+14px)]">
        <Link to={`/r/${restaurantSlug}`} className="inline-flex items-center gap-2 text-[14px] font-semibold text-muted hover:text-ink">
          <ArrowLeft className="size-4 flip-rtl" />
          <Mark className="size-7" />
          <span className="max-w-[12rem] truncate">{venue?.name}</span>
        </Link>
        <GuestToggles />
      </header>
      <main className="mx-auto grid max-w-xl gap-5 px-4 pt-5">
        <LoyaltyPanel restaurantSlug={restaurantSlug} />
        {params.get("feedback") ? <FeedbackCard svc={svc} slug={restaurantSlug} /> : null}
        <p className="text-center text-[12px] text-faint">{L("بنظام وستروس", "Powered by Westeros")}</p>
      </main>
    </div>
  );
}

/** the card itself (sign-in → points, tier, rewards, points → code). Also shown inside the order site's «حسابي ← مكافآت» (Saqr 2026-12-26). */
export function LoyaltyPanel({ restaurantSlug }: { restaurantSlug: string }) {
  const repo = useRepo();
  const api = useMemo(() => new PromoPublic(repo), [repo]);
  const svc = useGuestService();
  const { loc } = useT();
  const [card, setCard] = useState<LoyaltyCard | null | undefined>(undefined);
  const [venue, setVenue] = useState<{ name: string; color: string } | null>(null);

  useEffect(() => {
    svc.venue(restaurantSlug).then((v) => v && setVenue({ name: loc(v.name), color: v.brandColor }), () => undefined);
    const saved = loadJSON<{ customerId: string; phone: string; proof?: string } | null>(KEY(restaurantSlug), null);
    if (!saved) {
      // زبون الموقع: موبايله ورقم آخر طلب أونلاين محفوظين على جهازه، فالكارت بيفتح على طول (Saqr 2026-12-19)
      const known = loadJSON<{ phone?: string; number?: string } | null>(`westeros.online.proof.${restaurantSlug}`, null);
      if (!known?.phone || !known.number) return setCard(null);
      api.loyaltyCard(restaurantSlug, known.phone, known.number).then((c) => {
        saveJSON(KEY(restaurantSlug), { customerId: c.customer.id, phone: c.customer.phone, proof: known.number });
        setProof(known.number!);
        setCard(c);
      }, () => setCard(null));
      return;
    }
    // on the cloud the card is read again with the saved proof (the number of a past order), so the guest stays signed in
    const again = repo.kind !== "local" && saved.proof ? api.loyaltyCard(restaurantSlug, saved.phone, saved.proof) : api.cardById(restaurantSlug, saved.customerId, saved.phone);
    again.then((c) => setCard(c), () => setCard(null));
  }, [api, svc, restaurantSlug]); // eslint-disable-line react-hooks/exhaustive-deps

  const [proof, setProof] = useState(() => loadJSON<{ proof?: string } | null>(KEY(restaurantSlug), null)?.proof ?? "");
  const signedIn = (c: LoyaltyCard, pr?: string) => {
    const keep = pr ?? proof;
    saveJSON(KEY(restaurantSlug), { customerId: c.customer.id, phone: c.customer.phone, proof: keep });
    setProof(keep);
    setCard(c);
  };

  return (
    <>
        {card === undefined ? (
          <div className="grid h-64 place-items-center"><Spinner /></div>
        ) : card ? (
          <CardView card={card} slug={restaurantSlug} venue={venue} api={api} proof={proof} onSignOut={() => (saveJSON(KEY(restaurantSlug), null), setCard(null))} />
        ) : (
          <SignIn slug={restaurantSlug} api={api} onCard={signedIn} />
        )}
    </>
  );
}

function SignIn({ slug, api, onCard }: { slug: string; api: PromoPublic; onCard: (c: LoyaltyCard, proof?: string) => void }) {
  const { L } = useT();
  const repo = useRepo();
  // رقم الموبايل لوحده بيورّي الاسم والنقاط بس (قراءة)؛ تحويل النقاط لكود محتاج رقم آخر طلب (Saqr 2026-12-19)
  const [peek, setPeek] = useState<OnlineHello | null>(null);
  const { toast } = useToast();
  const [mode, setMode] = useState<"in" | "join">("in");
  const me = loadJSON<{ name?: string; phone?: string }>("westeros.online.me", {});
  const [f, setF] = useState({ name: me.name ?? "", phone: me.phone ?? "", proof: "", ref: "", whatsapp: true });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      if (mode === "join") {
        const j = await api.join(slug, { name: f.name, phone: f.phone, whatsapp: f.whatsapp, referralCode: f.ref || null });
        const pr = normalizePhoneDigits(f.phone).slice(-4);
        const c = (await api.cardById(slug, j.customerId, j.phone)) ?? (await api.loyaltyCard(slug, j.phone, pr).catch(() => null));
        if (c) onCard(c, pr);
        toast({ title: j.welcome ? L(`أهلًا بيك! ${j.welcome} نقطة هدية 🎉`, `Welcome! ${j.welcome} bonus points 🎉`) : L("أهلًا بيك في النادي", "Welcome to the club"), description: j.refereeCode ? L(`كود هدية صاحبك: ${j.refereeCode}`, `Your friend's gift code: ${j.refereeCode}`) : undefined, tone: "success" });
      } else if (!f.proof.trim()) {
        if (normalizePhoneDigits(f.phone).length < 10) throw new PromoError("bad_phone");
        const h = await onlineHello(repo, slug, f.phone);
        if (!h || !h.known) throw new PromoError("not_member");
        setPeek(h);
      } else onCard(await api.loyaltyCard(slug, f.phone, f.proof), f.proof);
    } catch (e) {
      const c = e instanceof PromoError ? e.code : "";
      setErr(
        c === "bad_phone" ? L("رقم موبايل مصري صحيح", "A valid Egyptian mobile")
        : c === "not_member" ? L("الرقم ده مش مسجّل — سجّل في النادي", "This number isn't a member — join below")
        : c === "bad_proof" ? L("رقم الطلب مش مظبوط", "That order number doesn't match")
        : c.startsWith("referral_") ? L("كود الترشيح مش صالح", "That referral code isn't valid")
        : L("حصلت مشكلة، جرّب تاني", "Something went wrong, try again"),
      );
      if (c === "not_member") setMode("join");
    } finally {
      setBusy(false);
    }
  };
  if (peek && mode === "in") return <PeekCard h={peek} proof={f.proof} setProof={(v) => setF({ ...f, proof: v })} busy={busy} err={err} onOpen={go} onBack={() => (setPeek(null), setErr(null))} />;
  return (
    <section className="grid gap-4 rounded-[26px] border border-line bg-surface p-5 shadow-sf">
      <div className="flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-2xl bg-brass-soft text-brass"><Crown className="size-6" /></span>
        <div>
          <h1 className="text-[22px] leading-tight">{mode === "in" ? L("كارت الولاء بتاعك", "Your loyalty card") : L("انضم للنادي", "Join the club")}</h1>
          <p className="text-[13.5px] text-muted">{mode === "in" ? L("نقاطك ومكافآتك والـ QR اللي بيتمسح عند الكاشير", "Your points, rewards and the QR the cashier scans") : L("٥٠ نقطة هدية أول ما تسجّل", "50 bonus points when you join")}</p>
        </div>
      </div>
      {mode === "join" ? <Input label={L("الاسم", "Name")} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /> : null}
      <Input label={L("الموبايل", "Mobile")} dir="ltr" inputMode="tel" autoComplete="tel" placeholder="01xxxxxxxxx" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
      {mode === "in" ? (
        <Input label={L("رقم آخر طلب (اختياري)", "Last order number (optional)")} dir="ltr" inputMode="numeric" value={f.proof} onChange={(e) => setF({ ...f, proof: e.target.value })} hint={L("الموبايل لوحده بيورّيك نقاطك. رقم آخر طلب (على الإيصال، مثلاً 57) بيفتح الكارت كامل وتحويل النقاط لكود. لو ماطلبتش قبل كده: آخر ٤ أرقام من موبايلك", "Your mobile alone shows your points. The last order number (on the receipt, e.g. 57) opens the full card and points-to-code. Never ordered? The last 4 digits of your phone")} />
      ) : (
        <>
          <Input label={L("كود ترشيح صاحبك (اختياري)", "Friend's referral code (optional)")} dir="ltr" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} placeholder="SUF-XXXXX" />
          <Switch checked={f.whatsapp} onChange={(v) => setF({ ...f, whatsapp: v })} label={L("ابعتولي العروض على واتساب", "Send me offers on WhatsApp")} description={L("تقدر تلغي في أي وقت برسالة «إلغاء»", "Opt out any time by replying STOP")} />
        </>
      )}
      {err ? <p className="text-[13px] font-semibold text-danger">{err}</p> : null}
      <Button size="lg" block loading={busy} onClick={go}>
        {mode === "in" ? L("افتح الكارت", "Open my card") : L("سجّلني", "Join")}
      </Button>
      <button type="button" className="text-[13.5px] font-semibold text-primary" onClick={() => (setMode(mode === "in" ? "join" : "in"), setErr(null))}>
        {mode === "in" ? L("مش عضو؟ سجّل دلوقتي", "Not a member? Join now") : L("عضو بالفعل؟ افتح كارتك", "Already a member? Open your card")}
      </button>
      <p className="text-[12px] text-faint">{L("بنسجّل موافقتك على الرسايل حسب قانون حماية البيانات الشخصية (١٥١ لسنة ٢٠٢٠).", "We record your messaging consent under Egypt's personal data protection law (151/2020).")}</p>
    </section>
  );
}

function PeekCard({ h, proof, setProof, busy, err, onOpen, onBack }: { h: OnlineHello; proof: string; setProof: (v: string) => void; busy: boolean; err: string | null; onOpen: () => void; onBack: () => void }) {
  const { L, loc } = useT();
  const pts = h.points ?? 0;
  return (
    <section className="grid gap-4 rounded-[26px] border border-line bg-surface p-5 shadow-sf">
      <div className="flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-2xl bg-brass-soft text-brass"><Crown className="size-6" /></span>
        <div className="min-w-0">
          <h1 className="truncate text-[22px] leading-tight">{L(`أهلاً ${h.firstName ?? ""}`, `Hi ${h.firstName ?? ""}`)}</h1>
          {h.tier ? <p className="text-[13.5px] font-semibold" style={{ color: h.tier.color }}>{loc(h.tier.name)}</p> : null}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-surface-2 p-3 text-center">
          <p className="text-[12.5px] text-muted">{L("نقاطك", "Your points")}</p>
          <p className="text-[28px] font-bold tabular-nums">{pts}</p>
        </div>
        <div className="rounded-2xl bg-surface-2 p-3 text-center">
          <p className="text-[12.5px] text-muted">{L("قيمتها", "Worth")}</p>
          <p className="text-[20px] font-bold"><Money value={pts * (h.pointValue ?? 0)} /></p>
        </div>
      </div>
      {h.next ? <p className="text-[13px] text-muted">{L(`فاضلك ${h.next.missing} نقطة وتوصل ${loc(h.next.tier.name)}`, `${h.next.missing} points to ${loc(h.next.tier.name)}`)}</p> : null}
      <div className="grid gap-2 rounded-2xl border border-dashed border-line-strong p-3">
        <p className="text-[13.5px] font-semibold">{L("عايز تحوّل نقاطك لكود؟", "Turn your points into a code?")}</p>
        <Input label={L("رقم آخر طلب", "Last order number")} dir="ltr" inputMode="numeric" value={proof} onChange={(e) => setProof(e.target.value)} hint={L("للأمان: مكتوب على الإيصال أو صفحة تتبع الطلب. لو ماطلبتش قبل كده: آخر ٤ أرقام من موبايلك", "For safety: on your receipt or tracking page. Never ordered? The last 4 digits of your phone")} />
        {err ? <p className="text-[13px] font-semibold text-danger">{err}</p> : null}
        <Button block loading={busy} disabled={!proof.trim()} onClick={onOpen}>{L("افتح الكارت كامل", "Open full card")}</Button>
      </div>
      <button type="button" className="text-[13.5px] font-semibold text-primary" onClick={onBack}>{L("رقم تاني", "Another number")}</button>
    </section>
  );
}

function CardView({ card, slug, venue, api, proof, onSignOut }: { card: LoyaltyCard; slug: string; venue: { name: string; color: string } | null; api: PromoPublic; proof: string; onSignOut: () => void }) {
  const { L, lang, loc } = useT();
  const tier = card.tier;
  const color = tier?.color ?? venue?.color ?? "#0d5a53";
  const value = card.points * card.program.pointValue;
  const link = `${window.location.origin}${guestBase()}r/${slug}/me`;
  const share = card.customer.referralCode ? clickToChatUrl(null, referralShareText(lang, venue?.name ?? "", card.customer.referralCode, link, lang === "ar" ? "٥٠ ج خصم" : "EGP 50 off")) : null;
  return (
    <>
      <section className="relative overflow-hidden rounded-[28px] p-5 text-white shadow-sf-lg" style={{ background: `linear-gradient(140deg, ${color}, color-mix(in srgb, ${color} 40%, #0b1412))` }}>
        <span aria-hidden className="absolute -end-10 -top-16 size-48 rounded-full bg-white/10" />
        <span aria-hidden className="absolute -bottom-20 start-10 size-40 rounded-full bg-white/5" />
        <div className="relative flex items-start justify-between gap-3">
          <div>
            <p className="text-[13px] font-semibold opacity-80">{loc(card.program.name)}</p>
            <p className="mt-1 text-[20px] font-bold">{card.customer.name}</p>
            {tier ? <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-white/18 px-2.5 py-1 text-[12.5px] font-bold"><Crown className="size-3.5" />{loc(tier.name)}</p> : null}
          </div>
          <div className="rounded-2xl bg-white p-2 shadow-sf">
            <QrSvg value={`SUFRA:${card.customer.phone}`} fg="#0b1412" className="size-24" title={L("امسحه عند الكاشير", "Scan at the cashier")} />
          </div>
        </div>
        <div className="relative mt-5 flex items-end justify-between gap-3">
          <div>
            <p className="text-[12.5px] opacity-75">{L("نقاطك", "Your points")}</p>
            <p className="num font-display text-[44px] font-semibold leading-none">{card.points.toLocaleString("en")}</p>
            <p className="mt-1 text-[13px] opacity-85">= {formatMoney(value, { lang })}</p>
          </div>
          <p className="num text-[12px] opacity-70" dir="ltr">{card.customer.phone}</p>
        </div>
      </section>

      {card.next ? (
        <section className="grid gap-2 rounded-[22px] border border-line bg-surface p-4">
          <div className="flex justify-between text-[13.5px]">
            <span className="font-semibold">{L(`باقي ${card.next.missing} نقطة على`, `${card.next.missing} points to`)} {loc(card.next.tier.name)}</span>
            <span className="text-muted">{card.next.tier.perks.map((p) => loc(p)).filter(Boolean).slice(0, 1).join("")}</span>
          </div>
          <Meter value={card.lifetime / card.next.tier.minPoints} tone="brass" label={L("التقدم", "Progress")} />
        </section>
      ) : null}
      {card.expiringSoon ? <p className="rounded-2xl bg-warn-soft px-4 py-3 text-[13.5px] font-semibold text-warn">{L(`${card.expiringSoon.points} نقطة هتنتهي ${dayLabel(card.expiringSoon.at, "ar")} — استخدمها!`, `${card.expiringSoon.points} points expire ${dayLabel(card.expiringSoon.at, "en")} — use them!`)}</p> : null}

      {card.program.stampCards.map((s) => {
        const have = card.stamps[s.id] ?? 0;
        return (
          <section key={s.id} className="grid gap-3 rounded-[22px] border border-line bg-surface p-4">
            <p className="font-bold">{loc(s.name)}</p>
            <div className="grid grid-cols-5 gap-2">
              {Array.from({ length: s.required }, (_, i) => (
                <span key={i} className={`grid aspect-square place-items-center rounded-full border-2 text-[15px] ${i < have ? "border-brass bg-brass text-brass-ink" : "border-dashed border-line-strong text-faint"}`}>{i === s.required - 1 ? "🎁" : i < have ? "☕" : ""}</span>
              ))}
            </div>
            <p className="text-[12.5px] text-muted">{L(`${have} من ${s.required}`, `${have} of ${s.required}`)}</p>
          </section>
        );
      })}

      {card.program.rewards.some((r) => r.active) ? <RewardShop card={card} slug={slug} api={api} proof={proof} /> : <PointsToCode card={card} slug={slug} api={api} proof={proof} />}

      <section className="grid gap-3 rounded-[22px] border border-line bg-surface p-4">
        <p className="inline-flex items-center gap-2 font-bold"><Gift className="size-5 text-brass" />{L("بدّل نقاطك", "Redeem your points")}</p>
        <ul className="grid gap-2">
          {card.program.rewards.map((r) => {
            const ok = card.points >= r.cost;
            return (
              <li key={r.id} className={`flex items-center justify-between gap-3 rounded-2xl px-3 py-2.5 ${ok ? "bg-brass-soft" : "bg-surface-2 opacity-70"}`}>
                <span className="font-semibold">{loc(r.name)}</span>
                <Badge tone={ok ? "brass" : "neutral"}>{r.cost} {L("نقطة", "pts")}</Badge>
              </li>
            );
          })}
        </ul>
        <p className="text-[12.5px] text-muted">{L("قول للكاشير أو الجرسون ورّيه الـ QR، أو حوّل نقاطك لكود فوق واكتبه وانت بتطلب أونلاين.", "Show the QR to the cashier, or turn your points into a code above and enter it when ordering online.")}</p>
      </section>

      {card.codes.filter((c) => !c.usedAt).length ? (
        <section className="grid gap-2 rounded-[22px] border border-line bg-surface p-4">
          <p className="inline-flex items-center gap-2 font-bold"><Ticket className="size-5 text-primary" />{L("كوبوناتك", "Your coupons")}</p>
          {card.codes.filter((c) => !c.usedAt).map((c) => (
            <div key={c.code} className="flex items-center justify-between gap-2 rounded-2xl border border-dashed border-primary/40 bg-primary-soft/50 px-3 py-2.5">
              <span className="text-[13.5px] font-semibold">{loc(c.name)}</span>
              <span className="num font-bold text-primary" dir="ltr">{c.code}</span>
            </div>
          ))}
        </section>
      ) : null}

      {share ? (
        <section className="grid gap-3 rounded-[22px] border border-line bg-surface p-4">
          <p className="inline-flex items-center gap-2 font-bold"><Share2 className="size-5 text-primary" />{L("هات صاحبك", "Refer a friend")}</p>
          <p className="text-[13.5px] text-muted">{L("صاحبك ياخد ٥٠ ج خصم على أول طلب، وانت تاخد نقاط لما ييجي.", "Your friend gets EGP 50 off their first order; you get points when they visit.")}</p>
          <div className="flex items-center gap-2">
            <span className="num flex-1 rounded-xl bg-surface-2 px-3 py-2.5 text-center text-[17px] font-bold tracking-wider" dir="ltr">{card.customer.referralCode}</span>
            <a href={share} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#1fa855] px-4 font-semibold text-white">{L("ابعت", "Share")}</a>
          </div>
        </section>
      ) : null}

      <section className="grid gap-2 rounded-[22px] border border-line bg-surface p-4">
        <p className="inline-flex items-center gap-2 font-bold"><Sparkles className="size-5 text-brass" />{L("آخر الحركات", "Recent activity")}</p>
        <ul className="grid gap-1 text-[13.5px]">
          {card.history.map((h, i) => (
            <li key={i} className="flex items-center justify-between gap-2 py-1">
              <span>{h.kind === "earn" ? L("زيارة", "Visit") : h.kind === "redeem" ? L("استبدال", "Redeemed") : h.kind === "bonus" ? L("هدية", "Bonus") : h.kind === "expire" ? L("انتهت", "Expired") : L("تعديل", "Adjusted")} · <span className="text-muted">{dayLabel(h.at, lang)}</span>{h.spend ? <span className="text-muted"> · <Money value={h.spend} compact /></span> : null}</span>
              <span className={`num font-semibold ${h.points > 0 ? "text-ok" : "text-muted"}`}>{h.points > 0 ? "+" : ""}{h.points}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-2 rounded-[22px] border border-line bg-surface p-4">
        <p className="inline-flex items-center gap-2 font-bold"><Wallet className="size-5" />{L("ضيفه للمحفظة", "Add to wallet")}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled>Apple Wallet · {L("قريبًا", "soon")}</Button>
          <Button variant="secondary" disabled>Google Wallet · {L("قريبًا", "soon")}</Button>
        </div>
      </section>

      {card.program.terms[lang] ? <p className="px-1 text-[12px] text-muted">{loc(card.program.terms)}</p> : null}
      <Button variant="ghost" icon={<LogOut className="size-4" />} onClick={onSignOut}>{L("خروج من الكارت", "Sign out of the card")}</Button>
    </>
  );
}

/** «متجر الكوبونات» (Saqr 2026-12-26 22:02): النقاط بتشتري كوبونات المطعم (من التسويق ← الولاء)، والكوبون بيشتغل في الموقع وعند الكاشير والويتر */
function RewardShop({ card, slug, api, proof }: { card: LoyaltyCard; slug: string; api: PromoPublic; proof: string }) {
  const { L, lang } = useT();
  const rewards = card.program.rewards.filter((r) => r.active && !r.birthday).sort((a, b) => a.cost - b.cost);
  const [gift, setGift] = useState<string | null>(null);
  const [pts, setPts] = useState(card.points);
  const [codes, setCodes] = useState<PointsCodes["codes"]>([]);
  const [made, setMade] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  useEffect(() => {
    if (!proof) return;
    // هدية عيد الميلاد بتتاخد أول ما الكارت يفتح في أسبوع الميلاد، وبعدين القائمة
    void api.birthdayGift(slug, card.customer.phone, proof).then((g) => { if (g) setGift(g.code); }).finally(() =>
      api.rewardCode(slug, card.customer.phone, proof, "").then((r) => { setCodes(r.codes); setPts(r.points); }, () => undefined));
  }, [api, slug, card.customer.phone, proof]);
  const what = (r: (typeof rewards)[number]) => r.kind === "percent" ? L(`خصم ${r.value / 100}٪`, `${r.value / 100}% off`) : r.kind === "amount" ? L(`خصم ${formatMoney(r.value, { lang })}`, `${formatMoney(r.value, { lang })} off`) : L("صنف هدية", "Free item");
  const nameOf = (id: string | null | undefined) => rewards.find((r) => r.id === id) ?? card.program.rewards.find((r) => r.id === id);
  const buy = async (id: string) => {
    setErr(null);
    setBusy(id);
    try {
      const r = await api.rewardCode(slug, card.customer.phone, proof, id);
      setCodes(r.codes);
      setPts(r.points);
      setMade(r.code);
    } catch (e) {
      const c = e instanceof PromoError ? e.code : "";
      setErr(c === "not_ready" ? L("الخدمة دي هتشتغل خلال ساعات، جرّب بعدين", "This goes live within hours, try again later")
        : c.includes("insufficient") ? L("نقاطك مش كفاية", "Not enough points")
        : c.includes("bad_proof") ? L("سجّل خروج وادخل تاني برقم آخر طلب", "Sign out and in again with your last order number")
        : c.includes("loyalty_off") ? L("نادي الولاء متوقف دلوقتي", "The loyalty club is paused")
        : c.includes("unknown_reward") ? L("الكوبون ده مش متاح دلوقتي", "This coupon isn't available now")
        : L("حصلت مشكلة، جرّب تاني", "Something went wrong, try again"));
    } finally {
      setBusy("");
    }
  };
  const copy = async (code: string) => { try { await navigator.clipboard.writeText(code); setCopied(code); setTimeout(() => setCopied(""), 1500); } catch { /* the code is on screen */ } };
  return (
    <section className="grid gap-3 rounded-[22px] border border-line bg-surface p-4">
      <p className="inline-flex items-center gap-2 font-bold"><Ticket className="size-5 text-brass-text" />{L("اشتري كوبون بنقاطك", "Buy a coupon with points")}<span className="num ms-auto text-[13px] font-semibold text-muted">{L(`عندك ${pts} نقطة`, `You have ${pts} pts`)}</span></p>
      <p className="text-[13px] text-muted">{L("الكوبون لمرة واحدة وصالح ٩٠ يوم: اكتبه في خانة الكوبون وانت بتطلب، أو ورّيه للكاشير أو الويتر.", "One use, valid 90 days: enter it at checkout or show it to the cashier or waiter.")}</p>
      {gift ? <p className="flex items-center gap-2 rounded-2xl bg-ok-soft px-3 py-2.5 text-[14px] font-bold text-ok"><Gift className="size-5" />{L("كل سنة وانت طيب! هديتك وصلت تحت في كوبوناتك", "Happy birthday! Your gift is below in your coupons")}</p> : null}
      {proof ? (
        <ul className="grid gap-2">
          {rewards.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface-2 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{lang === "en" ? r.name.en || r.name.ar : r.name.ar}</span>
                <span className="block text-[12.5px] text-muted">{what(r)} · <span className="num">{r.cost}</span> {L("نقطة", "pts")}</span>
              </span>
              <Button size="sm" onClick={() => void buy(r.id)} loading={busy === r.id} disabled={!!busy || pts < r.cost}>{pts < r.cost ? L(`ناقصك ${r.cost - pts}`, `${r.cost - pts} short`) : L("اشتري", "Buy")}</Button>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-xl bg-surface-2 px-3 py-2 text-[13px]">{L("سجّل خروج وادخل تاني برقم آخر طلب عشان تقدر تشتري كوبون.", "Sign out and in again with your last order number to buy a coupon.")}</p>}
      {err ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-[13px] font-semibold text-danger" role="alert">{err}</p> : null}
      {codes.length ? (
        <>
          <p className="text-[13px] font-semibold text-ink-2">{L("كوبوناتك", "Your coupons")}</p>
          <ul className="grid gap-2">
            {codes.map((c) => {
              const rw = nameOf(c.rewardId);
              return (
                <li key={c.code} className={`flex items-center gap-3 rounded-2xl border border-dashed px-3 py-2.5 ${c.code === made ? "border-ok bg-ok-soft" : "border-brass bg-brass-soft"}`}>
                  <span className="min-w-0 flex-1">
                    <span className="num block text-[17px] font-black tracking-wider" dir="ltr">{c.code}</span>
                    <span className="block text-[12px] text-muted">{rw ? what(rw) : formatMoney(c.value, { lang })}{c.expiresAt ? ` · ${L("لحد", "until")} ${dayLabel(c.expiresAt, lang)}` : ""}</span>
                  </span>
                  <Button size="sm" variant="secondary" icon={copied === c.code ? <Check /> : <Copy />} onClick={() => void copy(c.code)}>{copied === c.code ? L("اتنسخ", "Copied") : L("انسخ", "Copy")}</Button>
                </li>
              );
            })}
          </ul>
          <Link to={`${guestBase()}r/${slug}`} className="inline-flex h-11 items-center justify-center rounded-2xl bg-brass px-4 font-bold text-brass-ink">{L("اطلب دلوقتي واكتب الكود", "Order now and enter the code")}</Link>
        </>
      ) : null}
    </section>
  );
}

/** «حوّل نقاطك لبروموكود» (Saqr 2026-12-19): مفيش دفع بالنقاط؛ الكود بيتكتب في خانة الكوبون وقت الطلب أونلاين أو عند الكاشير */
function PointsToCode({ card, slug, api, proof }: { card: LoyaltyCard; slug: string; api: PromoPublic; proof: string }) {
  const { L, lang } = useT();
  const min = Math.max(1, card.program.minRedeem || 1);
  const [pts, setPts] = useState(card.points);
  const [n, setN] = useState(String(Math.max(min, card.points)));
  const [codes, setCodes] = useState<PointsCodes["codes"]>([]);
  const [made, setMade] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  useEffect(() => {
    if (!proof) return;
    api.pointsCode(slug, card.customer.phone, proof, 0).then((r) => { setCodes(r.codes); setPts(r.points); }, () => undefined);
  }, [api, slug, card.customer.phone, proof]);
  const want = Math.floor(Number(n) || 0);
  const value = want * card.program.pointValue;
  const go = async () => {
    setErr(null);
    if (want < min) return setErr(L(`أقل عدد ${min} نقطة`, `At least ${min} points`));
    if (want > pts) return setErr(L("نقاطك مش كفاية", "Not enough points"));
    setBusy(true);
    try {
      const r = await api.pointsCode(slug, card.customer.phone, proof, want);
      setCodes(r.codes);
      setPts(r.points);
      setMade(r.code);
      setN(String(Math.max(min, r.points)));
    } catch (e) {
      const c = e instanceof PromoError ? e.code : "";
      setErr(c === "not_ready" ? L("الخدمة دي هتشتغل خلال ساعات، جرّب بعدين", "This goes live within hours, try again later")
        : c.includes("below_min") ? L(`أقل عدد ${min} نقطة`, `At least ${min} points`)
        : c.includes("insufficient") ? L("نقاطك مش كفاية", "Not enough points")
        : c.includes("bad_proof") ? L("سجّل خروج وادخل تاني برقم آخر طلب", "Sign out and in again with your last order number")
        : c.includes("loyalty_off") ? L("نادي الولاء متوقف دلوقتي", "The loyalty club is paused")
        : L("حصلت مشكلة، جرّب تاني", "Something went wrong, try again"));
    } finally {
      setBusy(false);
    }
  };
  const copy = async (code: string) => { try { await navigator.clipboard.writeText(code); setCopied(code); setTimeout(() => setCopied(""), 1500); } catch { /* the code is on screen */ } };
  const orderLink = `${guestBase()}r/${slug}`;
  return (
    <section className="grid gap-3 rounded-[22px] border border-line bg-surface p-4">
      <p className="inline-flex items-center gap-2 font-bold"><Ticket className="size-5 text-brass-text" />{L("حوّل نقاطك لبروموكود", "Turn points into a promo code")}</p>
      <p className="text-[13px] text-muted">{L("اختار عدد النقاط، هتاخد كود خصم بقيمتها تكتبه في خانة الكوبون وانت بتطلب. الكود لمرة واحدة وصالح ٩٠ يوم.", "Pick how many points; you get a discount code worth them to enter in the coupon box. One use, valid 90 days.")}</p>
      {proof ? (
        <>
          <div className="flex items-end gap-2">
            <Input label={L(`عدد النقاط (عندك ${pts})`, `Points (you have ${pts})`)} inputMode="numeric" dir="ltr" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, "").slice(0, 7))} className="flex-1" />
            <Button onClick={go} loading={busy} disabled={pts < min}>{L("اعمل الكود", "Get code")}</Button>
          </div>
          <p className="text-[13px]">{L("قيمة الكود:", "Code value:")} <b className="num">{formatMoney(Math.max(0, value), { lang })}</b>{pts < min ? <span className="text-muted"> · {L(`محتاج ${min} نقطة على الأقل`, `needs at least ${min} points`)}</span> : null}</p>
          {err ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-[13px] font-semibold text-danger" role="alert">{err}</p> : null}
        </>
      ) : <p className="rounded-xl bg-surface-2 px-3 py-2 text-[13px]">{L("سجّل خروج وادخل تاني برقم آخر طلب عشان تقدر تعمل كود.", "Sign out and in again with your last order number to make a code.")}</p>}
      {codes.length ? (
        <ul className="grid gap-2">
          {codes.map((c) => (
            <li key={c.code} className={`flex items-center gap-3 rounded-2xl border border-dashed px-3 py-2.5 ${c.code === made ? "border-ok bg-ok-soft" : "border-brass bg-brass-soft"}`}>
              <span className="min-w-0 flex-1">
                <span className="num block text-[17px] font-black tracking-wider" dir="ltr">{c.code}</span>
                <span className="block text-[12px] text-muted">{formatMoney(c.value, { lang })} · {c.points} {L("نقطة", "pts")}{c.expiresAt ? ` · ${L("لحد", "until")} ${dayLabel(c.expiresAt, lang)}` : ""}</span>
              </span>
              <Button size="sm" variant="secondary" icon={copied === c.code ? <Check /> : <Copy />} onClick={() => void copy(c.code)}>{copied === c.code ? L("اتنسخ", "Copied") : L("انسخ", "Copy")}</Button>
            </li>
          ))}
        </ul>
      ) : null}
      {codes.length ? <Link to={orderLink} className="inline-flex h-11 items-center justify-center rounded-2xl bg-brass px-4 font-bold text-brass-ink">{L("اطلب دلوقتي واكتب الكود", "Order now and enter the code")}</Link> : null}
    </section>
  );
}
