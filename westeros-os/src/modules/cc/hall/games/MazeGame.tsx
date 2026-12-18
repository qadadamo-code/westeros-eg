/**
 * «الأكيل الهربان» (Saqr 2026-12-15 19:11): متاهة من فوق، شخصية كرتونية بتاكل بروكلي وبرجر. البروكلي (كان بطاطس، Saqr 2026-12-18)
 * بيزود النقط بس ومش بيتخّن، والبرجر بيزود النقط والوزن والحجم وبيبطّأ،
 * والكابتن أبو عضلات بيجري وراها عشان ياخدها الجيم. كل ما المتاهة تخلص بتترص من جديد والكابتن بيسرع. لو مسكها خسرت.
 * الحركة بالسحب على الشاشة أو بالأسهم.
 */
import { useRef, useState } from "react";
import { EMOJI_FONT, GOLD, drawLogo, useLogo, useLoop, type Draw } from "./canvas";
import { Hud } from "../CatchGame";

const MAP = [
  "#############",
  "#o....#....o#",
  "#.##..#..##.#",
  "#...........#",
  "#.##.###.##.#",
  "#....#C#....#",
  "##.#.# #.#.##",
  "#..#.....#..#",
  "#.##.###.##.#",
  "#...........#",
  "#.##.#.#.##.#",
  "#o...#P#...o#",
  "#.##.....##.#",
  "#...........#",
  "#############",
];
const COLS = MAP[0].length, ROWS = MAP.length, T = 27;
const W = COLS * T, H = ROWS * T;
type P = { c: number; r: number };
type Dir = { dc: number; dr: number };
const DIRS: Dir[] = [{ dc: 1, dr: 0 }, { dc: -1, dr: 0 }, { dc: 0, dr: 1 }, { dc: 0, dr: -1 }];
const wall = (c: number, r: number) => MAP[r]?.[c] === "#" || MAP[r]?.[c] === undefined;
const find = (ch: string): P => { for (let r = 0; r < ROWS; r++) { const c = MAP[r].indexOf(ch); if (c >= 0) return { c, r }; } return { c: 1, r: 1 }; };
const freshFood = () => MAP.map((row) => [...row].map((ch) => (ch === "." ? 1 : ch === "o" ? 2 : 0)));

/** next step from a toward b by the shortest path */
function stepToward(a: P, b: P): Dir {
  const key = (c: number, r: number) => r * COLS + c;
  const prev = new Map<number, number>([[key(a.c, a.r), -1]]);
  const q: P[] = [a];
  while (q.length) {
    const p = q.shift()!;
    if (p.c === b.c && p.r === b.r) break;
    for (const d of DIRS) {
      const n = { c: p.c + d.dc, r: p.r + d.dr };
      if (wall(n.c, n.r) || prev.has(key(n.c, n.r))) continue;
      prev.set(key(n.c, n.r), key(p.c, p.r));
      q.push(n);
    }
  }
  let k = key(b.c, b.r);
  if (!prev.has(k)) return { dc: 0, dr: 0 };
  const start = key(a.c, a.r);
  while (prev.get(k) !== start && prev.get(k) !== -1 && prev.get(k) !== undefined) k = prev.get(k)!;
  return { dc: (k % COLS) - a.c, dr: Math.floor(k / COLS) - a.r };
}

type Mover = { from: P; to: P; f: number; dir: Dir };
const mover = (p: P): Mover => ({ from: p, to: p, f: 1, dir: { dc: 0, dr: 0 } });
const pos = (m: Mover) => ({ x: (m.from.c + (m.to.c - m.from.c) * m.f + 0.5) * T, y: (m.from.r + (m.to.r - m.from.r) * m.f + 0.5) * T });

const FRIES_BACK = 7; // ثواني لحد ما البروكلي يرجع

