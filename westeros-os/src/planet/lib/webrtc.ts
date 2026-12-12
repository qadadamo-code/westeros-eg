'use client'
// 📞 مكالمات صوت وفيديو داخل النظام — نظير-لنظير (P2P) بلا خادم وسيط.
//
// لماذا P2P: الصوت والصورة يمرّان بين الجهازين مباشرة، فلا خادم ميديا نستأجره
// ولا فاتورة تكبر مع عدد الدقائق، والتأخير أقلّ. الثمن أن كل مشارك يرسل نسخة
// لكل نظير، فالعدد المعقول **٢–٤**؛ فوق ذلك يلزم SFU وهو خارج نطاق هذا العمل.
//
// الإشارات (offer/answer/ICE) تمرّ عبر قناة Supabase Realtime **خاصة بالغرفة**
// لا القناة العامة: رسائل ICE عشرات في الثانية، وبثّها لكل متصفحات النظام
// إغراقٌ لا داعي له.
//
// ⚠️ بلا خادم TURN تفشل بعض الشبكات المقيّدة (NAT متناظر، شبكات شركات).
// نستخدم STUN عامة، والحالة تُعرض للمستخدم صراحةً بدل صمتٍ يبدو عطلاً.
const PUBENV: Record<string, string | undefined> = {}
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import { loadSupabase } from './supabaseLazy'
import { roomAsksServer } from './callSeal'
import { senderParams, tuneOpusSdp, type SenderKind, type SenderCap } from './callMedia'
// ⚡ يُحمَّل عند أوّل مكالمة لا في الحزمة الأولى (انظر `supabaseLazy`) — وكل
// استعمالٍ له هنا بعد فتح قناة، أي بعد اكتمال تحميله
let supabase: SupabaseClient | null = null

export type CallMode = 'audio' | 'video'

/**
 * خوادم ICE.
 *
 * STUN يكفي أغلب الشبكات المنزلية. لكن **شبكات الشركات وNAT المتناظر تمنع
 * المسار المباشر تماماً** — وهناك لا حلّ إلا خادم TURN يمرّر الوسائط. هذا
 * ليس عيباً في الكود ولا يُصلَح بتعديله.
 *
 * فالتكوين هنا **بمتغيّرات بيئة**: من يشتري TURN (Twilio · Metered · Cloudflare
 * Calls · coturn ذاتي) يضيف الثلاثة ويعمل فوراً بلا نشر جديد للكود.
 *   NEXT_PUBLIC_TURN_URL=turn:host:3478   (أو قائمة مفصولة بفواصل)
 *   NEXT_PUBLIC_TURN_USER=…
 *   NEXT_PUBLIC_TURN_PASS=…
 */
//
// والأسماء البديلة `NEXT_PUBLIC_TURN_URLS` / `NEXT_PUBLIC_TURN_USERNAME` /
// `NEXT_PUBLIC_TURN_CREDENTIAL` مقبولةٌ أيضاً — هي ما تكتبه أغلب أدلّة المزوّدين.
// ⚠️ ما يبدأ بـ`NEXT_PUBLIC_` يُحقن في الحزمة: الأفضل بيانات مؤقّتة من
// `/api/turn` (Cloudflare · Metered · coturn بسرّ مشترك) — انظر المسار.
const TURN_URLS = (PUBENV.NEXT_PUBLIC_TURN_URL || PUBENV.NEXT_PUBLIC_TURN_URLS || '')
  .split(',').map(s => s.trim()).filter(Boolean)
const TURN_USER = PUBENV.NEXT_PUBLIC_TURN_USER || PUBENV.NEXT_PUBLIC_TURN_USERNAME || ''
const TURN_PASS = PUBENV.NEXT_PUBLIC_TURN_PASS || PUBENV.NEXT_PUBLIC_TURN_CREDENTIAL || ''

export const hasTurn = TURN_URLS.length > 0 && !!TURN_USER && !!TURN_PASS

