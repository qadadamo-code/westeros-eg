/**
 * «اصطاد المكونات» (Saqr 2026-12-15 19:11): اللاعب بيحرّك العيش بصباعه ويصطاد المكونات اللي بتنزل، فبتتبني البرجر.
 * المكونات العادية بتزوّد النقاط، والنار بتحرق البرجر وبتنقّص النقاط وبتاخد قلب. اللعبة بتصعب مع الوقت (أسرع وأكتر)،
 * وبتخلص لما القلوب الـ3 تخلص. Canvas, no assets.
 */
import { useRef, useState } from "react";
import { EMOJI_FONT, GOLD, drawLogo, roundRect, toVirtual, useLogo, useLoop, type Draw } from "./games/canvas";

const W = 360, H = 520;
type Drop = { x: number; y: number; v: number; e: string; pts: number; fire?: boolean; spin: number };
const GOOD = ["🍅", "🥬", "🧀", "🥩", "🧅", "🥒"];
const LAYER: Record<string, string> = { "🍅": "#e74c3c", "🥬": "#5cb85c", "🧀": "#f4d03f", "🥩": "#6b3a1e", "🧅": "#d9b8e8", "🥒": "#7fb069", "🍔": "#6b3a1e" };

export function CatchGame({ onEnd, logo: logoSrc }: { onEnd: (score: number) => void; logo?: string | null }) {
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1 });
  const s = useRef({ x: W / 2, drops: [] as Drop[], score: 0, lives: 3, spawn: 0, burnt: 0, stack: [] as string[], pops: [] as { x: number; y: number; t: string; a: number; bad: boolean }[], over: false, overAt: 0, shake: 0 });
  const frame = useRef<Draw>(() => undefined);
  const logo = useLogo(logoSrc);
  frame.current = (ctx, dt, t) => {
    const g = s.current;
    const level = 1 + Math.floor(t / 12);
    // الخلفية: مطبخ دافي
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#2b1d08");
    bg.addColorStop(1, "#0d0a05");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(212,180,106,0.06)";
    for (let i = 0; i < 9; i++) ctx.fillRect(i * 44 - ((t * 8) % 44), 0, 2, H);
    // لوحة على حيطة المطبخ فيها لوجو النشاط (أي لوجو بيتظبط جواها من غير قص)
    roundRect(ctx, W / 2 - 115, H * 0.4 - 95, 230, 190, 22);
    ctx.strokeStyle = "rgba(212,180,106,0.08)";
    ctx.lineWidth = 2;
    ctx.stroke();
    drawLogo(ctx, logo.current, W / 2, H * 0.4, 190, 160, 0.09 + Math.sin(t * 0.8) * 0.02);

    if (!g.over) {
      g.spawn -= dt;
      if (g.spawn <= 0) {
        g.spawn = Math.max(0.28, 0.85 - t * 0.012);
        const r = Math.random();
        const fireChance = Math.min(0.32, 0.12 + t * 0.004);
        const d: Drop = r < fireChance ? { e: "🔥", pts: -20, fire: true } as Drop : r < fireChance + 0.08 ? { e: "🍔", pts: 30 } as Drop : { e: GOOD[Math.floor(Math.random() * GOOD.length)], pts: 10 } as Drop;
        d.x = 24 + Math.random() * (W - 48);
        d.y = -20;
        d.v = 120 + Math.random() * 60 + t * 3.2;
        d.spin = (Math.random() - 0.5) * 3;
        g.drops.push(d);
      }
    }
    const bunY = H - 58;
    const kept: Drop[] = [];
    for (const d of g.drops) {
      d.y += d.v * dt;
      if (!g.over && d.y > bunY - 26 && d.y < bunY + 10 && Math.abs(d.x - g.x) < 46) {
        g.score = Math.max(0, g.score + d.pts);
        g.pops.push({ x: d.x, y: bunY - 40, t: d.pts > 0 ? `+${d.pts}` : `${d.pts}`, a: 1, bad: !!d.fire });
        if (d.fire) {
          g.burnt = 1.2;
          g.shake = 0.4;
          g.lives -= 1;
          g.stack = g.stack.slice(0, Math.max(0, g.stack.length - 2));
          navigator.vibrate?.([60, 40, 60]);
          if (g.lives <= 0) (g.over = true), (g.overAt = t);
        } else g.stack = [...g.stack, d.e].slice(-7);
        setHud({ score: g.score, lives: g.lives, level });
        continue;
      }
      if (d.y < H + 30) kept.push(d);
    }
    g.drops = kept;

    ctx.save();
    if (g.shake > 0) (g.shake -= dt), ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 6);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff";
    for (const d of g.drops) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(Math.sin(t * d.spin) * 0.4);
      if (d.fire) {
        ctx.shadowColor = "#ff6a00";
        ctx.shadowBlur = 18;
      }
      ctx.font = `${d.e === "🍔" ? 36 : 32}px ${EMOJI_FONT}`;
      ctx.fillText(d.e, 0, 0);
      ctx.restore();
    }

    // العيش والمكونات اللي اتصطادت فوقه
    const burnt = g.burnt > 0;
    if (burnt) g.burnt -= dt;
    const bx = g.x;
    ctx.fillStyle = burnt ? "#2a1a10" : "#d99a3c";
    roundRect(ctx, bx - 48, bunY, 96, 20, 10);
    ctx.fill();
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 2;
    ctx.stroke();
    g.stack.forEach((e, i) => {
      ctx.fillStyle = LAYER[e] ?? GOLD;
      roundRect(ctx, bx - 44 + (i % 2) * 2, bunY - 8 - i * 7, 88, 8, 4);
      ctx.fill();
    });
    if (burnt) {
      ctx.fillStyle = "#fff";
      ctx.font = `30px ${EMOJI_FONT}`;
      ctx.fillText("💨", bx - 30, bunY - 30 - (1.2 - g.burnt) * 30);
      ctx.fillText("💨", bx + 28, bunY - 40 - (1.2 - g.burnt) * 26);
      ctx.fillStyle = "#ff7a45";
      ctx.font = "900 22px sans-serif";
      ctx.fillText("البرجر اتحرق!", W / 2, H / 2 - 40);
    }
    ctx.restore();

    for (const p of g.pops) {
      p.y -= 50 * dt;
      p.a -= dt * 1.4;
      ctx.globalAlpha = Math.max(0, p.a);
      ctx.fillStyle = p.bad ? "#ff6b6b" : GOLD;
      ctx.font = "900 22px sans-serif";
      ctx.fillText(p.t, p.x, p.y);
    }
    ctx.globalAlpha = 1;
    g.pops = g.pops.filter((p) => p.a > 0);

    if (g.over) {
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#fff";
      ctx.font = "900 28px sans-serif";
      ctx.fillText("خلصت القلوب 🔥", W / 2, H / 2 - 10);
      if (t - g.overAt > 1.2) {
        onEnd(g.score);
        return false;
      }
    }
  };
  const ref = useLoop(W, H, frame);
  const move = (e: React.PointerEvent) => {
    if (!ref.current) return;
    s.current.x = Math.max(48, Math.min(W - 48, toVirtual(ref.current, W, H, e.clientX, e.clientY).x));
  };
  return (
    <div className="grid gap-2">
      <Hud score={hud.score} right={<span>{"❤️".repeat(Math.max(0, hud.lives))}{"🖤".repeat(Math.max(0, 3 - hud.lives))}</span>} />
      <canvas ref={ref} onPointerDown={move} onPointerMove={move} className="aspect-[360/520] w-full touch-none select-none rounded-2xl border border-white/10" />
      <p className="text-center text-[12.5px] text-white/55">حرّك العيش بصباعك: كل مكون +10، البرجر 🍔 +30، والنار 🔥 بتحرق البرجر −20</p>
    </div>
  );
}

export function Hud({ score, right }: { score: number; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between text-[15px] font-bold">
      <span className="text-[#d4b46a]">النقاط: <span className="num">{score}</span></span>
      <span>{right}</span>
    </div>
  );
}
