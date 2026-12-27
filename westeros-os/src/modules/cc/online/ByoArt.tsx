/** رسمات جاهزة لطبقات البرجر من الجنب (لحد ما المطعم يرفع صورة لكل إضافة). عرض الرسمة 200 وحدة. */
import { useId } from "react";
import type { ByoKind } from "@/data/productionTypes";

/** ارتفاع كل رسمة بالوحدات (عرضها 200) */
export const ART_H: Record<ByoKind | "top", number> = {
  top: 78, bun: 36, patty: 40, chicken: 46, cheese: 22, lettuce: 24, tomato: 18, onion: 16, pickle: 16, bacon: 18, egg: 26, sauce: 14, mushroom: 20, avocado: 18, other: 18, none: 18,
};

const bumps = (y: number, amp: number, n: number, x0 = 10, x1 = 190) => {
  const step = (x1 - x0) / n;
  let d = `M${x0} ${y}`;
  for (let i = 0; i < n; i++) d += ` q${step / 2} ${i % 2 ? amp : -amp} ${step} 0`;
  return d;
};

export function LayerArt({ kind, className, style }: { kind: ByoKind | "top"; className?: string; style?: React.CSSProperties }) {
  const id = useId().replace(/:/g, "");
  const h = ART_H[kind];
  const g = (n: string) => `url(#${id}${n})`;
  let body: JSX.Element;
  switch (kind) {
    case "top":
      body = (
        <>
          <defs>
            <radialGradient id={`${id}a`} cx="40%" cy="25%" r="80%"><stop offset="0" stopColor="#f7c06a" /><stop offset=".55" stopColor="#dd8a2c" /><stop offset="1" stopColor="#a85514" /></radialGradient>
          </defs>
          <path d="M6 70 Q6 8 100 6 Q194 8 194 70 Q194 76 186 76 L14 76 Q6 76 6 70 Z" fill={g("a")} />
          <path d="M10 66 L190 66 Q192 74 184 75 L16 75 Q8 74 10 66 Z" fill="#f3d9a6" opacity=".9" />
          <ellipse cx="72" cy="22" rx="34" ry="9" fill="#fff" opacity=".18" />
          {[[60, 30], [86, 20], [112, 26], [138, 34], [74, 44], [104, 42], [128, 50], [50, 48], [152, 46], [94, 56], [120, 14]].map(([x, y], i) => (
            <ellipse key={i} cx={x} cy={y} rx="4.2" ry="2.1" fill="#fff4d8" transform={`rotate(${(i * 37) % 70 - 35} ${x} ${y})`} />
          ))}
        </>
      );
      break;
    case "bun":
      body = (
        <>
          <defs><linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e9a54f" /><stop offset="1" stopColor="#a9581a" /></linearGradient></defs>
          <path d="M8 8 L192 8 Q194 30 170 33 L30 33 Q6 30 8 8 Z" fill={g("a")} />
          <path d="M8 6 Q100 0 192 6 L192 12 Q100 8 8 12 Z" fill="#f6dcaa" />
        </>
      );
      break;
    case "patty":
      body = (
        <>
          <defs><linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6e3d24" /><stop offset=".5" stopColor="#4a2414" /><stop offset="1" stopColor="#2e150a" /></linearGradient></defs>
          <path d={`${bumps(8, 3, 14, 6, 194)} Q198 22 190 34 ${bumps(34, 3, 14, 190, 10).replace(/^M[\d. ]+/, "")} Q2 22 6 8 Z`} fill={g("a")} />
          {Array.from({ length: 22 }, (_, i) => <circle key={i} cx={14 + ((i * 53) % 172)} cy={13 + ((i * 7) % 18)} r={1.3 + (i % 3) * 0.5} fill="#8a5232" opacity=".75" />)}
        </>
      );
      break;
    case "chicken":
      body = (
        <>
          <defs><linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f6b04a" /><stop offset=".6" stopColor="#de7f22" /><stop offset="1" stopColor="#a8520f" /></linearGradient></defs>
          <path d={`${bumps(10, 5, 16, 2, 198)} Q202 26 192 40 ${bumps(40, 4, 16, 192, 8).replace(/^M[\d. ]+/, "")} Q-2 26 2 10 Z`} fill={g("a")} />
          {Array.from({ length: 30 }, (_, i) => <circle key={i} cx={8 + ((i * 41) % 184)} cy={12 + ((i * 11) % 24)} r={1.2 + (i % 4) * 0.6} fill="#ffd27a" opacity=".7" />)}
        </>
      );
      break;
    case "cheese":
      body = (
        <>
          <path d="M2 4 L198 4 L198 10 Q190 12 186 20 Q182 12 168 11 L120 11 Q112 12 108 21 Q103 12 92 11 L40 11 Q30 12 26 19 Q22 12 2 10 Z" fill="#ffc22e" />
          <path d="M2 4 L198 4 L198 7 L2 7 Z" fill="#ffe08a" />
        </>
      );
      break;
    case "lettuce":
      body = (
        <>
          <path d={`${bumps(9, 6, 12, 0, 200)} L196 16 ${bumps(16, 5, 12, 196, 4).replace(/^M[\d. ]+/, "")} Z`} fill="#5fb83c" />
          <path d={`${bumps(7, 5, 12, 4, 196)}`} stroke="#9be06e" strokeWidth="2.5" fill="none" />
        </>
      );
      break;
    case "tomato":
      body = <>{[16, 58, 100, 142, 184].map((x, i) => (<g key={i}><ellipse cx={x} cy="9" rx="24" ry="7" fill="#d93225" /><ellipse cx={x} cy="8" rx="17" ry="4" fill="#f0594a" /></g>))}</>;
      break;
    case "onion":
      body = <>{[20, 62, 104, 146, 184].map((x, i) => (<g key={i}><ellipse cx={x} cy="8" rx="22" ry="5.5" fill="none" stroke="#9b4d8e" strokeWidth="3" /><ellipse cx={x} cy="8" rx="13" ry="3.2" fill="none" stroke="#e9d3ef" strokeWidth="2.2" /></g>))}</>;
      break;
    case "pickle":
      body = <>{[22, 62, 102, 142, 180].map((x, i) => (<g key={i}><ellipse cx={x} cy="8" rx="19" ry="5.5" fill="#6f8f2a" /><ellipse cx={x} cy="7" rx="13" ry="3.2" fill="#a8c25a" /></g>))}</>;
      break;
    case "bacon":
      body = (
        <>
          <path d={`${bumps(6, 4, 8, 2, 198)} L198 13 ${bumps(13, 4, 8, 198, 2).replace(/^M[\d. ]+/, "")} Z`} fill="#a8321f" />
          <path d={bumps(9, 4, 8, 4, 196)} stroke="#f2b7a0" strokeWidth="2" fill="none" />
        </>
      );
      break;
    case "egg":
      body = (
        <>
          <path d="M4 14 Q10 2 60 4 Q100 0 150 4 Q196 2 196 16 Q194 24 150 22 Q100 26 50 22 Q2 24 4 14 Z" fill="#fbf7ee" />
          <ellipse cx="100" cy="10" rx="26" ry="9" fill="#f6a91b" /><ellipse cx="94" cy="7" rx="9" ry="3" fill="#ffd36b" />
        </>
      );
      break;
    case "sauce":
      body = <path d="M6 4 L194 4 Q196 8 188 8 Q182 9 180 13 Q177 9 160 8 L104 8 Q98 9 96 13 Q93 9 82 8 L30 8 Q22 9 20 12 Q17 8 6 8 Q4 6 6 4 Z" fill="#d9622b" />;
      break;
    case "mushroom":
      body = <>{[24, 64, 104, 144, 180].map((x, i) => (<g key={i}><path d={`M${x - 20} 14 Q${x} -2 ${x + 20} 14 Z`} fill="#8a5a36" /><rect x={x - 4} y="12" width="8" height="6" rx="2" fill="#e8d6bb" /></g>))}</>;
      break;
    case "avocado":
      body = <>{[22, 62, 102, 142, 180].map((x, i) => (<g key={i}><ellipse cx={x} cy="9" rx="22" ry="7" fill="#9cc94b" /><ellipse cx={x} cy="8" rx="15" ry="4" fill="#d9ec8f" /></g>))}</>;
      break;
    default:
      body = <path d="M6 5 Q100 1 194 5 L194 13 Q100 17 6 13 Z" fill="#c9a46a" />;
  }
  return (
    <svg viewBox={`0 0 200 ${h}`} className={className} style={{ overflow: "visible", ...style }} aria-hidden>
      {body}
    </svg>
  );
}

/** لون مميز يبان على الخلفية الغامقة: لون العلامة لو فاتح كفاية، وإلا أبيض */
export function byoAccent(): React.CSSProperties {
  let c = "";
  try { c = getComputedStyle(document.documentElement).getPropertyValue("--sf-brass").trim(); } catch { /* no DOM */ }
  const m = /^#?([\da-f]{6})$/i.exec(c);
  let light = true;
  if (m) {
    const n = parseInt(m[1], 16);
    const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    light = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.16;
  }
  return { ["--byo" as string]: light && c ? c : "#ffffff", ["--byo-ink" as string]: light && c ? "var(--sf-brass-ink)" : "#111111" };
}

/** صورة صغيرة للإضافة في الدايرة: الطبقة فوق نص خبزة عشان الرفيع منها (صوص، بصل) يبان */
export function LayerThumb({ kind, w = 50 }: { kind: ByoKind; w?: number }) {
  if (kind === "bun") return <LayerArt kind="top" style={{ width: w }} />;
  return (
    <span className="flex flex-col items-center" style={{ width: w }}>
      <LayerArt kind={kind} style={{ width: w }} />
      <LayerArt kind="bun" style={{ width: w, marginTop: -2 }} />
    </span>
  );
}