/**
 * 🆓 **ترحيلٌ عامّ مجاني — شبكةُ أمانٍ أخيرة لا بديلٌ عن TURN مدفوع.**
 *
 * أكثر شكاوى «المكالمة ما بتشتغل / مفيش صوت ولا صورة» سببُها واحد: شبكةٌ
 * مقيّدة (NAT متناظر · واي فاي شركة · بعض شبكات الجوال) لا يعبرها المسار
 * المباشر، وبلا TURN **لا حلّ إطلاقاً** مهما صحّ الكود. وحين لا يكون أيُّ
 * TURN مضبوطاً كانت المكالمة تفشل صامتةً عند مَن شبكتُه كذلك.
 *
 * فهذه خوادم `openrelay` العامة من Metered — مجانية وبلا حساب، ونستعملها
 * **فقط حين لا يوجد بديلٌ مضبوط**. وحدُّها يُقال بصراحة: طاقتها مشتركة مع
 * العالم كلّه فقد تبطؤ أو تزدحم، والجودة المضمونة تحتاج TURN خاصاً
 * (`NEXT_PUBLIC_TURN_*` أو `METERED_API_KEY`).
 *
 * 🔒 وهي **لا تقرأ شيئاً**: وسائط WebRTC مشفّرة طرفاً لطرف (DTLS-SRTP)،
 * وخادمُ الترحيل يمرّر حزماً معمّاة لا يفكّها. والإيقاف بضبط
 * `NEXT_PUBLIC_DISABLE_PUBLIC_TURN=1` لمن أراد ألّا يمرّ شيءٌ بطرفٍ ثالث.
 */
const PUBLIC_TURN: RTCIceServer[] = [
  { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turns:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  // TCP صريحاً — شبكاتٌ تحجب UDP كلّه (واي فاي شركات/فنادق) تمرّ منه
  { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
]
const PUBLIC_TURN_OFF = PUBENV.NEXT_PUBLIC_DISABLE_PUBLIC_TURN === '1'
/** هل نعتمد الآن على الترحيل العامّ؟ يُعرض للمستخدم صراحةً لا يُخبَّأ */
export const usingPublicTurn = !hasTurn && !PUBLIC_TURN_OFF

const STUN_ICE: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: ['stun:stun.cloudflare.com:3478'] },
]
const BASE_ICE: RTCIceServer[] = [
  ...STUN_ICE,
  ...(hasTurn ? [{ urls: TURN_URLS, username: TURN_USER, credential: TURN_PASS }] : []),
  ...(usingPublicTurn ? PUBLIC_TURN : []),
]

/**
 * الخوادم الفعّالة الآن. تُملأ من `/api/turn` عند الإقلاع إن كان مزوّد TURN
 * مضبوطاً على الخادم — ويبقى الثابت أساساً تحتها.
 *
 * لماذا متغيّر لا ثابت؟ لأن بيانات TURN المؤقّتة تُجلب من الخادم لا تُحقَن في
 * الحزمة: مفتاح الحساب لا يجوز أن يصل المتصفح. انظر `/api/turn`.
 */
export let ICE_SERVERS: RTCIceServer[] = [...BASE_ICE]
/** هل صار لدينا TURN فعلاً (ثابتاً كان أو مجلوباً أو عامّاً)؟ */
export let turnReady = hasTurn || usingPublicTurn
/** ترحيلٌ **خاصّ** بنا (مدفوع أو ذاتيّ) — أوثق من العامّ */
export let ownTurnReady = hasTurn

let icePromise: Promise<void> | null = null
let iceLoadedAt = 0
/**
 * ⏳ بيانات TURN المؤقّتة **تنتهي صلاحيتها** (ساعات). كان الوعد يُحفظ مرّة لكل
 * تبويب إلى الأبد، فتبويبٌ مفتوحٌ منذ الصباح يبدأ مكالمة العصر ببياناتٍ منتهية
 * — يرفضها خادم الترحيل فتفشل المكالمة على الشبكات المقيّدة وحدها، وهو أصعب
 * عطلٍ يُفهم. نُعيد الجلب بعد ساعة.
 */
const ICE_TTL_MS = 60 * 60e3

/**
 * يجلب بيانات TURN. يُستدعى قبل إنشاء أي اتصال — وفشلُه لا يمنع المكالمة:
 * نكمل بما هو مضبوط (STUN + الثابت/العامّ).
 */
