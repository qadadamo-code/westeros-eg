'use client'
// 🎵 مكتبة أصوات الستوري.
//
// ⚠️ حدود يجب أن تُقال صراحةً: كتالوج عالمي كالذي في إنستغرام ليس ملفاً
// نضيفه — هو **ترخيص** مع مزوّد (Meta تدفع لشركات الموسيقى). ورفع أغنيةٍ
// تجارية على تخزيننا ونشرها للفريق نشرٌ غير مرخّص، وليس ميزة.
//
// فالمتاح هنا هو المكافئ الآمن قانونياً: **مكتبة الشركة**. الإدارة ترفع
// المقاطع التي تملك حقّ استخدامها (موسيقى خالية الحقوق، تسجيلات صوتية،
// جينغل البراند، صوتٌ اشتُريت رخصته)، والفريق يختار منها. القائمة مشتركة
// فالمقطع يُرفع مرة ويستخدمه الجميع.
//
// التشغيل عند **المشاهدة** لا الدمج في الملف: الدمج يحتاج إعادة ترميز
// الفيديو على الجوال (بطيء ويفقد جودة)، ويستحيل بعده تغيير المقطع أو حذفه.
import { readSharedCache } from '@planet/hooks/useSharedList'

export const STORY_TRACKS_KEY = 'story_tracks'
export const MAX_TRACK_MB = 8

export interface StoryTrack {
  id: string
  title: string
  artist?: string
  url: string
  /** ثوانٍ — تُقرأ من الملف عند الرفع، وتفيد في شريط اختيار البداية */
  duration?: number
  addedBy: string
  createdAt: string
}

export function cachedTracks(): StoryTrack[] {
  const raw = readSharedCache<StoryTrack>(STORY_TRACKS_KEY)
  return Array.isArray(raw) ? raw : []
}

/** صيغ يقبلها المتصفح فعلاً — رفع ملفٍ لا يُشغَّل ميزةٌ وهمية */
export const AUDIO_ACCEPT = 'audio/mpeg,audio/mp4,audio/aac,audio/wav,audio/ogg,.mp3,.m4a,.aac,.wav,.ogg'

export const isAudioFile = (f: File) =>
  f.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|ogg)$/i.test(f.name)

/** مدة الملف الصوتي قبل رفعه — نعرضها في المكتبة ونحدّ بها شريط البداية */
export function readAudioDuration(dataUrl: string): Promise<number | undefined> {
  return new Promise(resolve => {
    const a = document.createElement('audio')
    const done = (d?: number) => resolve(Number.isFinite(d) && (d || 0) > 0 ? Math.round(d as number) : undefined)
    a.onloadedmetadata = () => done(a.duration)
    a.onerror = () => done(undefined)
    a.src = dataUrl
  })
}

export const fmtDuration = (s?: number) => {
  if (!s || !Number.isFinite(s)) return ''
  const m = Math.floor(s / 60), r = Math.floor(s % 60)
  return `${m}:${String(r).padStart(2, '0')}`
}
