// 🎚️ سياسة وسائط المكالمة — منطقٌ خالص (متصفح + اختبار). بلا `'use client'`.
//
// بلاغ المالك: «في اجتماعٍ من شخصين كنت أشارك الشاشة وأتنقّل بين الشاشات والتطبيقات،
// والطرف الآخر يشتكي أن صوتي يتقطّع كثيراً». الأسباب التي وُجدت في الكود:
//   ① كل حدث `navigator.connection.change` كان يُطلق **إعادة ICE على اتصالٍ سليم**. كروم
//      يطلق هذا الحدث عند **تغيّر تقديرات** السرعة/التأخير (`downlink`/`rtt`) لا عند تبديل
//      الشبكة فقط — ومشاركة الشاشة تُغيّر التقديرات باستمرار ⇒ إعادة تفاوضٍ كل ٥ ثوانٍ ⇒
//      الصوت ينقطع لحظةً مع كلٍّ منها. الآن: لا إعادة إلا بعودة الإنترنت أو تبدّل نوع الشبكة
//      فعلاً (`networkKickVerdict`)، والاتصال السليم لا يُمسّ.
//   ② الشاشة كانت تُرسَل بإعدادات الكاميرا (1.5Mbps · 30fps · `balanced`) والصوت **بلا أولوية**:
//      على رفعٍ ضعيف تأكل الشاشة الحزم ويجوع الصوت. الآن `senderParams`: الصوت `priority/
//      networkPriority: 'high'`، والشاشة سقفٌ و١٥ إطاراً و`maintain-resolution` وأولويةٌ منخفضة.
//   ③ `disconnected` لحظيّ كان يُعاد ICE بعد ٢٫٥ث — كثيراً ما يعود وحده؛ الآن ٥ث.
//   ④ Opus بلا تصريح: FEC داخل الحزم (`useinbandfec=1`) يُخفي الفقد القليل، و`usedtx=0` لا
//      يقطع الإرسال في السكون (DTX يجعل أوّل الكلام يُبتلع على الشبكات المتقلّبة).
// الاختبار: `scratchpad/call-audio-test.ts`.

export type SenderKind = 'audio' | 'video' | 'screen'

export const AUDIO_MAX_BITRATE = 64_000
export const CAM_MAX_BITRATE = 1_500_000
export const SCREEN_MAX_BITRATE = 2_000_000
export const SCREEN_MAX_FPS = 15
/** `disconnected` يعود وحده غالباً خلال ثوانٍ — لا إعادة ICE قبل هذه المهلة */
export const ICE_RECOVER_DELAY_MS = 5_000
/** أقلّ فاصلٍ بين «ركلتين» للشبكة */
export const NETWORK_KICK_GAP_MS = 5_000

/** شكلٌ مُبسَّط من `RTCRtpSendParameters` يكفي البناء والاختبار */
export interface SendParamsLike {
  encodings?: Record<string, unknown>[]
  degradationPreference?: string
  [k: string]: unknown
}

/**
 * يبني معاملات المُرسِل لنوعه — **يحفظ ما سواها** (`transactionId` · `codecs` …) فلا ترفضها
 * `setParameters`. الصوت أولاً دائماً: أولوية عالية في الترميز وفي الشبكة (DSCP).
 */
export interface SenderCap {
  maxBitrate: number
  maxFramerate: number
  /** تصغير الدقّة (≥١) — من `callPerf.scaleFor` */
  scaleResolutionDownBy?: number
  /** `false` ⇒ لا ترميز لهذا النظير (خانته خارج شاشته) */
  active?: boolean
}

/**
 * 🎥 (meeting-v3) `cap` — سقف الكاميرا **لهذا النظير** (`callPerf.viewCap`: عدد الحاضرين × ما يطلبه المستقبِل).
 * الشاشة: لا تُطفأ ولا تُصغَّر أبداً — `cap.maxBitrate` وحده يُطبَّق عليها (سقف معدّل الغرفة الكبيرة).
 */