export function loadIceServers(): Promise<void> {
  if (icePromise && Date.now() - iceLoadedAt < ICE_TTL_MS) return icePromise
  iceLoadedAt = Date.now()
  icePromise = (async () => {
    try {
      const res = await fetch('/api/turn', { cache: 'no-store' })
      const d = await res.json().catch(() => ({}))
      if (d?.ok && Array.isArray(d.servers) && d.servers.length) {
        // 🥇 الخاصّ **أولاً**، و**بلا الترحيل العامّ** تحته: كثرة الخوادم تُبطئ
        // جمع المرشّحات (فايرفوكس يحذّر فوق خمسة)، والعامّ المزدحم لا يضيف
        // شيئاً متى وُجد خاصٌّ يعمل.
        ICE_SERVERS = [
          ...(d.servers as RTCIceServer[]),
          ...STUN_ICE,
          ...(hasTurn ? [{ urls: TURN_URLS, username: TURN_USER, credential: TURN_PASS }] : []),
        ]
        turnReady = true
        ownTurnReady = true
      } else {
        // فشلٌ مؤقّت: لا نحفظه ساعةً كاملة — المحاولة التالية بعد دقيقة
        iceLoadedAt = Date.now() - ICE_TTL_MS + 60e3
      }
    } catch {
      iceLoadedAt = Date.now() - ICE_TTL_MS + 60e3
    }
  })()
  return icePromise
}

export interface SignalMsg {
  // `end_all` = صاحب الاجتماع أنهاه للجميع — يخرج كل من في الغرفة
  // `lower_hand` = صاحب الاجتماع أنزل يد مشاركٍ (`to`)
  // `talk` / `clip` = اللاسلكي («الووكي توكي»): بدء/نهاية الإرسال، ومقطعٌ مسجَّل وصل الخادم
  // `live` = «صوتك مسموع»: رسالة تطبيقٍ في البثّ الحيّ (تعليقٌ حُفظ · قلوب · «حدّث الحالة»)
  // `mod` = 🛡️ **نكزة** أدوات المضيف (`lib/meetModeration`): «اسأل الخادم عن حالتك» — بلا أيّ سلطة؛
  //   الجهاز يطبّق ما يقوله الخادم وحده. `kick`/`mute_all` القديمان يُعاملان نكزةً كذلك
  // `najm` = 🤖 «نجم في الاجتماع» (`lib/najmMeet/meeting.NajmSignal` في `data`): حضوره · سطر تفريغ · ردّه · بطاقة تقرير
  // `meet_time` = ⏱️ **نكزة** «مُدِّد الاجتماع — اقرأ موعد النهاية من الخادم» (بلا سلطة؛ `MeetingTimeKeeper`)
  t: 'hello' | 'welcome' | 'offer' | 'answer' | 'ice' | 'bye' | 'state' | 'chat' | 'end_all' | 'lower_hand' | 'talk' | 'clip' | 'live' | 'kick' | 'mute_all' | 'mod' | 'najm' | 'view' | 'meet_time'
  from: string
  fromName?: string
  to?: string
  /** جلسة المُرسِل في هذه الغرفة — تتغيّر بإعادة الدخول، فيُعرف أن اتصاله القديم ميت */
  sid?: string
  /** معرّف اتصال المُرسِل (RTCPeerConnection) — يفصل رسائل اتصالٍ قديم عن الجديد */
  gen?: string
  /** في الإجابة: `gen` العرض الذي تجيب عنه — إجابةٌ لعرضٍ قديم تُهمَل */
  ack?: string
  /** عرض إعادة ICE — على الاتصال نفسه لا جديد */
  restart?: boolean
  sdp?: RTCSessionDescriptionInit
  candidate?: RTCIceCandidateInit
  /** حالة المشارك: كتم/كاميرا/رفع يد */
  muted?: boolean
  camOff?: boolean
  hand?: boolean
  /** ✋ لحظة رفع اليد — ترتيب «طلبات الكلام» بأسبقيّتها كـMeet */
  handAt?: string
  sharing?: boolean
  recording?: boolean
  /** 📱 التطبيق في الخلفية على الجوال — مايكه متوقّف غالباً */
  bg?: boolean
  text?: string
  at?: string
  /** 🎙️ يرسل الآن (اللاسلكي/صوت الألعاب) */
  talking?: boolean
  /** 📼 معرّف مقطعٍ محفوظ (اللاسلكي) */
  clip?: string
  /** 🔴 مشغول — لا يُزعَج (حضور اللاسلكي) */
  busy?: boolean
  /** الغرفة ممتلئة عند المُرسِل (صوت الألعاب — شبكةٌ صغيرة بسقف) */
  full?: boolean
  /** 🎙️ «صوتك مسموع»: دور المُرسِل المُعلَن (`stage` · `viewer`) — يُطابَق بقائمة الخادم */
  role?: string
  /** 🔗 «صوتك مسموع»: أسقطتُ اتصالي بك لأعيد ربطه (تغيّر دورك/دوري) — أسقِط طرفك أيضاً */
  relink?: boolean
  /** 🎙️ «صوتك مسموع»: حمولة رسالة التطبيق (`t: 'live'`) */
  data?: unknown
  /** 👁️ (meeting-v3) ما يطلبه المُرسِل من كل نظير لصورته: `high` · `low` · `off` — `callPerf.wantedViews` */
  view?: Record<string, 'high' | 'low' | 'off'>
}

