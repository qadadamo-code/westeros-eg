/**
 * لعبة «اجمع المكونات» على شاشة استلام الزبون (Saqr 2026-12-15 17:45): 30 ثانية، المكونات بتنزل والزبون بيحرّك
 * السلة بصباعه. كل مكون +10، البرجر الذهبي +30، والقنبلة −20. Pure DOM + requestAnimationFrame, no assets.
 */
import { useEffect, useRef, useState } from "react";

type Drop = { id: number; x: number; y: number; v: number; e: string; pts: number };
const GOOD = ["🍅", "🥬", "🧀", "🥩", "🧅", "🥒"];
const ROUND = 30;

export function CatchGame({ onEnd }: { onEnd: (score: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const drops = useRef<Drop[]>([]);
  const basket = useRef(50);
  const score = useRef(0);
  const [, tick] = useState(0);
  const [left, setLeft] = useState(ROUND);
  const [pop, setPop] = useState<{ id: number; x: number; t: string } | null>(null);
  const ended = useRef(false);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let spawn = 0;
    let n = 0;
    const t0 = last;
    const step = (now: number) => {
      const dt = Math.min(50, now - last) / 1000;
      last = now;
      const el = (now - t0) / 1000;
      const remain = Math.max(0, ROUND - Math.floor(el));
      setLeft(remain);
      if (el >= ROUND) {
        if (!ended.current) (ended.current = true), onEnd(score.current);
        return;
      }
      // faster as the round goes on
      spawn -= dt;
      if (spawn <= 0) {
        spawn = Math.max(0.35, 0.9 - el * 0.018);
        const r = Math.random();
        const [e, pts] = r < 0.1 ? ["🍔", 30] : r < 0.22 ? ["💣", -20] : [GOOD[Math.floor(Math.random() * GOOD.length)], 10];
        drops.current.push({ id: ++n, x: 6 + Math.random() * 88, y: -8, v: 28 + Math.random() * 18 + el * 0.9, e, pts });
      }
      const kept: Drop[] = [];
      for (const d of drops.current) {
        d.y += d.v * dt;
        if (d.y >= 82 && d.y <= 94 && Math.abs(d.x - basket.current) < 11) {
          score.current = Math.max(0, score.current + d.pts);
          setPop({ id: d.id, x: d.x, t: d.pts > 0 ? `+${d.pts}` : `${d.pts}` });
          if (d.pts < 0) navigator.vibrate?.(80);
          continue;
        }
        if (d.y < 105) kept.push(d);
      }
      drops.current = kept;
      tick((x) => x + 1);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const move = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    basket.current = Math.max(8, Math.min(92, ((clientX - r.left) / r.width) * 100));
  };

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between text-[14px] font-bold">
        <span className="text-[#d4b46a]">النقاط: <span className="num">{score.current}</span></span>
        <span className="num text-white/70">{left} ث</span>
      </div>
      <div
        ref={box}
        onPointerDown={(e) => move(e.clientX)}
        onPointerMove={(e) => move(e.clientX)}
        className="relative h-[340px] touch-none select-none overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-[#1a1407] to-[#0b0b0c]"
        dir="ltr"
      >
        {drops.current.map((d) => (
          <span key={d.id} className="pointer-events-none absolute -translate-x-1/2 text-[30px] leading-none" style={{ left: `${d.x}%`, top: `${d.y}%` }}>{d.e}</span>
        ))}
        {pop ? <span key={pop.id} className="pointer-events-none absolute top-[70%] -translate-x-1/2 animate-[fadeUp_0.7s_ease-out_forwards] text-[18px] font-black text-[#d4b46a]" style={{ left: `${pop.x}%` }}>{pop.t}</span> : null}
        <span className="pointer-events-none absolute bottom-[4%] -translate-x-1/2 text-[44px] leading-none" style={{ left: `${basket.current}%` }}>🧺</span>
      </div>
      <p className="text-center text-[12.5px] text-white/55">حرّك السلة بصباعك: كل مكون +10، البرجر الذهبي 🍔 +30، والقنبلة 💣 −20</p>
      <style>{"@keyframes fadeUp{from{opacity:1;transform:translate(-50%,0)}to{opacity:0;transform:translate(-50%,-40px)}}"}</style>
    </div>
  );
}