export function senderParams<T extends SendParamsLike>(prev: T, kind: SenderKind, cap?: SenderCap): T {
  const p: T = { ...prev, encodings: (prev.encodings && prev.encodings.length ? prev.encodings : [{}]).map(e => ({ ...e })) }
  const e0 = p.encodings![0]
  if (kind === 'audio') {
    e0.maxBitrate = AUDIO_MAX_BITRATE
    e0.priority = 'high'
    e0.networkPriority = 'high'
    delete (p as SendParamsLike).degradationPreference
  } else if (kind === 'screen') {
    e0.maxBitrate = cap?.maxBitrate ? Math.min(SCREEN_MAX_BITRATE, cap.maxBitrate) : SCREEN_MAX_BITRATE
    e0.maxFramerate = SCREEN_MAX_FPS
    e0.priority = 'low'
    e0.networkPriority = 'low'
    e0.active = true
    delete e0.scaleResolutionDownBy
    // النصّ على الشاشة يجب أن يُقرأ: تُخفَض الإطارات قبل الدقّة
    p.degradationPreference = 'maintain-resolution'
  } else {
    e0.maxBitrate = cap ? Math.min(CAM_MAX_BITRATE, cap.maxBitrate) : CAM_MAX_BITRATE
    e0.maxFramerate = cap ? Math.min(30, cap.maxFramerate) : 30
    e0.priority = 'medium'
    e0.networkPriority = 'medium'
    if (cap) {
      e0.active = cap.active !== false
      if (cap.scaleResolutionDownBy && cap.scaleResolutionDownBy > 1) e0.scaleResolutionDownBy = cap.scaleResolutionDownBy
      else delete e0.scaleResolutionDownBy
    }
    p.degradationPreference = 'balanced'
  }
  return p
}

/**
 * هل يستحقّ حدثُ الشبكة إعادةَ ICE؟ `online` (عاد الإنترنت) نعم؛ `change` **فقط** إن تبدّل
 * نوع الشبكة فعلاً (واي فاي ↔ خلوي — `connection.type`، يُعرَف على الجوال). تغيّر تقديرات
 * السرعة وحده (ما يطلقه كروم على الحاسوب باستمرار) ⇒ لا شيء.
 */
export function networkKickVerdict(o: { event: 'online' | 'change'; prevType?: string | null; nextType?: string | null; sinceLastMs: number }): 'kick' | 'ignore' {
  if (o.sinceLastMs < NETWORK_KICK_GAP_MS) return 'ignore'
  if (o.event === 'online') return 'kick'
  const a = String(o.prevType || ''), b = String(o.nextType || '')
  return a && b && a !== b ? 'kick' : 'ignore'
}

/** مهلة الإنعاش لحالة الاتصال — `failed` فوراً، `disconnected` بعد ٥ث */
export const recoverDelayMs = (state: string) => (state === 'failed' ? 0 : ICE_RECOVER_DELAY_MS)

/**
 * 🎙️ Opus: `useinbandfec=1` · `usedtx=0` · `stereo=0` · `maxaveragebitrate` — يُضاف لسطر
 * `a=fmtp` الخاصّ بـopus (أو يُنشأ إن غاب)، وما عداه حرفياً كما هو. SDP بلا opus ⇒ كما هو.
 */
export function tuneOpusSdp(sdp: string, maxAvg = 40_000): string {
  if (!sdp || typeof sdp !== 'string') return sdp
  const nl = sdp.includes('\r\n') ? '\r\n' : '\n'
  const lines = sdp.split(nl)
  const pts = new Set<string>()
  for (const l of lines) {
    const m = /^a=rtpmap:(\d+) opus\/48000/i.exec(l)
    if (m) pts.add(m[1])
  }
  if (!pts.size) return sdp
  const want: Record<string, string> = { useinbandfec: '1', usedtx: '0', stereo: '0', maxaveragebitrate: String(maxAvg) }
  const seen = new Set<string>()
  const out = lines.map(l => {
    const m = /^a=fmtp:(\d+) (.*)$/.exec(l)
    if (!m || !pts.has(m[1])) return l
    seen.add(m[1])
    const params = new Map<string, string>()
    for (const kv of m[2].split(';')) {
      const [k, ...v] = kv.trim().split('=')
      if (k) params.set(k, v.join('='))
    }
    for (const [k, v] of Object.entries(want)) params.set(k, v)
    return `a=fmtp:${m[1]} ${[...params].map(([k, v]) => (v === '' ? k : `${k}=${v}`)).join(';')}`
  })
  // opus بلا fmtp ⇒ سطرٌ بعد rtpmap
  const final: string[] = []
  for (const l of out) {
    final.push(l)
    const m = /^a=rtpmap:(\d+) opus\/48000/i.exec(l)
    if (m && !seen.has(m[1])) final.push(`a=fmtp:${m[1]} ${Object.entries(want).map(([k, v]) => `${k}=${v}`).join(';')}`)
  }
  return final.join(nl)
}