export interface SignalChannel {
  send: (msg: SignalMsg) => void
  leave: () => void
  /** هل القناة مشتركة الآن؟ — «لا خادم إشارات» يُقال للمستخدم لا يُترك صمتاً */
  isReady: () => boolean
}

/**
 * قناة إشارات لغرفة واحدة.
 *
 * 🐞 **سبب «المكالمة ما بتوصل» المتقطّع.** كانت التحية (`hello`) تُرسَل فور
 * `subscribe()` **قبل** اكتمال الاشتراك: supabase-js يمرّرها عبر REST فتصل
 * الآخرين، فيردّون فوراً بالعرض — والقادم الجديد لم يشترك بعد فيضيع العرض،
 * ولا شيء يعيده. الآن: لا يُرسَل شيء قبل `SUBSCRIBED` (يُحفظ في طابور)، و
 * `onReady` يُنادى عند كل اشتراك **وإعادة اشتراك** (انقطاع الشبكة أو تبديلها)
 * فتُعاد التحية وتُستأنف المصافحة. وقناةٌ أُغلقت رغماً عنّا تُبنى من جديد.
 *
 * 🐞 **وإعادة الاتصال بالشخص نفسه فوراً.** `supabase.channel(اسم)` **يُعيد
 * القناة القائمة** بنفس الاسم إن وُجدت، وإزالتها غير متزامنة — فمكالمةٌ ثانية
 * لنفس الزميل (نفس الغرفة `dm-أ-ب`) بعد إنهاء الأولى بلحظة كانت تستلم قناةً
 * تُغلق الآن، و`subscribe()` الثاني عليها يرمي «subscribe multiple times»:
 * لا إشارات إطلاقاً. فالقناة هنا **مشتركة لكل غرفة** بعدّاد، والفتح الجديد
 * ينتظر اكتمال إغلاق القديمة.
 */
interface RoomSig {
  /** 🔒 مُحلِّلٌ خاصّ لاسم القناة (صوت الألعاب · اللاسلكي) — اسمٌ مختوم من الخادم بعد فحص العضوية */
  resolve?: () => Promise<string | null | 'denied'>
  ch: RealtimeChannel | null
  ready: boolean
  queue: SignalMsg[]
  msgs: Set<(m: SignalMsg) => void>
  readies: Set<() => void>
  removeTimer: ReturnType<typeof setTimeout> | null
}
const sigRooms = new Map<string, RoomSig>()
const sigClosing = new Map<string, Promise<unknown>>()

/**
 * 🔒 اسم قناة الإشارات. غرف الاجتماعات (`mt-`) تسأل الخادم (`/api/calls/room`):
 * غرفة اجتماعٍ إداري لها اسمٌ مختوم يُسلَّم للإدارة وحدها، وغير الإدارة يُرفض
 * (`denied`). تعذّر السؤال ⇒ `null` فتُعاد المحاولة — لا رجوع لاسمٍ غير متحقَّق.
 */
