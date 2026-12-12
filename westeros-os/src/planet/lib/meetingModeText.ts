// 🔴 نصوص «باجتماع» المشتركة (الشارة · رسالة منع النداء · شاشة الباب) — بلا React، تُختبَر مباشرة.
import { tNow } from '@planet/i18n/now'
import { fmtTime } from '@planet/lib/intlLocale'
import type { Locale } from '@planet/i18n/config'
import { meetingEndsAt, type MeetingDoc } from '@planet/lib/meetingMode'
import '@planet/i18n/parts/misc.ar.d/mxMeetMode'

/** «١١:٣٠» بلغة المشاهد — `null` لـ«لحد ما أوقف» */
export function meetingUntilTime(doc: Pick<MeetingDoc, 'until' | 'startedAt'>, locale?: Locale): string | null {
  if (!doc.until) return null
  const end = meetingEndsAt(doc)
  return Number.isFinite(end) ? fmtTime(end, { hour: 'numeric', minute: '2-digit' }, locale) : null
}

/** «🔴 باجتماع لحد ١١:٣٠» — حلقة الأفاتار وتلميحه */
export function meetingBadgeText(doc: MeetingDoc, locale?: Locale): string {
  const time = meetingUntilTime(doc, locale)
  return time ? tNow('mxMeetMode.badge', { time }, locale) : tNow('mxMeetMode.badgeOpen', undefined, locale)
}

/** «محمد باجتماع لحد ١١:٣٠ — اترك رسالة» — حين يحاول أحدٌ مناداته */
export function meetingBlockText(name: string, doc: MeetingDoc, locale?: Locale): string {
  const time = meetingUntilTime(doc, locale)
  const who = String(name || '').trim().split(/\s+/)[0] || String(name || '')
  return time ? tNow('mxMeetMode.block', { name: who, time }, locale) : tNow('mxMeetMode.blockOpen', { name: who }, locale)
}