// ── 📶 جودة الصوت لكل نظير ───────────────────────────────────────────────────
export interface AudioStatSnap {
  at: number
  /** واردٌ إليّ منه */
  recv: number
  lost: number
  jitterMs: number
  rttMs: number
  /** فقد صوتي **أنا** كما يبلغ عنه هو (`remote-inbound-rtp`) 0..1 — «صوتي يتقطّع عنده» */
  outLoss: number | null
}

/** تقرير `getStats()` ⇒ أرقام الصوت وحدها (يقبل أي مُكرِّر — يُختبر بمصفوفة) */
export function readAudioStats(entries: Iterable<any>, now = Date.now()): AudioStatSnap {
  const s: AudioStatSnap = { at: now, recv: 0, lost: 0, jitterMs: 0, rttMs: 0, outLoss: null }
  for (const x of entries || []) {
    if (!x || typeof x !== 'object') continue
    const kind = String(x.kind || x.mediaType || '')
    if (kind !== 'audio') {
      if (x.type === 'candidate-pair' && x.nominated && Number(x.currentRoundTripTime) > 0) s.rttMs = Math.round(Number(x.currentRoundTripTime) * 1000)
      continue
    }
    if (x.type === 'inbound-rtp' && !x.isRemote) {
      s.recv += Number(x.packetsReceived) || 0
      s.lost += Math.max(0, Number(x.packetsLost) || 0)
      s.jitterMs = Math.max(s.jitterMs, Math.round((Number(x.jitter) || 0) * 1000))
    } else if (x.type === 'remote-inbound-rtp') {
      const f = Number(x.fractionLost)
      if (Number.isFinite(f)) s.outLoss = Math.max(s.outLoss ?? 0, f)
      if (Number(x.roundTripTime) > 0) s.rttMs = Math.round(Number(x.roundTripTime) * 1000)
    }
  }
  return s
}

export type QualityTone = 'good' | 'warn' | 'bad'
export interface AudioQuality { lossPct: number; outLossPct: number | null; jitterMs: number; rttMs: number; tone: QualityTone; label: string }

/** جودة الفترة بين لقطتين (العدّادات تراكمية) */
export function audioQuality(prev: AudioStatSnap | null, now: AudioStatSnap): AudioQuality {
  const dRecv = prev ? Math.max(0, now.recv - prev.recv) : now.recv
  const dLost = prev ? Math.max(0, now.lost - prev.lost) : now.lost
  const lossPct = dRecv + dLost > 0 ? Math.round((dLost / (dRecv + dLost)) * 1000) / 10 : 0
  const outLossPct = now.outLoss === null ? null : Math.round(now.outLoss * 1000) / 10
  const worst = Math.max(lossPct, outLossPct ?? 0)
  const tone: QualityTone = worst >= 8 || now.jitterMs >= 80 || now.rttMs >= 600 ? 'bad'
    : worst >= 2 || now.jitterMs >= 40 || now.rttMs >= 300 ? 'warn' : 'good'
  return { lossPct, outLossPct, jitterMs: now.jitterMs, rttMs: now.rttMs, tone, label: tone === 'good' ? 'ممتازة' : tone === 'warn' ? 'متقطّعة قليلاً' : 'ضعيفة' }
}

// ── 🧾 سجلّ أحداث المكالمة — لتشخيص البلاغ التالي ─────────────────────────────────
export type CallEventKind = 'renegotiate' | 'ice-restart' | 'ice-state' | 'conn-state' | 'track-ended' | 'net-kick' | 'net-ignored' | 'share-start' | 'share-stop' | 'mic-recovered'
export interface CallEvent { at: number; kind: CallEventKind; peer?: string; detail?: string }
export const CALL_EVENTS_MAX = 60
export function pushCallEvent(list: CallEvent[], ev: CallEvent, max = CALL_EVENTS_MAX): CallEvent[] {
  const next = [...list, ev]
  return next.length > max ? next.slice(next.length - max) : next
}