async function signalChannelName(room: string): Promise<string | null | 'denied' | 'kicked'> {
  // 🔒 الغرف العادية: اسمٌ مختوم من الخادم حين `NEXT_PUBLIC_CALL_SEAL=1` (`lib/callSeal`) — وإلا كما كانت
  if (!roomAsksServer(room)) return `call-${room}`
  try {
    const res = await fetch(`/api/calls/room?room=${encodeURIComponent(room)}`, { cache: 'no-store' })
    // 🚪 أخرجه المضيف من هذا الاجتماع (`lib/meetModeration`) — لا عودة
    if (res.status === 403) return (await res.json().catch(() => null))?.error === 'kicked' ? 'kicked' : 'denied'
    if (!res.ok) return null
    const d = await res.json().catch(() => null)
    return typeof d?.channel === 'string' && d.channel.startsWith('call-') ? d.channel : null
  } catch { return null }
}

function openSig(room: string, entry: RoomSig): void {
  const wait = Promise.all([sigClosing.get(room) || Promise.resolve(), loadSupabase(), entry.resolve ? entry.resolve().catch(() => null) : signalChannelName(room)])
  void wait.then(([, client, name]) => {
    supabase = client
    if (sigRooms.get(room) !== entry || entry.ch) return
    if (name === 'denied' || name === 'kicked') {
      // 🔒 اجتماعٌ إداري وأنا لست من الإدارة، أو 🚪 أخرجني المضيف — لا قناة إطلاقاً
      try { window.dispatchEvent(new CustomEvent('crm:call-room-denied', { detail: { room, reason: name } })) } catch { /* */ }
      return
    }
    if (!name) {
      setTimeout(() => { if (sigRooms.get(room) === entry && !entry.ch) openSig(room, entry) }, 2000)
      return
    }
    const sb = client
    const c = sb.channel(name, { config: { broadcast: { self: false } } })
    entry.ch = c
    c.on('broadcast', { event: 'sig' }, (m: any) => {
      const p = m?.payload as SignalMsg
      if (p && p.t) entry.msgs.forEach(h => { try { h(p) } catch { /* معالجٌ تالف لا يُسقط غيره */ } })
    })
    try {
      c.subscribe((status) => {
        if (sigRooms.get(room) !== entry || entry.ch !== c) return
        if (status === 'SUBSCRIBED') {
          entry.ready = true
          for (const q of entry.queue.splice(0)) { try { void c.send({ type: 'broadcast', event: 'sig', payload: q }) } catch { /* offline */ } }
          entry.readies.forEach(r => { try { r() } catch { /* */ } })
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          // supabase-js يعيد الانضمام وحده — نوقف الإرسال المباشر حتى يعود
          entry.ready = false
        } else if (status === 'CLOSED') {
          // أُغلقت رغماً عنّا — نبنيها من جديد بعد لحظة
          entry.ready = false
          entry.ch = null
          sigClosing.set(room, sb.removeChannel(c).catch(() => {}).finally(() => sigClosing.delete(room)))
          setTimeout(() => { if (sigRooms.get(room) === entry) openSig(room, entry) }, 2000)
        }
      })
    } catch {
      // قناةٌ بنفس الاسم لا تزال تُغلق — نعيد المحاولة بعد لحظة
      entry.ch = null
      setTimeout(() => { if (sigRooms.get(room) === entry) openSig(room, entry) }, 1000)
    }
  }).catch(() => {
    // تعذّر تنزيل عميل Supabase (شبكة) — نعيد المحاولة كما مع قناةٍ لا تزال تُغلق
    setTimeout(() => { if (sigRooms.get(room) === entry && !entry.ch) openSig(room, entry) }, 1000)
  })
}

