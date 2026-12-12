'use client'
// 🎬 استوديو الستوري — النصوص والملصقات والموسيقى فوق الصورة أو الفيديو.
//
// قرار جوهري: **الطبقات تُحفظ بياناتٍ لا تُحرَق في الملف.**
// الحرق (رسم النص على canvas ثم إعادة الترميز) يعني: فقدان جودة، وانتظار
// إعادة ترميز الفيديو كاملاً على الجوال، واستحالة تعديل كلمة بعد النشر.
// وحفظها بيانات يعني أن الصورة والفيديو يمرّان كما هما، وأن العارض يرسم
// الطبقات فوقهما — فالنتيجة واحدة بصرياً وأرخص بكل مقياس.
//
// الإحداثيات **نِسَب مئوية** لا بكسلات: الستوري تُعرض على شاشة ٣٩٠px وعلى
// شاشة ١٤٤٠px، والبكسل الثابت يضع النص في مكانين مختلفين تماماً.

/** طبقة فوق الستوري — نصّ أو ملصق */
export interface StoryOverlay {
  id: string
  kind: 'text' | 'sticker'
  text: string
  /** موضع المركز بالنسبة المئوية من عرض/ارتفاع الإطار (0–100) */
  x: number
  y: number
  /** حجم الخط كنسبة من ارتفاع الإطار — فيكبر ويصغر مع الشاشة */
  size: number
  color?: string
  /** خلفية خلف النص لتبقى قراءته ممكنة فوق أي صورة */
  bg?: string
  rotate?: number
}

/** مقطع صوتي مرفق بالستوري — يعمل أثناء المشاهدة، ولا يُدمج في الملف */
export interface StoryAudio {
  trackId: string
  title: string
  artist?: string
  url: string
  /** ثانية البداية — «المقطع الذي أريده» لا أول الأغنية دائماً */
  startAt?: number
  volume?: number
}

export const TEXT_COLORS = ['#ffffff', '#000000', '#f43f5e', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7']
export const TEXT_BGS = ['', 'rgba(0,0,0,.55)', 'rgba(255,255,255,.9)']

/** ملصقات جاهزة — إيموجي فقط، فلا حزمة صور تُحمَّل ولا حقوق تُنتهك */
export const STICKER_SETS: { label: string; items: string[] }[] = [
  { label: 'تفاعل', items: ['🔥', '❤️', '👏', '😍', '😂', '🤯', '💯', '✨', '🙌', '👑'] },
  { label: 'شغل', items: ['🚀', '📈', '💡', '🎯', '📸', '🎬', '✅', '⏰', '📊', '🏆'] },
  { label: 'مزاج', items: ['☕', '🌙', '🌞', '🎉', '🥳', '😴', '🤝', '🫶', '🎵', '💪'] },
]

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** لا يخرج عنصر عن الإطار: طبقةٌ عند 105% غير قابلة للاسترجاع بعد الحفظ */
export function clampOverlay(o: StoryOverlay): StoryOverlay {
  return {
    ...o,
    x: clamp(Number(o.x) || 50, 2, 98),
    y: clamp(Number(o.y) || 50, 3, 97),
    size: clamp(Number(o.size) || 6, 2.5, 22),
    rotate: clamp(Number(o.rotate) || 0, -45, 45),
  }
}

export function newTextOverlay(text = ''): StoryOverlay {
  return { id: `ov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, kind: 'text', text, x: 50, y: 50, size: 7, color: '#ffffff', bg: 'rgba(0,0,0,.55)', rotate: 0 }
}

export function newStickerOverlay(emoji: string): StoryOverlay {
  return { id: `ov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, kind: 'sticker', text: emoji, x: 50, y: 40, size: 12, rotate: 0 }
}

/** تنظيف ما يصل من الخادم: طبقة بلا نصّ ترسم فراغاً يلتقط اللمسات */
export function sanitizeOverlays(raw: unknown): StoryOverlay[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((o: any) => o && typeof o.text === 'string' && o.text.trim())
    .slice(0, 20)
    .map((o: any) => clampOverlay({
      id: String(o.id || `ov-${Math.random()}`),
      kind: o.kind === 'sticker' ? 'sticker' : 'text',
      text: String(o.text).slice(0, 120),
      x: Number(o.x), y: Number(o.y), size: Number(o.size),
      color: typeof o.color === 'string' ? o.color : undefined,
      bg: typeof o.bg === 'string' ? o.bg : undefined,
      rotate: Number(o.rotate) || 0,
    }))
}

/** أنماط CSS لطبقة واحدة داخل إطارٍ ارتفاعه `frameH` بكسلاً */
export function overlayStyle(o: StoryOverlay, frameH: number): React.CSSProperties {
  return {
    position: 'absolute',
    left: `${o.x}%`,
    top: `${o.y}%`,
    transform: `translate(-50%, -50%) rotate(${o.rotate || 0}deg)`,
    fontSize: `${(o.size / 100) * Math.max(160, frameH)}px`,
    color: o.kind === 'text' ? (o.color || '#fff') : undefined,
    background: o.kind === 'text' ? (o.bg || undefined) : undefined,
    padding: o.kind === 'text' && o.bg ? '.15em .45em' : undefined,
    borderRadius: o.kind === 'text' && o.bg ? '.35em' : undefined,
    fontWeight: 900,
    lineHeight: 1.15,
    whiteSpace: 'pre-wrap',
    maxWidth: '86%',
    textAlign: 'center',
    textShadow: o.kind === 'text' && !o.bg ? '0 2px 12px rgba(0,0,0,.55)' : undefined,
    pointerEvents: 'none',
    userSelect: 'none',
  }
}
