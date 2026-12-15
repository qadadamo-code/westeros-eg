/** /play: صفحة تجربة الألعاب التلاتة قبل ربطها بالسيستم (Saqr 2026-12-15 19:11). مفتوحة من غير دخول. */
import { useEffect, useState } from "react";
import { GAMES, GameView, type GameKind } from "./index";

const BEST = "westeros.play.best";
const readBest = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(BEST) || "{}"); } catch { return {}; } };

export default function GamesPage() {
  const [kind, setKind] = useState<GameKind | null>(null);
  const [round, setRound] = useState(0);
  const [last, setLast] = useState<number | null>(null);
  const [best, setBest] = useState(readBest);
  useEffect(() => { document.title = "ألعاب وستروس"; }, []);
  const end = (k: GameKind, score: number) => {
    setLast(score);
    setRound((r) => r + 1);
    const b = { ...readBest(), [k]: Math.max(readBest()[k] ?? 0, score) };
    try { localStorage.setItem(BEST, JSON.stringify(b)); } catch { /* private */ }
    setBest(b);
  };
  const g = GAMES.find((x) => x.id === kind);
  return (
    <div dir="rtl" className="min-h-dvh bg-[#0b0b0c] px-4 pb-10 pt-6 font-sans text-white">
      <div className="mx-auto grid max-w-md gap-4">
        <header className="text-center">
          <h1 className="text-[22px] font-black text-[#d4b46a]">ألعاب وقت الانتظار</h1>
          <p className="text-[13px] text-white/55">نسخة تجربة، لسه مش مربوطة بالسيستم</p>
        </header>
        {!g ? (
          <div className="grid gap-3">
            {GAMES.map((x) => (
              <button key={x.id} type="button" onClick={() => (setKind(x.id), setLast(null))} className="flex items-center gap-4 rounded-3xl border border-white/10 bg-white/[0.04] p-4 text-start active:scale-[0.99]">
                <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-[#d4b46a]/15 text-[36px]">{x.icon}</span>
                <span className="grid gap-0.5">
                  <span className="text-[18px] font-black">{x.name}</span>
                  <span className="text-[13px] text-white/60">{x.about}</span>
                  {best[x.id] ? <span className="text-[12.5px] text-[#d4b46a]">أحسن سكور ليك: <span className="num">{best[x.id]}</span></span> : null}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="grid gap-3">
            <div className="flex items-center justify-between">
              <button type="button" onClick={() => setKind(null)} className="rounded-xl border border-white/15 px-3 py-1.5 text-[14px]">→ الألعاب</button>
              <span className="text-[16px] font-black">{g.icon} {g.name}</span>
            </div>
            {last == null ? (
              <GameView key={round} kind={g.id} onEnd={(s) => end(g.id, s)} />
            ) : (
              <div className="grid gap-3 rounded-3xl border border-white/10 bg-white/[0.04] p-6 text-center">
                <span className="text-[15px] text-white/70">النتيجة</span>
                <span className="num text-[56px] font-black leading-none text-[#d4b46a]">{last}</span>
                <span className="text-[13px] text-white/55">أحسن سكور ليك: <span className="num">{best[g.id] ?? last}</span></span>
                <button type="button" onClick={() => setLast(null)} className="h-12 rounded-xl bg-[#d4b46a] text-[17px] font-black text-black">العب تاني</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
