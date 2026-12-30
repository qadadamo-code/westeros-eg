/**
 * ثيمات المناسبات على موقع الطلب (Saqr 2026-12-27): رمضان، الكريسماس وراس السنة، الهجرية، الصيف، الشتاء.
 * رسومات فوق صورة الغلاف (الغلاف بيفضل باين)، نقشة خفيفة ورا الأصناف، طاقية على اللوجو وصورة الزبون من غير ما تغطيهم،
 * وجملة ترحيب بتتعدّل. من غير شخصيات (طلبه 16:04). الحركة بتقف لو الجهاز طالب «تقليل الحركة».
 */
import type { CSSProperties } from "react";

export type SeasonKey = "ramadan" | "xmasny" | "hijri" | "summer" | "winter";
export interface SiteSeason {
  key: string;
  /** yyyy-mm-dd؛ فاضي = من دلوقتي / لحد ما يتشال */
  from?: string;
  to?: string;
  greet?: string;
  sub?: string;
}
interface SeasonDef { name: string; acc: string; gold: string; greet: string; sub: string; art: string; pbg: string; pat: string }

export const SEASONS: Record<SeasonKey, SeasonDef> = {
 "ramadan": {
  "name": "رمضان",
  "acc": "#1e3577",
  "gold": "#f6d27a",
  "greet": "رمضان كريم",
  "sub": "فطورك وسحورك علينا، توصيل قبل المغرب",
  "art": "<path d=\"M-10 18q205 30 410 0\" stroke=\"#fff\" stroke-width=\"1.2\" fill=\"none\" opacity=\".8\"/><g transform=\"translate(4 18)\"><path class=\"ss-flag ss-fb\" style=\"animation-delay:-0s\" d=\"M0 0h20l-10 18z\" fill=\"#e63946\"/></g><g transform=\"translate(33 21.11110363573825)\"><path class=\"ss-flag ss-fb\" style=\"animation-delay:-0.2s\" d=\"M0 0h20l-10 18z\" fill=\"#f4a261\"/></g><g transform=\"translate(62 24.04140123656899)\"><path class=\"ss-flag ss-fb\" style=\"animation-delay:-0.4s\" d=\"M0 0h20l-10 18z\" fill=\"#2a9d8f\"/></g><g transform=\"translate(91 26.62059455713034)\"><path class=\"ss-flag ss-fb\" style=\"animation-delay:-0.6000000000000001s\" d=\"M0 0h20l-10 18z\" fill=\"#e9c46a\"/></g><g transform=\"translate(120 28.698790256617535)\"><path class=\"ss-flag ss-fb\" style=\"animation-delay:-0.8s\" d=\"M0 0h20l-10 18z\" fill=\"#457b9d\"/></g><g transform=\"translate(149 30.155211154910393)\"><path class=\"ss-flag ss-fb\" style=\"animation-delay:-1s\" d=\"M0 0h20l-10 18z\" fill=\"#e63946\"/></g><g transform=\"translate(178 30.9052153632747)\"><path class=\"ss-flag ss-fb\" style=\"animation-delay:-1.2000000000000002s\" d=\"M0 0h20l-10 18z\" fill=\"#f4a261\"/></g><g transform=\"translate(207 30.9052153632747)\"><path class=\"ss-flag ss-fb\" style=\"animation-delay:-1.4000000000000001s\" d=\"M0 0h20l-10 18z\" fill=\"#2a9d8f\"/></g><g transform=\"translate(236 30.155211154910393)\"><path class=\"ss-flag ss-fb\" style=\"animation-delay:-1.6s\" d=\"M0 0h20l-10 18z\" fill=\"#e9c46a\"/></g><g transform=\"translate(265 28.698790256617535)\"><path class=\"ss-flag ss-fb\" style=\"animation-delay:-1.8s\" d=\"M0 0h20l-10 18z\" fill=\"#457b9d\"/></g><g transform=\"translate(294 26.62059455713034)\"><path class=\"ss-flag ss-fb\" style=\"animation-delay:-2s\" d=\"M0 0h20l-10 18z\" fill=\"#e63946\"/></g><g transform=\"translate(323 24.041401236568994)\"><path class=\"ss-flag ss-fb\" style=\"animation-delay:-2.2s\" d=\"M0 0h20l-10 18z\" fill=\"#f4a261\"/></g><g transform=\"translate(352 21.11110363573825)\"><path class=\"ss-flag ss-fb\" style=\"animation-delay:-2.4000000000000004s\" d=\"M0 0h20l-10 18z\" fill=\"#2a9d8f\"/></g><g transform=\"translate(381 18)\"><path class=\"ss-flag ss-fb\" style=\"animation-delay:-2.6s\" d=\"M0 0h20l-10 18z\" fill=\"#e9c46a\"/></g><g transform=\"translate(60 72) scale(0.9)\"><g class=\"ss-swing ss-fb\" style=\"animation-delay:-0s\"><line x1=\"0\" y1=\"-50\" x2=\"0\" y2=\"0\" stroke=\"#e8b54a\" stroke-width=\"1.5\"/>\n<path d=\"M-6 0h12l3 6h-18z\" fill=\"#d4a537\"/><path d=\"M-12 6h24l-4 6h-16z\" fill=\"#d4a537\"/><path d=\"M-14 12h28l-4 34h-20z\" fill=\"#ffcf5c\" class=\"ss-glow\"/><path d=\"M-14 12h28l-4 34h-20zM0 12v34M-7 12l-2 34M7 12l2 34\" fill=\"none\" stroke=\"#b8862b\" stroke-width=\"1.6\"/>\n<path d=\"M-10 46h20l-4 7h-12z\" fill=\"#d4a537\"/><circle cy=\"58\" r=\"3\" fill=\"#d4a537\"/></g></g><g transform=\"translate(330 60) scale(1.1)\"><g class=\"ss-swing ss-fb\" style=\"animation-delay:-1.2s\"><line x1=\"0\" y1=\"-50\" x2=\"0\" y2=\"0\" stroke=\"#e8b54a\" stroke-width=\"1.5\"/>\n<path d=\"M-6 0h12l3 6h-18z\" fill=\"#d4a537\"/><path d=\"M-12 6h24l-4 6h-16z\" fill=\"#d4a537\"/><path d=\"M-14 12h28l-4 34h-20z\" fill=\"#ffcf5c\" class=\"ss-glow\"/><path d=\"M-14 12h28l-4 34h-20zM0 12v34M-7 12l-2 34M7 12l2 34\" fill=\"none\" stroke=\"#b8862b\" stroke-width=\"1.6\"/>\n<path d=\"M-10 46h20l-4 7h-12z\" fill=\"#d4a537\"/><circle cy=\"58\" r=\"3\" fill=\"#d4a537\"/></g></g><g transform=\"translate(370 90) scale(0.75)\"><g class=\"ss-swing ss-fb\" style=\"animation-delay:-2s\"><line x1=\"0\" y1=\"-50\" x2=\"0\" y2=\"0\" stroke=\"#e8b54a\" stroke-width=\"1.5\"/>\n<path d=\"M-6 0h12l3 6h-18z\" fill=\"#d4a537\"/><path d=\"M-12 6h24l-4 6h-16z\" fill=\"#d4a537\"/><path d=\"M-14 12h28l-4 34h-20z\" fill=\"#ffcf5c\" class=\"ss-glow\"/><path d=\"M-14 12h28l-4 34h-20zM0 12v34M-7 12l-2 34M7 12l2 34\" fill=\"none\" stroke=\"#b8862b\" stroke-width=\"1.6\"/>\n<path d=\"M-10 46h20l-4 7h-12z\" fill=\"#d4a537\"/><circle cy=\"58\" r=\"3\" fill=\"#d4a537\"/></g></g>\n<g transform=\"translate(44 112) scale(.7)\"><path d=\"M14-30a32 32 0 1 0 0 60a26 26 0 1 1 0-60z\" fill=\"#f6d27a\"/></g>",
  "pbg": "#fbf6ea",
  "pat": "url(\"data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20width%3D'120'%20height%3D'120'%20viewBox%3D'0%200%20120%20120'%3E%3Cg%20fill%3D'none'%20stroke%3D'%23c9a24a'%20stroke-width%3D'1.4'%20opacity%3D'.35'%3E%3Cpath%20d%3D'M30%2020a12%2012%200%201%200%208%2020a9%209%200%201%201-8-20z'%2F%3E%3Cpath%20d%3D'M84%2070h10l2%204h-14zM80%2074h18l-3%2022h-12z'%2F%3E%3Cpath%20d%3D'M89%2062v8'%2F%3E%3C%2Fg%3E%3Cg%20fill%3D'%23c9a24a'%20opacity%3D'.3'%3E%3Ccircle%20cx%3D'96'%20cy%3D'22'%20r%3D'2'%2F%3E%3Ccircle%20cx%3D'20'%20cy%3D'92'%20r%3D'2'%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E\")"
 },
 "xmasny": {
  "name": "الكريسماس وراس السنة",
  "acc": "#b3192f",
  "gold": "#ffd54a",
  "greet": "سنة سعيدة",
  "sub": "عروض العيد على الوجبات العائلية",
  "art": "<text x=\"195\" y=\"50\" text-anchor=\"middle\" direction=\"ltr\" font-family=\"inherit\" font-weight=\"700\" font-size=\"42\" fill=\"#ffd54a\" stroke=\"#7a1020\" stroke-width=\"1.2\">{YEAR}</text>\n<text x=\"195\" y=\"72\" text-anchor=\"middle\" font-family=\"inherit\" font-size=\"15\" fill=\"#fff\">سنة جديدة سعيدة</text>\n<circle cx=\"0\" cy=\"0\" r=\"2\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 7s linear infinite;animation-delay:-0s\"/><circle cx=\"53\" cy=\"0\" r=\"3\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 8s linear infinite;animation-delay:-1.3s\"/><circle cx=\"106\" cy=\"0\" r=\"4\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 9s linear infinite;animation-delay:-2.6s\"/><circle cx=\"159\" cy=\"0\" r=\"2\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 10s linear infinite;animation-delay:-3.9000000000000004s\"/><circle cx=\"212\" cy=\"0\" r=\"3\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 11s linear infinite;animation-delay:-5.2s\"/><circle cx=\"265\" cy=\"0\" r=\"4\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 7s linear infinite;animation-delay:-6.5s\"/><circle cx=\"318\" cy=\"0\" r=\"2\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 8s linear infinite;animation-delay:-7.800000000000001s\"/><circle cx=\"371\" cy=\"0\" r=\"3\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 9s linear infinite;animation-delay:-0.09999999999999964s\"/><circle cx=\"34\" cy=\"0\" r=\"4\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 10s linear infinite;animation-delay:-1.4000000000000004s\"/><circle cx=\"87\" cy=\"0\" r=\"2\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 11s linear infinite;animation-delay:-2.700000000000001s\"/><circle cx=\"140\" cy=\"0\" r=\"3\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 7s linear infinite;animation-delay:-4s\"/><circle cx=\"193\" cy=\"0\" r=\"4\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 8s linear infinite;animation-delay:-5.300000000000001s\"/><circle cx=\"246\" cy=\"0\" r=\"2\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 9s linear infinite;animation-delay:-6.600000000000001s\"/><circle cx=\"299\" cy=\"0\" r=\"3\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 10s linear infinite;animation-delay:-7.900000000000002s\"/><circle cx=\"352\" cy=\"0\" r=\"4\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 11s linear infinite;animation-delay:-0.1999999999999993s\"/><circle cx=\"15\" cy=\"0\" r=\"2\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 7s linear infinite;animation-delay:-1.5s\"/><circle cx=\"68\" cy=\"0\" r=\"3\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 8s linear infinite;animation-delay:-2.8000000000000007s\"/><circle cx=\"121\" cy=\"0\" r=\"4\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 9s linear infinite;animation-delay:-4.100000000000001s\"/><circle cx=\"174\" cy=\"0\" r=\"2\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 10s linear infinite;animation-delay:-5.400000000000002s\"/><circle cx=\"227\" cy=\"0\" r=\"3\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 11s linear infinite;animation-delay:-6.699999999999999s\"/><circle cx=\"280\" cy=\"0\" r=\"4\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 7s linear infinite;animation-delay:-8s\"/><circle cx=\"333\" cy=\"0\" r=\"2\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 8s linear infinite;animation-delay:-0.3000000000000007s\"/>\n<g transform=\"translate(340 150) scale(0.8)\"><rect x=\"-5\" y=\"70\" width=\"10\" height=\"12\" fill=\"#5b3a1e\"/><path d=\"M0 0L-24 30h10L-32 54h12L-40 74h80L20 54h12L14 30h10z\" fill=\"#1f7a3e\"/><circle cx=\"-10\" cy=\"26\" r=\"3\" fill=\"#ffd54a\" class=\"ss-glow\" style=\"animation-delay:-0s\"/><circle cx=\"8\" cy=\"36\" r=\"3\" fill=\"#f87171\" class=\"ss-glow\" style=\"animation-delay:-0.3s\"/><circle cx=\"-18\" cy=\"52\" r=\"3\" fill=\"#60a5fa\" class=\"ss-glow\" style=\"animation-delay:-0.6s\"/><circle cx=\"14\" cy=\"60\" r=\"3\" fill=\"#ffd54a\" class=\"ss-glow\" style=\"animation-delay:-0.8999999999999999s\"/><circle cx=\"-4\" cy=\"66\" r=\"3\" fill=\"#f472b6\" class=\"ss-glow\" style=\"animation-delay:-1.2s\"/><path d=\"M0-12l3 7h8l-6 5 2 8-7-5-7 5 2-8-6-5h8z\" fill=\"#ffd54a\"/></g>",
  "pbg": "#fbf3f3",
  "pat": "url(\"data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20width%3D'120'%20height%3D'120'%20viewBox%3D'0%200%20120%20120'%3E%3Cg%20opacity%3D'.28'%3E%3Cpath%20d%3D'M30%2014l-12%2018h6l-9%2013h30l-9-13h6z'%20fill%3D'%231f7a3e'%2F%3E%3Crect%20x%3D'27'%20y%3D'45'%20width%3D'6'%20height%3D'6'%20fill%3D'%238b5a2b'%2F%3E%3Crect%20x%3D'78'%20y%3D'70'%20width%3D'22'%20height%3D'18'%20rx%3D'2'%20fill%3D'%23d62828'%2F%3E%3Crect%20x%3D'87'%20y%3D'70'%20width%3D'4'%20height%3D'18'%20fill%3D'%23ffd54a'%2F%3E%3Crect%20x%3D'78'%20y%3D'77'%20width%3D'22'%20height%3D'4'%20fill%3D'%23ffd54a'%2F%3E%3Ctext%20x%3D'70'%20y%3D'34'%20font-size%3D'16'%20fill%3D'%239bb'%3E%E2%9D%84%3C%2Ftext%3E%3Ctext%20x%3D'14'%20y%3D'100'%20font-size%3D'14'%20fill%3D'%239bb'%3E%E2%9D%84%3C%2Ftext%3E%3C%2Fg%3E%3C%2Fsvg%3E\")"
 },
 "hijri": {
  "name": "راس السنة الهجرية",
  "acc": "#13624f",
  "gold": "#e9c46a",
  "greet": "كل عام وأنتم بخير",
  "sub": "سنة هجرية مباركة",
  "art": "<g opacity=\".9\"><g transform=\"translate(40 40)\" opacity=\"1\"><rect x=\"-14\" y=\"-14\" width=\"28\" height=\"28\" fill=\"none\" stroke=\"#e9c46a\" stroke-width=\"2\"/><rect x=\"-14\" y=\"-14\" width=\"28\" height=\"28\" fill=\"none\" stroke=\"#e9c46a\" stroke-width=\"2\" transform=\"rotate(45)\"/><circle r=\"4.8999999999999995\" fill=\"#e9c46a\"/></g><g transform=\"translate(350 44)\" opacity=\"1\"><rect x=\"-12\" y=\"-12\" width=\"24\" height=\"24\" fill=\"none\" stroke=\"#e9c46a\" stroke-width=\"2\"/><rect x=\"-12\" y=\"-12\" width=\"24\" height=\"24\" fill=\"none\" stroke=\"#e9c46a\" stroke-width=\"2\" transform=\"rotate(45)\"/><circle r=\"4.199999999999999\" fill=\"#e9c46a\"/></g><g transform=\"translate(300 120)\" opacity=\"0.7\"><rect x=\"-8\" y=\"-8\" width=\"16\" height=\"16\" fill=\"none\" stroke=\"#e9c46a\" stroke-width=\"2\"/><rect x=\"-8\" y=\"-8\" width=\"16\" height=\"16\" fill=\"none\" stroke=\"#e9c46a\" stroke-width=\"2\" transform=\"rotate(45)\"/><circle r=\"2.8\" fill=\"#e9c46a\"/></g><g transform=\"translate(90 120)\" opacity=\"0.7\"><rect x=\"-8\" y=\"-8\" width=\"16\" height=\"16\" fill=\"none\" stroke=\"#e9c46a\" stroke-width=\"2\"/><rect x=\"-8\" y=\"-8\" width=\"16\" height=\"16\" fill=\"none\" stroke=\"#e9c46a\" stroke-width=\"2\" transform=\"rotate(45)\"/><circle r=\"2.8\" fill=\"#e9c46a\"/></g></g>\n<g transform=\"translate(195 70)\"><path d=\"M14-30a32 32 0 1 0 0 60a26 26 0 1 1 0-60z\" fill=\"#e9c46a\"/></g>\n<text x=\"195\" y=\"150\" text-anchor=\"middle\" font-family=\"inherit\" font-weight=\"700\" font-size=\"30\" fill=\"#e9c46a\">عام {HIJRI} هجري</text>\n<g fill=\"#0b2b24\" opacity=\".85\"><path d=\"M0 284h390v30H0z\"/><path d=\"M140 284v-26a55 55 0 0 1 110 0v26z\"/><rect x=\"100\" y=\"210\" width=\"10\" height=\"74\"/><path d=\"M97 210h16l-8-16z\"/><rect x=\"280\" y=\"210\" width=\"10\" height=\"74\"/><path d=\"M277 210h16l-8-16z\"/></g>\n<g transform=\"translate(30 0) scale(0.7)\"><g class=\"ss-swing ss-fb\" style=\"animation-delay:-0s\"><line x1=\"0\" y1=\"-50\" x2=\"0\" y2=\"0\" stroke=\"#e8b54a\" stroke-width=\"1.5\"/>\n<path d=\"M-6 0h12l3 6h-18z\" fill=\"#d4a537\"/><path d=\"M-12 6h24l-4 6h-16z\" fill=\"#d4a537\"/><path d=\"M-14 12h28l-4 34h-20z\" fill=\"#7ee0c3\" class=\"ss-glow\"/><path d=\"M-14 12h28l-4 34h-20zM0 12v34M-7 12l-2 34M7 12l2 34\" fill=\"none\" stroke=\"#b8862b\" stroke-width=\"1.6\"/>\n<path d=\"M-10 46h20l-4 7h-12z\" fill=\"#d4a537\"/><circle cy=\"58\" r=\"3\" fill=\"#d4a537\"/></g></g><g transform=\"translate(360 0) scale(0.7)\"><g class=\"ss-swing ss-fb\" style=\"animation-delay:-1s\"><line x1=\"0\" y1=\"-50\" x2=\"0\" y2=\"0\" stroke=\"#e8b54a\" stroke-width=\"1.5\"/>\n<path d=\"M-6 0h12l3 6h-18z\" fill=\"#d4a537\"/><path d=\"M-12 6h24l-4 6h-16z\" fill=\"#d4a537\"/><path d=\"M-14 12h28l-4 34h-20z\" fill=\"#7ee0c3\" class=\"ss-glow\"/><path d=\"M-14 12h28l-4 34h-20zM0 12v34M-7 12l-2 34M7 12l2 34\" fill=\"none\" stroke=\"#b8862b\" stroke-width=\"1.6\"/>\n<path d=\"M-10 46h20l-4 7h-12z\" fill=\"#d4a537\"/><circle cy=\"58\" r=\"3\" fill=\"#d4a537\"/></g></g>",
  "pbg": "#f1f8f5",
  "pat": "url(\"data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20width%3D'120'%20height%3D'120'%20viewBox%3D'0%200%20120%20120'%3E%3Cg%20fill%3D'none'%20stroke%3D'%231d8a6b'%20stroke-width%3D'1.4'%20opacity%3D'.3'%3E%3Crect%20x%3D'20'%20y%3D'20'%20width%3D'24'%20height%3D'24'%2F%3E%3Crect%20x%3D'20'%20y%3D'20'%20width%3D'24'%20height%3D'24'%20transform%3D'rotate(45%2032%2032)'%2F%3E%3Crect%20x%3D'76'%20y%3D'76'%20width%3D'24'%20height%3D'24'%2F%3E%3Crect%20x%3D'76'%20y%3D'76'%20width%3D'24'%20height%3D'24'%20transform%3D'rotate(45%2088%2088)'%2F%3E%3Cpath%20d%3D'M96%2022a9%209%200%201%200%206%2015a7%207%200%201%201-6-15z'%2F%3E%3Cpath%20d%3D'M24%2098a9%209%200%201%200%206%2015a7%207%200%201%201-6-15z'%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E\")"
 },
 "summer": {
  "name": "الصيف",
  "acc": "#0077b6",
  "gold": "#ffd166",
  "greet": "صيف حلو",
  "sub": "مشروبك المثلج هدية مع كل وجبة",
  "art": "<g transform=\"translate(330 52)\"><g><rect x=\"-3\" y=\"-50\" width=\"6\" height=\"13\" rx=\"3\" fill=\"#ffe066\" transform=\"rotate(0)\"/><rect x=\"-3\" y=\"-50\" width=\"6\" height=\"13\" rx=\"3\" fill=\"#ffe066\" transform=\"rotate(30)\"/><rect x=\"-3\" y=\"-50\" width=\"6\" height=\"13\" rx=\"3\" fill=\"#ffe066\" transform=\"rotate(60)\"/><rect x=\"-3\" y=\"-50\" width=\"6\" height=\"13\" rx=\"3\" fill=\"#ffe066\" transform=\"rotate(90)\"/><rect x=\"-3\" y=\"-50\" width=\"6\" height=\"13\" rx=\"3\" fill=\"#ffe066\" transform=\"rotate(120)\"/><rect x=\"-3\" y=\"-50\" width=\"6\" height=\"13\" rx=\"3\" fill=\"#ffe066\" transform=\"rotate(150)\"/><rect x=\"-3\" y=\"-50\" width=\"6\" height=\"13\" rx=\"3\" fill=\"#ffe066\" transform=\"rotate(180)\"/><rect x=\"-3\" y=\"-50\" width=\"6\" height=\"13\" rx=\"3\" fill=\"#ffe066\" transform=\"rotate(210)\"/><rect x=\"-3\" y=\"-50\" width=\"6\" height=\"13\" rx=\"3\" fill=\"#ffe066\" transform=\"rotate(240)\"/><rect x=\"-3\" y=\"-50\" width=\"6\" height=\"13\" rx=\"3\" fill=\"#ffe066\" transform=\"rotate(270)\"/><rect x=\"-3\" y=\"-50\" width=\"6\" height=\"13\" rx=\"3\" fill=\"#ffe066\" transform=\"rotate(300)\"/><rect x=\"-3\" y=\"-50\" width=\"6\" height=\"13\" rx=\"3\" fill=\"#ffe066\" transform=\"rotate(330)\"/><animateTransform attributeName=\"transform\" type=\"rotate\" from=\"0\" to=\"360\" dur=\"24s\" repeatCount=\"indefinite\"/></g><circle r=\"30\" fill=\"#ffd60a\"/><path d=\"M-18-4h14v6a7 7 0 0 1-14 0zM4-4h14v6a7 7 0 0 1-14 0z\" fill=\"#222\"/><path d=\"M-4-2h8\" stroke=\"#222\" stroke-width=\"2\"/><path d=\"M-9 12q9 7 18 0\" stroke=\"#7a4a00\" stroke-width=\"2.5\" fill=\"none\" stroke-linecap=\"round\"/></g>\n<path d=\"M0 250q50-12 100 0t100 0 100 0 100 0v70H0z\" fill=\"#48cae4\" opacity=\".55\"/>",
  "pbg": "#fff8ec",
  "pat": "url(\"data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20width%3D'120'%20height%3D'120'%20viewBox%3D'0%200%20120%20120'%3E%3Cg%20opacity%3D'.35'%3E%3Ccircle%20cx%3D'28'%20cy%3D'28'%20r%3D'9'%20fill%3D'%23ffd166'%2F%3E%3Cpath%20d%3D'M70%2080q10-8%2020%200t20%200'%20stroke%3D'%2348cae4'%20stroke-width%3D'3'%20fill%3D'none'%2F%3E%3Cpath%20d%3D'M10%2090q10-8%2020%200t20%200'%20stroke%3D'%2348cae4'%20stroke-width%3D'3'%20fill%3D'none'%2F%3E%3Cpath%20d%3D'M86%2018l4%2012%2012%202-10%206%202%2012-8-8-10%206%204-12-8-8%2012%200z'%20fill%3D'%23f4a261'%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E\")"
 },
 "winter": {
  "name": "الشتاء",
  "acc": "#2f5d8a",
  "gold": "#bde0fe",
  "greet": "دفّي حالك",
  "sub": "شوربة اليوم ومشروبك السخن",
  "art": "<text x=\"0\" y=\"0\" font-size=\"10\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 8s linear infinite;animation-delay:-0s\">❄</text><text x=\"37\" y=\"0\" font-size=\"14\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 9s linear infinite;animation-delay:-1.1s\">❄</text><text x=\"74\" y=\"0\" font-size=\"18\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 10s linear infinite;animation-delay:-2.2s\">❄</text><text x=\"111\" y=\"0\" font-size=\"10\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 11s linear infinite;animation-delay:-3.3000000000000003s\">❄</text><text x=\"148\" y=\"0\" font-size=\"14\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 12s linear infinite;animation-delay:-4.4s\">❄</text><text x=\"185\" y=\"0\" font-size=\"18\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 8s linear infinite;animation-delay:-5.5s\">❄</text><text x=\"222\" y=\"0\" font-size=\"10\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 9s linear infinite;animation-delay:-6.6000000000000005s\">❄</text><text x=\"259\" y=\"0\" font-size=\"14\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 10s linear infinite;animation-delay:-7.700000000000001s\">❄</text><text x=\"296\" y=\"0\" font-size=\"18\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 11s linear infinite;animation-delay:-8.8s\">❄</text><text x=\"333\" y=\"0\" font-size=\"10\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 12s linear infinite;animation-delay:-0.9000000000000004s\">❄</text><text x=\"370\" y=\"0\" font-size=\"14\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 8s linear infinite;animation-delay:-2s\">❄</text><text x=\"17\" y=\"0\" font-size=\"18\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 9s linear infinite;animation-delay:-3.1000000000000014s\">❄</text><text x=\"54\" y=\"0\" font-size=\"10\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 10s linear infinite;animation-delay:-4.200000000000001s\">❄</text><text x=\"91\" y=\"0\" font-size=\"14\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 11s linear infinite;animation-delay:-5.300000000000001s\">❄</text><text x=\"128\" y=\"0\" font-size=\"18\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 12s linear infinite;animation-delay:-6.400000000000002s\">❄</text><text x=\"165\" y=\"0\" font-size=\"10\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 8s linear infinite;animation-delay:-7.5s\">❄</text><text x=\"202\" y=\"0\" font-size=\"14\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 9s linear infinite;animation-delay:-8.600000000000001s\">❄</text><text x=\"239\" y=\"0\" font-size=\"18\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 10s linear infinite;animation-delay:-0.7000000000000028s\">❄</text><text x=\"276\" y=\"0\" font-size=\"10\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 11s linear infinite;animation-delay:-1.8000000000000007s\">❄</text><text x=\"313\" y=\"0\" font-size=\"14\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 12s linear infinite;animation-delay:-2.900000000000002s\">❄</text><text x=\"350\" y=\"0\" font-size=\"18\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 8s linear infinite;animation-delay:-4s\">❄</text><text x=\"387\" y=\"0\" font-size=\"10\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 9s linear infinite;animation-delay:-5.100000000000001s\">❄</text><text x=\"34\" y=\"0\" font-size=\"14\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 10s linear infinite;animation-delay:-6.200000000000003s\">❄</text><text x=\"71\" y=\"0\" font-size=\"18\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 11s linear infinite;animation-delay:-7.300000000000001s\">❄</text><text x=\"108\" y=\"0\" font-size=\"10\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 12s linear infinite;animation-delay:-8.400000000000002s\">❄</text><text x=\"145\" y=\"0\" font-size=\"14\" fill=\"#fff\" opacity=\".85\" style=\"animation:ss-snow 8s linear infinite;animation-delay:-0.5000000000000036s\">❄</text>\n<path d=\"M0 0h110c-30 10-60 30-110 64zM390 0H280c30 10 60 30 110 64z\" fill=\"#fff\" opacity=\".35\"/>",
  "pbg": "#f2f6fa",
  "pat": "url(\"data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20width%3D'120'%20height%3D'120'%20viewBox%3D'0%200%20120%20120'%3E%3Cg%20opacity%3D'.3'%20fill%3D'%23457b9d'%3E%3Ctext%20x%3D'16'%20y%3D'36'%20font-size%3D'22'%3E%E2%9D%84%3C%2Ftext%3E%3Ctext%20x%3D'76'%20y%3D'96'%20font-size%3D'18'%3E%E2%9D%84%3C%2Ftext%3E%3Cpath%20d%3D'M80%2020h14v10a7%207%200%200%201-14%200z'%2F%3E%3Cpath%20d%3D'M94%2022h3a3%203%200%200%201%200%206h-3'%20stroke%3D'%23457b9d'%20stroke-width%3D'1.6'%20fill%3D'none'%2F%3E%3Cpath%20d%3D'M20%2076l6%2010h-12z'%2F%3E%3Crect%20x%3D'13'%20y%3D'86'%20width%3D'14'%20height%3D'6'%20rx%3D'3'%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E\")"
 }
};
export const SEASON_KEYS = Object.keys(SEASONS) as SeasonKey[];
export type SeasonNow = SeasonDef & { key: SeasonKey };

