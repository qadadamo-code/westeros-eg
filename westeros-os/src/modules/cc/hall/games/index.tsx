/** ألعاب شاشة الزبون (Saqr 2026-12-15 19:11): 3 ألعاب بس، والمطعم بيختار واحدة من الاعدادات */
import { CatchGame } from "../CatchGame";
import { FlappyBurger } from "./FlappyBurger";
import { MazeGame } from "./MazeGame";

export type GameKind = "catch" | "maze" | "flappy";
export const GAMES: { id: GameKind; name: string; icon: string; about: string }[] = [
  { id: "catch", name: "اصطاد المكونات", icon: "🧺", about: "اصطاد المكونات وابني البرجر، وابعد عن النار" },
  { id: "maze", name: "الأكيل الهربان", icon: "🥦", about: "البروكلي بيزود نقطك ومش بيتخّنك، والبرجر بيزود نقطك بس بيتخّنك ويبطّأك. اهرب من الكابتن" },
  { id: "flappy", name: "البرجر الطاير", icon: "🍔", about: "رفرف واهرب من إيدين الناس الجعانة" },
];
export const gameOf = (k: string | undefined) => GAMES.find((g) => g.id === k) ?? GAMES[0];

/** logo = لوجو النشاط من ملف الشركة (بيتحفظ في اعدادات الاستدعاء)، وإلا لوجو البيت */
export function GameView({ kind, onEnd, logo }: { kind: GameKind; onEnd: (score: number) => void; logo?: string | null }) {
  return kind === "maze" ? <MazeGame onEnd={onEnd} logo={logo} /> : kind === "flappy" ? <FlappyBurger onEnd={onEnd} logo={logo} /> : <CatchGame onEnd={onEnd} logo={logo} />;
}