export function MazeGame({ onEnd, logo: logoSrc }: { onEnd: (score: number) => void; logo?: string | null }) {
  const [hud, setHud] = useState({ score: 0, round: 1, size: 0 });
  const s = useRef({ me: mover(find("P")), coach: mover(find("C")), want: { dc: 0, dr: -1 } as Dir, food: freshFood(), score: 0, size: 0, round: 1, over: false, overAt: 0, chomp: 0, coachWait: 2.2, back: [] as { c: number; r: number; at: number }[] });
  const frame = useRef<Draw>(() => undefined);
  const logo = useLogo(logoSrc);
  frame.current = (ctx, dt, t) => {
    const g = s.current;
    // ── الحركة
    if (!g.over) {
      const mySpeed = Math.max(2.6, 5.2 - g.size * 0.22);
      advance(g.me, mySpeed * dt, (at) => {
        const w = g.want;
        if ((w.dc || w.dr) && !wall(at.c + w.dc, at.r + w.dr)) return w;
        const d = g.me.dir;
        return !wall(at.c + d.dc, at.r + d.dr) ? d : { dc: 0, dr: 0 };
      });
      // الأكل
      const here = g.me.f > 0.5 ? g.me.to : g.me.from;
      const v = g.food[here.r][here.c];
      if (v) {
        g.food[here.r][here.c] = 0;
        if (v === 1) g.back.push({ c: here.c, r: here.r, at: t + FRIES_BACK });
        g.score += v === 2 ? 5 : 1;
        g.size += v === 2 ? 1 : 0; // البروكلي نقط بس، البرجر بيتخّن ويبطّأ
        g.chomp = 0.25;
        if (v === 2) navigator.vibrate?.(30);
        if (!g.food.some((row) => row.some(Boolean))) (g.food = freshFood()), (g.back = []), (g.round += 1), (g.coachWait = 1.2);
        setHud({ score: g.score, round: g.round, size: Math.round(g.size) });
      }
      // البروكلي بيرجع يطلع بعد ثواني (مش تحت اللاعب)
      if (g.back.length && g.back[0].at <= t) {
        const b = g.back[0];
        if (b.c !== here.c || b.r !== here.r) (g.food[b.r][b.c] = 1), g.back.shift();
        else b.at = t + 1;
      }
      g.coachWait -= dt;
      if (g.coachWait <= 0) {
        const coachSpeed = Math.min(5.6, 2.9 + t * 0.035 + (g.round - 1) * 0.35);
        advance(g.coach, coachSpeed * dt, (at) => stepToward(at, g.me.f > 0.5 ? g.me.to : g.me.from));
      }
      const a = pos(g.me), b = pos(g.coach);
      if (Math.hypot(a.x - b.x, a.y - b.y) < T * 0.75) (g.over = true), (g.overAt = t), navigator.vibrate?.([80, 50, 120]);
    }

    // ── الرسم
    ctx.fillStyle = "#0e0a04";
    ctx.fillRect(0, 0, W, H);
    drawLogo(ctx, logo.current, W / 2, H / 2, W * 0.8, H * 0.6, 0.12);
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        if (MAP[r][c] === "#") {
          ctx.fillStyle = "#24190a";
          ctx.fillRect(c * T, r * T, T, T);
          // حواف الحيطة اللي على الممر بس، فالمتاهة تبان خطوط متصلة
          ctx.strokeStyle = GOLD;
          ctx.lineWidth = 2.5;
          ctx.lineCap = "round";
          ctx.beginPath();
          const open = (cc: number, rr: number) => MAP[rr]?.[cc] !== undefined && MAP[rr][cc] !== "#";
          if (open(c, r - 1)) (ctx.moveTo(c * T + 3, r * T + 3), ctx.lineTo(c * T + T - 3, r * T + 3));
          if (open(c, r + 1)) (ctx.moveTo(c * T + 3, r * T + T - 3), ctx.lineTo(c * T + T - 3, r * T + T - 3));
          if (open(c - 1, r)) (ctx.moveTo(c * T + 3, r * T + 3), ctx.lineTo(c * T + 3, r * T + T - 3));
          if (open(c + 1, r)) (ctx.moveTo(c * T + T - 3, r * T + 3), ctx.lineTo(c * T + T - 3, r * T + T - 3));
          ctx.stroke();
          continue;
        }
        const v = g.food[r][c];
        if (!v) continue;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#fff";
        ctx.font = `${v === 2 ? 20 : 12}px ${EMOJI_FONT}`;
        ctx.fillText(v === 2 ? "🍔" : "🥦", (c + 0.5) * T, (r + 0.5) * T + (v === 2 ? Math.sin(t * 4 + c) * 1.5 : 0));
      }
    drawEater(ctx, pos(g.me), g.me.dir, g.size, g.chomp > 0 ? (g.chomp -= dt) : 0, t, g.over);
    drawCoach(ctx, pos(g.coach), t, g.coachWait > 0);
    if (g.over) {
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.font = "900 24px sans-serif";
      ctx.fillText("الكابتن مسكك! 🏋️", W / 2, H / 2 - 8);
      ctx.font = "15px sans-serif";
      ctx.fillStyle = GOLD;
      ctx.fillText("يلا على الجيم… 😂", W / 2, H / 2 + 22);
      if (t - g.overAt > 1.6) {
        onEnd(g.score);
        return false;
      }
    }
  };
  const ref = useLoop(W, H, frame);
  const start = useRef<{ x: number; y: number } | null>(null);
  const turn = (d: Dir) => (s.current.want = d);
  return (
    <div className="grid gap-2" tabIndex={0} onKeyDown={(e) => { const m: Record<string, Dir> = { ArrowRight: DIRS[0], ArrowLeft: DIRS[1], ArrowDown: DIRS[2], ArrowUp: DIRS[3] }; if (m[e.key]) (e.preventDefault(), turn(m[e.key])); }}>
      <Hud score={hud.score} right={<span className="text-white/70">جولة {hud.round} · الحجم {"🍔".repeat(Math.min(5, 1 + Math.floor(hud.size / 2)))}</span>} />
      <canvas
        ref={ref}
        onPointerDown={(e) => (start.current = { x: e.clientX, y: e.clientY })}
        onPointerMove={(e) => {
          const st = start.current;
          if (!st) return;
          const dx = e.clientX - st.x, dy = e.clientY - st.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
          turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? DIRS[0] : DIRS[1]) : dy > 0 ? DIRS[2] : DIRS[3]);
          start.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => (start.current = null)}
        className="w-full touch-none select-none rounded-2xl border border-white/10"
        style={{ aspectRatio: `${W}/${H}` }}
      />
      <div className="mx-auto grid w-44 grid-cols-3 gap-1.5" dir="ltr">
        <span />
        <Pad label="▲" on={() => turn(DIRS[3])} />
        <span />
        <Pad label="◀" on={() => turn(DIRS[1])} />
        <Pad label="▼" on={() => turn(DIRS[2])} />
        <Pad label="▶" on={() => turn(DIRS[0])} />
      </div>
      <p className="text-center text-[12.5px] text-white/55">اسحب بصباعك أو استخدم الأسهم: 🥦 +1 ومش بيتخّنك (بيرجع بعد شوي)، 🍔 +5 بس بيتخّنك وبيبطّأك، والكابتن بيسرع</p>
    </div>
  );
}