/** الثيم الشغال النهارده (حسب تاريخ البداية والنهاية) */
export function seasonNow(s: SiteSeason | null | undefined, today = new Date()): SeasonNow | null {
  if (!s?.key || !(s.key in SEASONS)) return null;
  const key = s.key as SeasonKey;
  const d = today.toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
  if (s.from && d < s.from) return null;
  if (s.to && d > s.to) return null;
  const def = SEASONS[key];
  const year = String(today.getMonth() >= 9 ? today.getFullYear() + 1 : today.getFullYear());
  let hijri = "";
  try { hijri = new Intl.DateTimeFormat("ar-EG-u-ca-islamic", { year: "numeric" }).format(today).replace(/[^\u0660-\u06690-9]/g, ""); } catch { hijri = ""; }
  return { ...def, key, art: def.art.replace("{YEAR}", year).replace("{HIJRI}", hijri), greet: s.greet?.trim() || def.greet, sub: s.sub ?? def.sub };
}

const SEASON_CSS = `
@keyframes ss-swing{0%,100%{transform:rotate(5deg)}50%{transform:rotate(-5deg)}}
@keyframes ss-glow{0%,100%{opacity:.6}50%{opacity:1}}
@keyframes ss-flag{0%,100%{transform:skewX(0)}50%{transform:skewX(8deg)}}
@keyframes ss-snow{from{transform:translateY(-20px)}to{transform:translateY(330px)}}
.ss-fb{transform-box:fill-box}
.ss-swing{transform-origin:50% 0;animation:ss-swing 3.2s ease-in-out infinite}
.ss-glow{animation:ss-glow 2s ease-in-out infinite}
.ss-flag{transform-origin:50% 0;animation:ss-flag 2.4s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.ss-art *{animation:none!important}}
`;