export function joinSignal(
  room: string, onMsg: (m: SignalMsg) => void, onReady?: () => void,
  opts: { resolve?: () => Promise<string | null | 'denied'> } = {},
): SignalChannel {
  let entry = sigRooms.get(room)
  if (entry) {
    if (entry.removeTimer) { clearTimeout(entry.removeTimer); entry.removeTimer = null }
  } else {
    entry = { resolve: opts.resolve, ch: null, ready: false, queue: [], msgs: new Set(), readies: new Set(), removeTimer: null }
    sigRooms.set(room, entry)
    openSig(room, entry)
  }
  const e = entry
  e.msgs.add(onMsg)
  if (onReady) {
    e.readies.add(onReady)
    if (e.ready) setTimeout(() => { if (e.readies.has(onReady)) onReady() }, 0)
  }
  let left = false

  return {
    isReady: () => e.ready,
    send: (msg: SignalMsg) => {
      if (left) {
        // `bye` بعد المغادرة مسموح (يخرج قبل الإغلاق) — غيره لا
        if (msg.t !== 'bye') return
      }
      if (!e.ready || !e.ch) {
        // الطابور محدود: ICE قديمٌ بلا قيمة، والتحية تُعاد عند الاشتراك أصلاً
        e.queue.push(msg)
        if (e.queue.length > 200) e.queue.splice(0, e.queue.length - 200)
        return
      }
      try { void e.ch.send({ type: 'broadcast', event: 'sig', payload: msg }) } catch { e.queue.push(msg) }
    },
    leave: () => {
      if (left) return
      left = true
      e.msgs.delete(onMsg)
      if (onReady) e.readies.delete(onReady)
      if (e.msgs.size) return
      // مهلةٌ قصيرة: `bye` الأخيرة تخرج، ودخولٌ فوري جديد (وضع التطوير أو
      // إعادة الاتصال) يستعيد القناة نفسها بدل إغلاقها وفتحها
      if (e.removeTimer) clearTimeout(e.removeTimer)
      e.removeTimer = setTimeout(() => {
        if (e.msgs.size || sigRooms.get(room) !== e) return
        sigRooms.delete(room)
        const c = e.ch
        e.ch = null
        e.ready = false
        if (c && supabase) sigClosing.set(room, supabase.removeChannel(c).catch(() => {}).finally(() => sigClosing.delete(room)))
      }, 400)
    },
  }
}

/** مفتاح غرفة ثابت لنفس الطرفين مهما بدأ أيّهما — الترتيب يضمن التطابق */
export const roomForPair = (a: string, b: string) => `dm-${[a, b].sort().join('-')}`
export const roomForChannel = (channelId: string) => `ch-${channelId}`

/**
 * من يبدأ العرض (offer)؟ الأصغر معرّفاً — قاعدة حتمية يتفق عليها الطرفان بلا
 * تفاوض. بدونها يرسل كلاهما عرضاً في اللحظة نفسها فيقع تضارب (glare) وتفشل
 * المصافحة أو تتأخر دورة كاملة.
 */
export const isInitiator = (me: string, peer: string) => me < peer

export function newPeer(): RTCPeerConnection {
  return new RTCPeerConnection({ iceServers: ICE_SERVERS, iceCandidatePoolSize: 4 })
}

export const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true, noiseSuppression: true, autoGainControl: true,
}
export const VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 }, facingMode: 'user',
}

export interface LocalMedia {
  stream: MediaStream
  hasAudio: boolean
  hasVideo: boolean
  /** سبب فشل الفيديو — يُعرض للمستخدم بدل صمتٍ يبدو عطلاً */
  videoError?: string
  audioError?: string
}

const deviceError = (e: any): string => {
  const n = String(e?.name || '')
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'رُفض الإذن من المتصفح'
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'لا يوجد جهاز متاح'
  if (n === 'NotReadableError' || n === 'AbortError') return 'الجهاز مشغول ببرنامج أو تبويب آخر'
  return String(e?.message || e || 'خطأ غير معروف')
}

/** طلب الكاميرا وحدها — يُستدعى أيضاً عند تشغيلها **أثناء** المكالمة */
export async function getCameraTrack(opts: { deviceId?: string; facingMode?: 'user' | 'environment' } = {}): Promise<MediaStreamTrack> {
  const video: MediaTrackConstraints = opts.deviceId
    ? { ...VIDEO_CONSTRAINTS, facingMode: undefined, deviceId: { exact: opts.deviceId } }
    : opts.facingMode ? { ...VIDEO_CONSTRAINTS, facingMode: { ideal: opts.facingMode } } : VIDEO_CONSTRAINTS
  const s = await navigator.mediaDevices.getUserMedia({ video, audio: false })
  const t = s.getVideoTracks()[0]
  if (!t) throw new Error('لم تُعِد الكاميرا مساراً')
  // تلميح المحتوى يجعل المُرمِّز يفضّل وضوح الوجه على نعومة الحركة
  try { t.contentHint = 'motion' } catch { /* متصفح قديم */ }
  return t
}

