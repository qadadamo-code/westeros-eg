/**
 * «البرجر الطاير» (Saqr 2026-12-15 19:11): برجر بجناحات بيرفرف بلمسة، وإيدين ناس جعانة طالعة من فوق وتحت بتحاول تمسكه
 * (الصوابع بتقفل وتفتح). النقاط بتزيد مع الوقت وكل ما يعدّي إيدين، والسرعة بتزيد والفتحة بتضيق. لو إيد مسكته خسر.
 */
import { useRef, useState } from "react";
import { GOLD, drawLogo, roundRect, useLogo, useLoop, type Draw } from "./canvas";
import { Hud } from "../CatchGame";

const W = 360, H = 560;
type Pair = { x: number; gap: number; size: number; passed: boolean; skin: string; sleeve: string };
const SKINS = ["#e0a77a", "#c68642", "#f1c27d", "#8d5524"];
const SLEEVES = ["#3b6fd8", "#d8463b", "#2e9e6a", "#8a4fd8", "#e0a030"];

export function FlappyBurger({ onEnd, logo: logoSrc }: { onEnd: (score: number) => void; logo?: string | null }) {
  const [hud, setHud] = useState({ score: 0, level: 1 });
  const s = useRef({ y: H / 2, v: 0, started: false, pairs: [] as Pair[], next: 0, score: 0, time: 0, over: false, overAt: 0, flapT: 0, stars: Array.from({ length: 28 }, () => ({ x: Math.random() * W, y: Math.random() * H * 0.7, r: Math.random() * 1.6 + 0.4 })) });
  const frame = useRef<Draw>(() => undefined);
  const logo = useLogo(logoSrc);
  frame.current = (ctx, dt, t) => {
    const g = s.current;
    const speed = 150 + Math.min(170, g.time * 4.5);
    const level = 1 + Math.floor(g.time / 15);
    if (g.started && !g.over) {
      g.time += dt;
      g.v += 900 * dt;
      g.y += g.v * dt;
      g.next -= dt * speed;
      if (g.next <= 0) {
        const size = Math.max(132, 190 - g.time * 1.6);
        g.pairs.push({ x: W + 40, gap: 110 + Math.random() * (H - 260), size, passed: false, skin: SKINS[Math.floor(Math.random() * SKINS.length)], sleeve: SLEEVES[Math.floor(Math.random() * SLEEVES.length)] });
        g.next = Math.max(190, 260 - g.time * 2);
      }
      for (const p of g.pairs) {
        p.x -= speed * dt;
        if (!p.passed && p.x + 30 < 90) (p.passed = true), (g.score += 1);
      }
      g.pairs = g.pairs.filter((p) => p.x > -80);
      // النقاط مع الوقت كمان
      const timePts = Math.floor(g.time / 3);
      const total = g.score * 2 + timePts;
      if (total !== hud.score || level !== hud.level) setHud({ score: total, level });
      // collision
      const bx = 90, by = g.y, br = 20;
      const hit = by < 10 || by > H - 40 || g.pairs.some((p) => bx + br > p.x - 30 && bx - br < p.x + 30 && (by - br < p.gap - p.size / 2 || by + br > p.gap + p.size / 2));
      if (hit) (g.over = true), (g.overAt = t), navigator.vibrate?.([70, 40, 120]);
    }

    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#14203d");
    sky.addColorStop(1, "#2b1d08");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    for (const st of g.stars) {
      ctx.globalAlpha = 0.4 + Math.sin(t * 2 + st.x) * 0.3;
      ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // القمر = لوجو المطعم، باهت وبيتحرك ببطء
    {
      const my = 125 + Math.sin(t * 0.3) * 4;
      const glow = ctx.createRadialGradient(W - 78, my, 20, W - 78, my, 62);
      glow.addColorStop(0, "rgba(255,236,190,0.13)");
      glow.addColorStop(1, "rgba(255,236,190,0)");
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(W - 78, my, 62, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,236,190,0.07)";
      ctx.beginPath(); ctx.arc(W - 78, my, 46, 0, Math.PI * 2); ctx.fill();
      drawLogo(ctx, logo.current, W - 78, my, 70, 70, 0.32);
    }
    // city silhouette scrolling
    ctx.fillStyle = "#0b0f1d";
    const off = (g.time * 30) % 60;
    for (let i = -1; i < 8; i++) { const h = 40 + ((i * 37) % 50); ctx.fillRect(i * 60 - off, H - 40 - h, 50, h); }
    ctx.fillStyle = "#3a2a10";
    ctx.fillRect(0, H - 40, W, 40);
    ctx.fillStyle = GOLD;
    for (let i = 0; i < 12; i++) ctx.fillRect(((i * 40 - g.time * speed) % (W + 40) + W + 40) % (W + 40) - 20, H - 40, 20, 4);

    for (const p of g.pairs) {
      const grab = (Math.sin(t * 6 + p.x * 0.05) + 1) / 2;
      drawArm(ctx, p.x, p.gap - p.size / 2, true, p, grab);
      drawArm(ctx, p.x, p.gap + p.size / 2, false, p, grab);
    }
    g.flapT = Math.max(0, g.flapT - dt);
    drawBurger(ctx, 90, g.started ? g.y : H / 2 + Math.sin(t * 3) * 8, Math.max(-0.5, Math.min(1, g.v / 600)), g.flapT, t, g.over);

    ctx.textAlign = "center";
    if (!g.started) {
      ctx.fillStyle = "#fff";
      ctx.font = "900 22px sans-serif";
      ctx.fillText("👆 دوس عشان يرفرف", W / 2, H / 2 + 90);
    }
    if (g.over) {
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#fff";
      ctx.font = "900 26px sans-serif";
      ctx.fillText("اتمسك! 😱", W / 2, H / 2 - 10);
      ctx.fillStyle = GOLD;
      ctx.font = "16px sans-serif";
      ctx.fillText("واحد جعان خد قضمة", W / 2, H / 2 + 20);
      if (t - g.overAt > 1.4) {
        onEnd(g.score * 2 + Math.floor(g.time / 3));
        return false;
      }
    }
  };
  const ref = useLoop(W, H, frame);
  const flap = () => {
    const g = s.current;
    if (g.over) return;
    g.started = true;
    g.v = -300;
    g.flapT = 0.2;
  };
  return (
    <div className="grid gap-2" tabIndex={0} onKeyDown={(e) => (e.key === " " || e.key === "ArrowUp") && (e.preventDefault(), flap())}>
      <Hud score={hud.score} right={<span className="text-white/70">⚡ سرعة {hud.level}</span>} />
      <canvas ref={ref} onPointerDown={(e) => (e.preventDefault(), flap())} className="aspect-[360/560] w-full touch-none select-none rounded-2xl border border-white/10" />
      <p className="text-center text-[12.5px] text-white/55">دوس عشان البرجر يرفرف ويهرب من الإيدين. كل ما تكمّل السرعة بتزيد والفتحة بتضيق</p>
    </div>
  );
}

function drawArm(ctx: CanvasRenderingContext2D, x: number, edge: number, top: boolean, p: Pair, grab: number) {
  const dir = top ? 1 : -1;
  const len = top ? edge : H - 40 - edge;
  const base = top ? 0 : H - 40;
  // sleeve
  ctx.fillStyle = p.sleeve;
  const sleeveLen = Math.max(0, len - 60);
  ctx.fillRect(x - 26, top ? base : base - sleeveLen, 52, sleeveLen);
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fillRect(x + 12, top ? base : base - sleeveLen, 14, sleeveLen);
  // forearm
  ctx.fillStyle = p.skin;
  ctx.strokeStyle = "#2b1a0b";
  ctx.lineWidth = 2;
  const fy = top ? sleeveLen : base - len + 30;
  roundRect(ctx, x - 20, top ? fy - 4 : fy, 40, 34, 10);
  ctx.fill(); ctx.stroke();
  // palm + fingers reaching to the gap
  const palmY = edge - dir * 22;
  roundRect(ctx, x - 24, palmY - 14, 48, 28, 12);
  ctx.fill(); ctx.stroke();
  const curl = grab * 8;
  for (let i = 0; i < 4; i++) {
    const fx = x - 18 + i * 12;
    const fl = 16 + (i === 1 || i === 2 ? 4 : 0) - curl;
    roundRect(ctx, fx - 5, top ? palmY + 8 : palmY - 8 - fl, 10, fl, 5);
    ctx.fill(); ctx.stroke();
  }
  // thumb
  ctx.beginPath();
  ctx.ellipse(x + 26, palmY + dir * 2, 6, 11, dir * (0.6 + grab * 0.4), 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
}

function drawBurger(ctx: CanvasRenderingContext2D, x: number, y: number, tilt: number, flap: number, t: number, hurt: boolean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt * 0.6);
  // wings
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#2b1a0b";
  ctx.lineWidth = 1.5;
  const wing = flap > 0 ? -0.9 : Math.sin(t * 10) * 0.3;
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(s * 14, -6);
    ctx.rotate(s * (0.4 + wing));
    ctx.beginPath();
    ctx.ellipse(s * 12, -6, 13, 7, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  // top bun
  const bun = ctx.createLinearGradient(0, -24, 0, 0);
  bun.addColorStop(0, "#f0b45a");
  bun.addColorStop(1, "#c9822e");
  ctx.fillStyle = bun;
  ctx.beginPath();
  ctx.moveTo(-24, -2);
  ctx.quadraticCurveTo(-24, -26, 0, -26);
  ctx.quadraticCurveTo(24, -26, 24, -2);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#fff6dc";
  for (const [sx, sy] of [[-10, -17], [2, -21], [12, -14], [-3, -11]]) { ctx.beginPath(); ctx.ellipse(sx, sy, 2.2, 1.2, 0.4, 0, Math.PI * 2); ctx.fill(); }
  // lettuce wave
  ctx.fillStyle = "#5cb85c";
  ctx.beginPath();
  ctx.moveTo(-26, -2);
  for (let i = 0; i <= 8; i++) ctx.lineTo(-26 + i * 6.5, i % 2 ? 4 : 0);
  ctx.lineTo(26, 0);
  ctx.closePath();
  ctx.fill();
  // cheese
  ctx.fillStyle = "#f4d03f";
  ctx.beginPath(); ctx.moveTo(-22, 2); ctx.lineTo(22, 2); ctx.lineTo(16, 9); ctx.lineTo(10, 5); ctx.lineTo(-22, 6); ctx.closePath(); ctx.fill();
  // patty
  ctx.fillStyle = "#6b3a1e";
  roundRect(ctx, -23, 5, 46, 9, 4);
  ctx.fill();
  // bottom bun
  ctx.fillStyle = "#d9963c";
  roundRect(ctx, -22, 13, 44, 9, 4);
  ctx.fill(); ctx.stroke();
  // face
  for (const s of [-1, 1]) {
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(s * 8, -12, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#111";
    if (hurt) { ctx.font = "bold 8px sans-serif"; ctx.textAlign = "center"; ctx.fillText("x", s * 8, -9.5); }
    else { ctx.beginPath(); ctx.arc(s * 8 + 1.5, -12 + Math.max(-1, Math.min(2, tilt * 3)), 2.4, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
}