/** الرسمة فوق الغلاف */
export function SeasonArt({ art }: { art: string }) {
  return (
    <>
      <style>{SEASON_CSS}</style>
      <svg className="ss-art pointer-events-none absolute inset-0 z-[1] size-full" viewBox="0 0 390 310" preserveAspectRatio="xMidYMid slice" aria-hidden dangerouslySetInnerHTML={{ __html: art }} />
    </>
  );
}

/** النقشة الخفيفة ورا الأصناف */
export const seasonBg = (s: { pbg: string; pat: string } | null): CSSProperties | undefined =>
  s ? { backgroundColor: s.pbg, backgroundImage: s.pat, backgroundSize: "120px 120px" } : undefined;

/** طاقية رمضان: بيضا بحزام ذهبي ونجوم صغيرة. فوق الدايرة طرفها مقوّس على قد الإطار فبتقعد عليه من غير ما تغطي الصورة؛ فوق اللوجو طرفها مستقيم */
function Kufi({ w, circle }: { w: number; circle: boolean }) {
  const hw = Math.round(w * 0.86);
  const half = hw / 2;
  const r = w / 2;
  const e = circle ? r - Math.sqrt(r * r - half * half) : 0; // how far below the frame's top the hat's ends sit
  const c = hw * 0.4; // crown height
  const H = 3 + c + e;
  const b = Math.max(4, hw * 0.13); // gold band
  const yAt = (x: number) => H - (circle ? Math.sqrt(r * r - (x - half) ** 2) - Math.sqrt(r * r - half * half) : 0);
  const arc = (y: number, sweep: 0 | 1, toX: number) => (circle ? `A${r} ${r} 0 0 ${sweep} ${toX} ${y}` : `L${toX} ${y}`);
  const dome = `M0 ${H} C0 ${H - e - c * 0.95} ${hw * 0.18} 3 ${half} 3 C${hw * 0.82} 3 ${hw} ${H - e - c * 0.95} ${hw} ${H} ${arc(H, 0, 0)} Z`;
  const band = `M0 ${H - b} ${arc(H - b, 1, hw)} L${hw} ${H} ${arc(H, 0, 0)} Z`;
  const xs = [0.2, 0.35, 0.5, 0.65, 0.8].map((f) => f * hw);
  const st = Math.max(1.6, b * 0.28);
  return (
    <svg width={hw} height={Math.ceil(H)} viewBox={`0 0 ${hw} ${H}`} className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 overflow-visible drop-shadow-[0_2px_2px_rgba(0,0,0,.3)]" style={{ top: circle ? e - H : 1 - H }} aria-hidden>
      <defs>
        <linearGradient id="ss-kufi" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset=".75" stopColor="#f2eee5" /><stop offset="1" stopColor="#dcd5c4" /></linearGradient>
        <linearGradient id="ss-kufi-g" x1="0" x2="1"><stop offset="0" stopColor="#a87b25" /><stop offset=".5" stopColor="#f3d27a" /><stop offset="1" stopColor="#a87b25" /></linearGradient>
      </defs>
      <path d={dome} fill="url(#ss-kufi)" stroke="#cbc2ac" strokeWidth=".8" />
      <g stroke="#d8cfba" strokeWidth=".7" fill="none">{xs.map((x) => <path key={x} d={`M${half} 5 Q${half + (x - half) * 0.8} ${H * 0.35} ${x} ${yAt(x) - b}`} />)}</g>
      <path d={band} fill="url(#ss-kufi-g)" />
      <g fill="#fff8e1">{xs.map((x) => { const y = yAt(x) - b / 2; return <path key={x} d={`M${x} ${y - st}l${st} ${st}-${st} ${st}-${st}-${st}z`} />; })}</g>
      <circle cx={half} cy="3.5" r={Math.max(1.6, hw * 0.035)} fill="#c9a24a" />
      <path d={`M${hw * 0.2} ${H * 0.55} Q${hw * 0.28} ${H * 0.2} ${hw * 0.44} ${H * 0.12}`} stroke="#fff" strokeWidth={Math.max(1.5, hw * 0.04)} strokeLinecap="round" fill="none" opacity=".9" />
    </svg>
  );
}