/**
 * 🎙️ طلب الميكروفون وحده — يُستدعى أيضاً عند **استرجاعه أثناء المكالمة**.
 *
 * مسارُ الصوت قد **ينتهي في منتصف المكالمة** بلا خطأ ولا رسالة: نزعُ سمّاعة
 * سلكية، انقطاعُ بلوتوث، أو استيلاء برنامجٍ آخر على الجهاز. عندها يبقى
 * المُرسِل يبثّ مساراً ميتاً إلى الأبد — «صوتي راح فجأة» وأحدٌ لا يعرف لماذا.
 * الاسترجاع طلبُ مسارٍ جديد ثم `replaceTrack` بلا إعادة تفاوض.
 */
export async function getMicTrack(deviceId?: string): Promise<MediaStreamTrack> {
  const s = await navigator.mediaDevices.getUserMedia({
    audio: deviceId ? { ...AUDIO_CONSTRAINTS, deviceId: { exact: deviceId } } : AUDIO_CONSTRAINTS,
  })
  const t = s.getAudioTracks()[0]
  if (!t) throw new Error('لم يُعِد الميكروفون مساراً')
  return t
}

/**
 * أذونات الميديا — **كل جهاز على حدة**.
 *
 * ⚠️ هذا أهمّ تغيير هنا: طلبهما في نداء واحد يعني أن فشل الكاميرا (مشغولة
 * بتبويب آخر، أو مرفوضة وحدها) **يُسقط الصوت معه**، فتنهار المكالمة كلها بلا
 * سبب مفهوم. الطلب المنفصل يُبقي المكالمة صوتيةً على الأقل، ويقول ما الذي فشل.
 */
export async function getLocalMedia(mode: CallMode): Promise<LocalMedia> {
  const stream = new MediaStream()
  let hasAudio = false, hasVideo = false
  let audioError: string | undefined, videoError: string | undefined

  try {
    const a = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS })
    for (const t of a.getAudioTracks()) { stream.addTrack(t); hasAudio = true }
  } catch (e) { audioError = deviceError(e) }

  if (mode === 'video') {
    try {
      stream.addTrack(await getCameraTrack())
      hasVideo = true
    } catch (e) { videoError = deviceError(e) }
  }

  return { stream, hasAudio, hasVideo, audioError, videoError }
}

/**
 * جودة الإرسال. بلا ضبط يختار المتصفح معدّلاً محافظاً جداً مع أول اهتزاز في
 * الشبكة **ولا يعود** يرفعه، فتبقى الصورة ضبابية بقيّة المكالمة.
 */
export async function tuneSender(sender: RTCRtpSender, kind: SenderKind, cap?: SenderCap) {
  // 🎚️ المعاملات من `lib/callMedia.senderParams`: الصوت أولويةٌ عالية دائماً، والشاشة سقفٌ
  // و١٥ إطاراً و`maintain-resolution` — كانت تُرسَل بإعدادات الكاميرا فيجوع الصوت على رفعٍ ضعيف
  let base: RTCRtpSendParameters
  try { base = sender.getParameters() } catch { return }
  try {
    await sender.setParameters(senderParams(base as any, kind, cap) as any)
  } catch {
    // متصفحٌ لا يعرف `priority`/`networkPriority` ⇒ السقوف وحدها
    try {
      const p: any = senderParams(sender.getParameters() as any, kind, cap)
      for (const e of p.encodings || []) { delete e.priority; delete e.networkPriority }
      await sender.setParameters(p)
    } catch { /* بعض المتصفحات لا تسمح بالضبط — لا يمنع المكالمة */ }
  }
}

/** 🎙️ وصفٌ محلّي بـOpus مضبوط (FEC · بلا DTX) — وإن رفضه المتصفح فالأصليّ كما هو */
export async function setLocalTuned(pc: RTCPeerConnection, desc: RTCSessionDescriptionInit): Promise<RTCSessionDescriptionInit> {
  const tuned: RTCSessionDescriptionInit = { type: desc.type, sdp: tuneOpusSdp(desc.sdp || '') }
  try { await pc.setLocalDescription(tuned); return tuned } catch {
    await pc.setLocalDescription(desc)
    return desc
  }
}

/**
 * ربط مسار بعنصر ميديا مع **إعادة محاولة التشغيل**.
 * `play()` قد تُرفض بسياسة التشغيل التلقائي، والرفض المبتلَع يعني صمتاً أبدياً
 * بلا أي مؤشّر. نُعيد المحاولة عند أول لمسة من المستخدم.
 */