function Pad({ label, on }: { label: string; on: () => void }) {
  return <button type="button" onPointerDown={(e) => (e.preventDefault(), on())} className="grid h-12 place-items-center rounded-xl border border-white/15 bg-white/[0.06] text-[18px] text-white active:bg-[#d4b46a] active:text-black">{label}</button>;
}

/** moves tile to tile; `choose` picks the next direction at each tile center */
function advance(m: Mover, dist: number, choose: (at: P) => Dir) {
  let left = dist;
  while (left > 0) {
    if (m.f >= 1) {
      m.from = m.to;
      const d = choose(m.from);
      if (!d.dc && !d.dr) return;
      m.dir = d;
      m.to = { c: m.from.c + d.dc, r: m.from.r + d.dr };
      m.f = 0;
    }
    const step = Math.min(left, 1 - m.f);
    m.f += step;
    left -= step;
  }
}

function drawEater(ctx: CanvasRenderingContext2D, p: { x: number; y: number }, d: Dir, size: number, chomp: number, t: number, sad: boolean) {
  const rad = T * Math.min(0.62, 0.4 + size * 0.025);
  const wob = Math.sin(t * 14) * (d.dc || d.dr ? 1.2 : 0);
  ctx.save();
  ctx.translate(p.x, p.y + wob);
  // body
  const g = ctx.createRadialGradient(-rad * 0.3, -rad * 0.3, rad * 0.2, 0, 0, rad);
  g.addColorStop(0, "#ffe0a6");
  g.addColorStop(1, "#f0a94a");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, rad * (1 + Math.min(0.25, size * 0.02)), rad, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#3b2205";
  ctx.lineWidth = 2;
  ctx.stroke();
  // cheeks
  ctx.fillStyle = "rgba(255,120,110,0.55)";
  ctx.beginPath(); ctx.arc(-rad * 0.55, rad * 0.15, rad * 0.16, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(rad * 0.55, rad * 0.15, rad * 0.16, 0, Math.PI * 2); ctx.fill();
  // eyes look where it goes
  const lx = d.dc * rad * 0.1, ly = d.dr * rad * 0.1;
  for (const s of [-1, 1]) {
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(s * rad * 0.32, -rad * 0.25, rad * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#111";
    ctx.beginPath(); ctx.arc(s * rad * 0.32 + lx, -rad * 0.25 + ly, rad * 0.09, 0, Math.PI * 2); ctx.fill();
  }
  // mouth
  ctx.fillStyle = "#7a2a1a";
  ctx.beginPath();
  if (sad) ctx.ellipse(0, rad * 0.38, rad * 0.25, rad * 0.1, 0, 0, Math.PI * 2);
  else ctx.ellipse(0, rad * 0.3, rad * 0.3, rad * (chomp > 0 ? 0.28 : 0.12), 0, 0, Math.PI);
  ctx.fill();
  ctx.restore();
}

function drawCoach(ctx: CanvasRenderingContext2D, p: { x: number; y: number }, t: number, waiting: boolean) {
  const r = T * 0.42;
  ctx.save();
  ctx.translate(p.x, p.y + Math.sin(t * 16) * 1.2);
  // arms (biceps)
  ctx.fillStyle = "#c98a5a";
  ctx.strokeStyle = "#3b2205";
  ctx.lineWidth = 1.5;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * r * 1.05, r * 0.2 - (waiting ? 0 : Math.abs(Math.sin(t * 8)) * 3), r * 0.42, r * 0.32, s * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // head
  ctx.fillStyle = "#d99a6a";
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // headband
  ctx.fillStyle = "#e23b3b";
  ctx.fillRect(-r, -r * 0.62, r * 2, r * 0.3);
  // angry brows + eyes
  ctx.strokeStyle = "#111";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 0.55, -r * 0.18); ctx.lineTo(-r * 0.12, -r * 0.02); ctx.moveTo(r * 0.55, -r * 0.18); ctx.lineTo(r * 0.12, -r * 0.02); ctx.stroke();
  ctx.fillStyle = "#111";
  ctx.beginPath(); ctx.arc(-r * 0.3, r * 0.12, r * 0.09, 0, Math.PI * 2); ctx.arc(r * 0.3, r * 0.12, r * 0.09, 0, Math.PI * 2); ctx.fill();
  // whistle
  ctx.fillStyle = "#cfd6dd";
  ctx.beginPath(); ctx.arc(0, r * 0.55, r * 0.16, 0, Math.PI * 2); ctx.fill();
  if (!waiting && Math.sin(t * 3) > 0.7) {
    ctx.font = `12px ${EMOJI_FONT}`;
    ctx.fillText("📣", r * 0.9, -r * 1.1);
  }
  ctx.restore();
}