/** الطاقية على اللوجو (box) أو صورة الزبون (circle). w = عرض الإطار بالبكسل */
export function SeasonHat({ k, w, shape }: { k: SeasonKey; w: number; shape: "circle" | "box" }) {
  if (k === "hijri") return null;
  if (k === "ramadan") return <Kufi w={w} circle={shape === "circle"} />;
  if (k === "winter") {
    const hw = Math.round(w * 1.1);
    return (
      <svg width={hw} height={Math.round(hw * 0.33)} viewBox="0 0 110 36" className="pointer-events-none absolute left-1/2 top-full z-10 -translate-x-1/2 -translate-y-[2px]" aria-hidden>
        <path d="M6 2Q55 16 104 2L104 14Q55 28 6 14z" fill="#e63946" /><path d="M6 8Q55 22 104 8" stroke="#fff" strokeWidth="2.6" strokeDasharray="6 5" fill="none" /><path d="M72 16l16-3 4 22h-16z" fill="#c1121f" /><path d="M77 29h14" stroke="#fff" strokeWidth="2.6" />
      </svg>
    );
  }
  if (k === "xmasny") {
    const hw = Math.round(w * 1.05);
    return (
      <svg width={hw} height={Math.round(hw * 0.64)} viewBox="0 0 110 70" className="pointer-events-none absolute bottom-full left-1/2 z-10 overflow-visible" style={{ transform: "translate(-44%, 22%) rotate(-8deg)" }} aria-hidden>
        <path d="M14 58Q30 4 70 8Q96 14 100 40Q84 22 70 24Q56 30 92 58z" fill="#d62828" /><path d="M30 30Q44 14 66 14" stroke="#ff6b6b" strokeWidth="4" fill="none" opacity=".6" strokeLinecap="round" /><rect x="8" y="52" width="90" height="15" rx="7.5" fill="#fff" /><circle cx="100" cy="42" r="8" fill="#fff" />
      </svg>
    );
  }
  const hw = Math.round(w * 1.1);
  return (
    <svg width={hw} height={Math.round(hw * 0.48)} viewBox="0 0 115 55" className="pointer-events-none absolute bottom-full left-1/2 z-10 overflow-visible" style={{ transform: "translate(-50%, 18%) rotate(-6deg)" }} aria-hidden>
      <path d="M20 46Q22 8 58 6Q92 8 94 46z" fill="#0096c7" /><path d="M30 18Q58 4 86 18" stroke="#fff" strokeWidth="4" fill="none" /><path d="M24 34Q58 22 92 34" stroke="#ffd166" strokeWidth="4" fill="none" /><circle cx="58" cy="8" r="4" fill="#ffd166" /><path d="M60 44Q90 40 112 50Q90 56 60 52z" fill="#023e8a" />
    </svg>
  );
}

/** جملة الترحيب على الغلاف */
export function SeasonGreet({ s, inline }: { s: { acc: string; gold: string; greet: string; sub: string }; /** في مكانها مش فوق الغلاف */ inline?: boolean }) {
  return (
    <div className={`${inline ? "relative" : "absolute inset-x-3 bottom-3 z-[2]"} mx-auto flex max-w-3xl items-center gap-2 rounded-2xl border border-white/30 px-3 py-2 shadow-lg`} style={{ background: `color-mix(in srgb, ${s.acc} 84%, #000)` }}>
      <span className="whitespace-nowrap text-[17px] font-black" style={{ color: s.gold }}>{s.greet}</span>
      {s.sub ? <small className="min-w-0 flex-1 text-[12.5px] font-bold leading-snug text-white">{s.sub}</small> : null}
    </div>
  );
}