export function attachMedia(el: HTMLMediaElement | null, stream?: MediaStream | null): void {
  if (!el) return
  if (!stream) { el.srcObject = null; return }
  if (el.srcObject !== stream) el.srcObject = stream
  const tryPlay = () => el.play().catch(() => {})
  tryPlay()
  const once = () => { tryPlay(); document.removeEventListener('pointerdown', once) }
  document.addEventListener('pointerdown', once, { once: true })
}

/** وصف بشري لحالة الاتصال — يُعرض بدل ترك المستخدم أمام شاشة سوداء */
export function connectionLabel(state: RTCPeerConnectionState | 'new'): string {
  switch (state) {
    case 'connected': return 'متصل'
    case 'connecting': return 'جارٍ الاتصال…'
    case 'disconnected': return 'انقطع مؤقتاً…'
    case 'failed': return 'تعذّر الاتصال — قد تمنعه شبكتك'
    case 'closed': return 'انتهت'
    default: return 'بانتظار الطرف الآخر…'
  }
}

/**
 * 🔗 يدمج مساراً بعيداً وصل في مجرى النظير الواحد.
 *
 * 🐞 **«يسمعني ولا أسمعه».** طرف الإجابة يركّب مساراته بـ`replaceTrack` على
 * خطوط العرض، فلا يحمل مُرسِله أيّ مجرى (`msid`) — فيصل `ontrack` عند العارض
 * و`ev.streams` فارغة، مرّةً للصوت ومرّةً للفيديو. كان الكود يبني لكلٍّ منهما
 * مجرىً جديداً **يدهس الذي قبله**، فيبقى مجرى الفيديو وحده ويضيع الصوت.
 * الآن: مسارٌ لكل نوع في مجرىً واحد، ونسخةٌ جديدة من المجرى كي ترسم الواجهة.
 */
export function mergeRemoteTrack(current: MediaStream | undefined, track: MediaStreamTrack, fromEvent?: MediaStream): MediaStream {
  const tracks = [
    ...(current?.getTracks() || []).filter(t => t.kind !== track.kind && t.readyState !== 'ended'),
    ...(fromEvent?.getTracks() || []).filter(t => t.kind !== track.kind),
    track,
  ]
  const uniq = tracks.filter((t, i) => tracks.findIndex(x => x.id === t.id) === i)
  return new MediaStream(uniq)
}

/** 🔈 اختيار السمّاعة (سماعة الأذن/مكبّر/بلوتوث) — حيث يدعمه المتصفح */
export const canPickSpeaker = typeof window !== 'undefined'
  && typeof (HTMLMediaElement.prototype as any).setSinkId === 'function'

export async function setSpeaker(el: HTMLMediaElement | null, deviceId: string): Promise<void> {
  if (!el || !deviceId || !canPickSpeaker) return
  try { await (el as any).setSinkId(deviceId) } catch { /* جهازٌ غير متاح */ }
}

/**
 * 🖥️ مشاركة الشاشة — **كشفُ الميزة لا اسم الجهاز**.
 *
 * سفاري iOS لا يملك `getDisplayMedia` إطلاقاً، وكروم أندرويد لا يملكها أو
 * يرفضها. الزرّ يبقى ظاهراً في كل مكان، وعند عدم الدعم يشرح بالعربية أن متصفح
 * الهاتف لا يسمح وأن المشاركة من اللابتوب — بدل زرٍّ مختفٍ لا يُعرف لماذا.
 *
 * 📦 داخل تطبيق Capacitor (`capacitor.config.ts`) الـWebView لا يملكها أيضاً.
 * مشاركةٌ من التطبيق تحتاج إضافةً أصلية: أندرويد `MediaProjection` مع خدمة
 * أمامية (`foregroundServiceType="mediaProjection"`) تُسلّم الإطارات لمسار
 * WebRTC أصلي؛ وiOS امتداد «Broadcast Upload Extension» عبر ReplayKit مع
 * App Group يمرّر الإطارات للتطبيق. لا تُضاف هنا — تبعيةٌ أصلية وبناءٌ جديد.
 */
export const canShareScreen = typeof navigator !== 'undefined'
  && typeof (navigator.mediaDevices as any)?.getDisplayMedia === 'function'
