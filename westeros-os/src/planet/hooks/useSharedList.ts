'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import { learnServerClock } from '@planet/lib/clockSkew'
import { broadcastSync, subscribeSync } from '@planet/lib/realtime'
import { safeSetItem, setEvictionShield } from '@planet/lib/storageGuard'
import { guardMessage } from '@planet/lib/writeGuard'
import { applyPatchOps, diffAsPatchOps, type PatchOp } from '@planet/lib/patchOps'
import { compactBase, type WireOp } from '@planet/lib/patchMerge'
import { isTransientStatus, retryDelayMs, SAVE_RETRY_DELAYS } from '@planet/lib/saveRetry'
import { jsonRequestBody } from '@planet/lib/jsonBody'
import { surfaceServerMessage } from '@planet/lib/serverMessage'
import { purgeSharedKeyCache, onGuestFrozenDenial, GUEST_FROZEN_DENIAL } from '@planet/lib/security/staffCachePurge'

const cacheKey = (k: string) => `shared_${k}`

/**
 * 🩹 القيمة التي يبدأ بها **مشترك جديد**: بصمة المركز أولاً ثم الكاش المحلي.
 *
 * 🔴 هذا هو عطل «جلسات التصوير تظهر على الموقع ولا تظهر على التطبيق»:
 * الكاش `shared_*` **قابل للإخلاء** عند امتلاء التخزين المحلي (وهو أضيق في
 * WebView التطبيق)، فيُمحى `shared_production` لإفساح مكانٍ لمفتاح آخر.
 * ثم تفتح الصفحة فتبدأ فارغة، ويرى الجلبُ أن **البصمة لم تتغيّر** فلا يوزّع
 * شيئاً على أحد — والمحرّك العالمي في التخطيط يُبقي المركز حيّاً ببصمته طوال
 * الجلسة. النتيجة: صفحةٌ فارغة **لا يُصلحها تحديثٌ ولا إعادة فتح**، والخادم
 * سليمٌ تماماً. والمركز يعرف القيمة الصحيحة — فليُقرأ منه.
 */
const EMPTY_LIST: unknown[] = []
/** القيمة الابتدائية لرسمٍ أوّل — بلا إنشاء مركز (`hubOf`) ولا أثرٍ جانبي؛ نفس مصدر `initialFor` بالمرجع نفسه */
function peekInitial(key: string): unknown[] {
  if (!key) return EMPTY_LIST
  return initialFor(key, hubs.get(key)?.sig || '')
}

function initialFor(key: string, hubSig: string): unknown[] {
  if (hubSig) {
    const v = parseShared(key, hubSig)
    if (v) return v
  }
  try {
    const c = parseShared(key, localStorage.getItem(cacheKey(key)) || 'null')
    if (c) return c
  } catch { /* لا كاش */ }
  // مرجعٌ واحد للفراغ (كالمصفوفة الواحدة التي يوزّعها المركز على كل النسخ) — `[]` جديدةٌ في كل نداء كانت تجعل
  // كل تركيبٍ لمفتاحٍ فارغ «قيمةً مختلفة» فيضبط الحالة
  return EMPTY_LIST
}

/**
 * ⚡ **تحليلٌ واحد لكل نصّ — ومصفوفةٌ واحدة لكل النسخ.**
 *
 * كل نسخةٍ من الهوك كانت تحلّل الكاش لنفسها عند التركيب: الجرس والقائمة
 * والشريط السفلي وشريط الصفحة والبوب-آب… ثماني نسخٍ تحلّل `notification_reads`
 * (آلاف الصفوف) ثماني مرّات في الإطار نفسه — أطول مهمّةٍ عند فتح أي صفحة. ثم
 * تحمل كلٌّ منها مصفوفةً **مختلفة المرجع** بالمحتوى نفسه، فلا تتشارك أي حسابٍ
 * مبنيٍّ عليها حتى يأتي أوّل جلبٍ ناجح. الآن: نفس النصّ ⇒ نفس المصفوفة — وهو
 * بالضبط ما يحدث أصلاً بعد الجلب (المركز يوزّع مصفوفةً واحدة على الجميع).
 */
const parsedInitial = new Map<string, { src: string; val: unknown[] }>()
function parseShared(key: string, src: string): unknown[] | null {
  const c = parsedInitial.get(key)
  if (c && c.src === src) return c.val
  try {
    const v = JSON.parse(src)
    if (!Array.isArray(v)) return null
    parsedInitial.set(key, { src, val: v })
    return v
  } catch { return null }
}

// 🔍 سبب آخر فشل كتابة — تعرضه الواجهة بدل «تعذّر الحفظ» المبهمة، فيُعرف
// العطل من أول بلاغ بدل تخمينه.
let lastError = ''
export const lastSharedListError = () => lastError

/**
 * 📣 كتابةٌ رُفضت أو لم تصل — **يجب أن يعرفها المستخدم فوراً**.
 *
 * كان الفشل يمرّ صامتاً: الشاشة تُظهر ما كتبه، والخادم لا يعرف عنه شيئاً، ثم
 * تمحوه أول نبضة مزامنة. فيظنّ المستخدم أن النظام «حذف بياناته» بينما هي لم
 * تُحفَظ أصلاً. التنبيه يطول عمداً (٨ ثوانٍ) لأن رسالته قرارٌ لا إشعار عابر.
 */
let lastBlockedAt = 0
function notifyWriteBlocked(msg: string) {
  if (typeof window === 'undefined') return
  // كتابةٌ واحدة قد تُطلق عدة نسخ من الهوك — تنبيه واحد يكفي
  if (Date.now() - lastBlockedAt < 3000) return
  lastBlockedAt = Date.now()
  import('react-hot-toast')
    .then(m => m.default.error(msg, { duration: 8000, id: 'shared-write-blocked' }))
    .catch(() => { try { console.warn(msg) } catch {} })
}

export { surfaceServerMessage }

// ── 🩺 صحّة القراءة على مستوى النظام ───────────────────────────────────────
// «البيانات ظاهرة على المتصفح ومش ظاهرة على التطبيق» سببها في الغالب أن جهازاً
// يقرأ بنجاح والآخر لا — والثاني **لا يقول ذلك**: يعرض كاشه القديم أو فراغاً
// و`loaded` يصير `true` فتقول الصفحة «لا توجد بيانات». فيظنّ المستخدم أنها
// حُذفت. نعدّ الأعطال مركزياً ونعرضها لافتةً صريحة.
//
// 🧯 **اللافتة الحمراء لا تظهر لعطلٍ عابر.** بلاغ المالك: «الشريط الأحمر صار ييجي
// كتير». كانت دفعةُ قراءةٍ واحدة فاشلة (٣٠ مفتاحاً في طلبٍ واحد) تُعَدّ ٣٠ عطلاً ⇒
// تجاوزت العتبة (٢) من ضربةٍ واحدة. الآن نعدّ **نوبات** لا مفاتيح: عطلٌ واحد كل
// ٤ ثوانٍ على الأكثر، واللافتة تحتاج ٣ نوبات بلا أي نجاح لمدّة ٣٠ ثانية (أو
// انقطاعاً يُعلنه الجهاز نفسه). البيانات لم تتأثّر بهذا يوماً: العطل لا يُقرأ فراغاً.
let readErrors = 0
// بداية الجلسة تُعَدّ «آخر نجاح» — فلا تظهر اللافتة من أوّل ثوانٍ متعثّرة بعد الفتح
let readOkAt = typeof window !== 'undefined' ? Date.now() : 0
let lastErrAt = 0
const ERR_EPISODE_MS = 4000
const DOWN_AFTER_MS = 30000
const healthListeners = new Set<(down: boolean) => void>()
const deviceOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false
const isDown = () => readErrors >= 1 && (deviceOffline() || (readErrors >= 3 && Date.now() - readOkAt > DOWN_AFTER_MS))
function noteRead(ok: boolean) {
  const was = isDown()
  if (ok) { readErrors = 0; readOkAt = Date.now() }
  else if (Date.now() - lastErrAt >= ERR_EPISODE_MS) { readErrors++; lastErrAt = Date.now() }
  const now = isDown()
  if (now !== was) healthListeners.forEach(fn => fn(now))
  if (now) scheduleRecovery()
}

// 🔁 **اللافتة لا تعلق بعد عطلٍ عابر.** بلاغ المالك (آيفون): «تعذّر الاتصال بالخادم»
// والإنترنت شغّال. iOS يوقظ التطبيق من الخلفية قبل أن تجهز الشبكة، فتفشل أوّل
// قراءات العودة فتظهر اللافتة — ثم لم يكن ما يُنزلها إلا قراءةُ **محتوى** ناجحة،
// والنبضة لا تجلب محتوىً إلا لمفتاحٍ تغيّر؛ فإن لم يتغيّر شيء بقيت اللافتة حتى
// الجولة الكاملة (٢٠ دقيقة). الآن: (١) نبضة البصمات الناجحة نفسها تُثبت أن الخادم
// متاح، (٢) ما دامت اللافتة ظاهرة نعيد المحاولة كل بضع ثوانٍ بجولةٍ كاملة،
// (٣) العودة من الخلفية وعودة الشبكة (`online`) تنتظران لحظةً قبل النبضة.
let recoveryTimer: ReturnType<typeof setTimeout> | null = null
const RECOVERY_MS = 4000
function scheduleRecovery() {
  if (recoveryTimer || typeof window === 'undefined') return
  recoveryTimer = setTimeout(() => {
    recoveryTimer = null
    if (!isDown()) return
    const active: string[] = []
    for (const [key, h] of hubs) if (h.listeners.size) active.push(key)
    if (active.length) { for (const key of active) hubOf(key).backoffUntil = 0; sweepAll(active) }
    else void pollTick(true)
    // ما زالت معطّلة بعد الجولة؟ يُعاد الجدول من `noteRead` نفسها، وإلا فمرّةً أخرى هنا
    setTimeout(() => { if (isDown()) scheduleRecovery() }, RECOVERY_MS)
  }, RECOVERY_MS)
}
/** يشترك في حالة الاتصال بالخادم — يُستدعى فوراً بالحالة الراهنة */
export function subscribeDataHealth(fn: (down: boolean) => void): () => void {
  healthListeners.add(fn)
  fn(isDown())
  return () => { healthListeners.delete(fn) }
}

// ── 🔑 «انتهت جلستك» ليست «تعذّر الاتصال» ──────────────────────────────────
// 🔴 الفرق بينهما هو الفرق بين شاشةٍ تُصلح نفسها وأخرى تكذب إلى الأبد: كوكي
// الجلسة منتهٍ ⇒ **كل** قراءة تردّ ٤٠١، فيبقى كل مفتاح على كاشه المحلي القديم
// بلا كلمة — والصفحة تعرض أرقاماً مالية بثقةٍ كاملة وهي مجمَّدة منذ أسابيع.
// وهي نفس علّة «صلاحية الجلسة» الموثَّقة في اللوحة، ولم تكن محروسة في البوابة
// إطلاقاً لأن `/portal/*` مُعفاة من الـmiddleware أصلاً.
let authLost = false
const authListeners = new Set<(lost: boolean) => void>()
function noteAuth(lost: boolean) {
  if (authLost === lost) return
  authLost = lost
  authListeners.forEach(fn => fn(lost))
}
/** هل ردّ الخادم ٤٠١ على آخر قراءة؟ */
export const sessionLost = () => authLost
/** يشترك في «انتهت الجلسة» — يُستدعى فوراً بالحالة الراهنة */
export function subscribeAuthLost(fn: (lost: boolean) => void): () => void {
  authListeners.add(fn)
  fn(authLost)
  return () => { authListeners.delete(fn) }
}

// ⏱️ لا طلب بلا مهلة: fetch بلا مهلة قد لا يعود أبداً على اتصال متعثّر، فيبقى
// الزر «جار الإرسال…» دائراً بلا نهاية ولا رسالة. المهلة تحوّل التعليق الصامت
// إلى فشل صريح قابل للإبلاغ وإعادة المحاولة.
const READ_TIMEOUT_MS = 15000
const WRITE_TIMEOUT_MS = 25000
async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  try {
    try {
      return await fetch(url, { ...init, signal: controller.signal })
    } catch (e) {
      // 🧷 **keepalive مرفوضٌ ⇒ أعد بلا keepalive.** المتصفح يرفض طلب keepalive فوراً
      // (TypeError ⇒ كان يظهر «انقطع الاتصال أثناء الحفظ») حين يتجاوز **مجموع**
      // طلبات keepalive الجارية ٦٤ كيلوبايت — حفظان متقاربان (نقل صفٍّ يعيد ترقيم
      // صفوفٍ ثقيلة) يكفيان. الطلب نفسه سليم، فيُعاد عادياً مرّة واحدة.
      if (init.keepalive && !isAbort(e)) return await fetch(url, { ...init, keepalive: false, signal: controller.signal })
      throw e
    }
  } finally { clearTimeout(timer) }
}
/** حجمٌ بالبايت لا بالحروف — الحرف العربي بايتان في UTF-8 */
const byteLen = (s: string) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : s.length * 3)
/** keepalive للحمولات الصغيرة وحدها — هامشٌ واسع تحت سقف المتصفح المشترك (٦٤ ك.ب) */
const KEEPALIVE_MAX = 24_000
const isAbort = (e: unknown) => (e as any)?.name === 'AbortError'

/**
 * ⏭️ يعود **بعد أن ترسم الشاشة الإطار التالي** — لتأجيل عملٍ ثقيل لا يراه
 * المستخدم خارج معالج النقرة. `requestAnimationFrame` ثم مهمّةٌ جديدة = بعد الرسم؛
 * والمهلة الاحتياطية لأن الإطارات تتوقّف في تبويبٍ مخفيّ — والحفظ لا يتوقّف.
 */
function afterPaint(): Promise<void> {
  return new Promise(resolve => {
    let done = false
    const go = () => { if (!done) { done = true; resolve() } }
    try { requestAnimationFrame(() => setTimeout(go, 0)) } catch { /* لا إطارات */ }
    setTimeout(go, 100)
  })
}

// 🔒 مفاتيح يجري زرعها الآن. الصفحة والمحرّكات تركّب الهوك نفسه لنفس المفتاح،
// فكانت كلها تزرع القيمة الابتدائية في اللحظة نفسها: عدّة كتابات متزامنة على
// ملف واحد في التخزين — تتزاحم فتتأخّر أو تتعلّق. الزرع مرة واحدة لكل مفتاح.
const seedingKeys = new Set<string>()

// ── 📜 السجل التلقائي لكل حركة في النظام (موظفين وعملاء) ──────────────────
// أسماء عربية للأقسام + مفاتيح لا يُسجَّل لها (ضجيج تقني، رسائل دردشة حيّة،
// أو تحديثات آلية متكررة لا قيمة إدارية لتسجيلها)
const AUDIT_SECTIONS: Record<string, string> = {
  fin_invoices: 'الفواتير', fin_collections: 'التحصيل', fin_expenses: 'المصروفات',
  fin_payroll: 'الرواتب', fin_payroll_months: 'الرواتب', subscriptions: 'الاشتراكات', fin_month_closes: 'إقفال الشهر',
  ad_wallet_transactions: 'رصيد الإعلانات', ad_wallet_live_spends: 'رصيد الإعلانات', ads_manual: 'الإعلانات الممولة',
  leave_requests: 'الإجازات', emp_requests: 'الطلبات', internal_messages: 'المراسلات',
  clients_added: 'العملاء', clients_deleted: 'العملاء', client_accounts: 'حسابات العملاء',
  issues: 'المشكلات', renewals: 'التجديدات', deals: 'الصفقات', leads: 'العملاء المحتملون',
  production: 'التصوير والإنتاج', team_posts: 'منشورات الفريق', team_stories: 'منشورات الفريق',
  announcements: 'منشورات الإدارة', chat_groups: 'الدردشات',
  kitchen_requests: 'المطبخ', kitchen_inventory: 'أصناف المطبخ', kitchen_budgets: 'المطبخ',
  breakfast_orders: 'الإفطار', breakfast_restaurants: 'الإفطار', breakfast_sessions: 'الإفطار',
  reward_points: 'النقاط والمكافآت', official_holidays: 'الإجازات الرسمية',
  emp_admin_ratings: 'تقييم الموظفين', emp_client_ratings: 'تقييم الموظفين', task_values: 'قيم المهام',
  employees_added: 'الموظفون', employees_deleted: 'الموظفون', performance_notes: 'تقييم الأداء',
  best_work_cycles: 'أفضل عمل', day_tasks: 'مهام اليوم', courses_library: 'الكورسات',
  brainstorm_ideas: 'فكّر بعميلك', ad_topup_intents: 'رصيد الإعلانات',
}
// مفاتيح ديناميكية خاصة بعميل معيّن (لاحقتها معرّف العميل) — تُطابَق بالبادئة
const AUDIT_DYNAMIC_PREFIXES: [string, string][] = [
  ['client_notifs_', 'إشعارات العميل'], ['client_updates_', 'تحديثات العميل'],
  ['client_files_', 'ملفات العميل'], ['invoice_comments_', 'تعليقات الفواتير'],
  ['client_requests_', 'طلبات العميل'], ['nps_', 'تقييم العميل (NPS)'],
  ['portal_approvals_', 'اعتماد المحتوى'], ['client_posts_', 'منشورات العميل'],
]
const AUDIT_SKIP = new Set([
  'notifications', 'notification_reminders', 'notification_reads', 'notification_dismissed',
  'presence', 'stars_auto', 'audit_log', 'ad_spend_refresh', 'ad_low_alerts',
  // لقطةُ إنفاق Meta — تُستبدَل كل ربع ساعة آلياً. تسجيلُها كان يملأ السجل بـ
  // «حذف ١٣ عناصر · حرجة» بأسماء موظفين لم يحذفوا شيئاً (متصفّحهم حدّث اللقطة)
  'ad_wallet_live_spends',
  'production_reminders_sent', 'sticker_library', 'camera_feeds', 'camera_relay',
  'attendance_sheets', 'personal_tasks', 'reward_auto_removed', 'reward_auto_issued',
  'invoice_reminders_sent', 'course_activity', 'store_checkpoints',
])
// أقسام تُعتبر حرجة دائماً (مالية/بيانات حسابات/موظفين) — بالإضافة لأي حذف مهما كان قسمه
const CRITICAL_SECTIONS = new Set([
  'الفواتير', 'التحصيل', 'المصروفات', 'الرواتب', 'رصيد الإعلانات', 'الإعلانات الممولة',
  'حسابات العملاء', 'الموظفون', 'الاشتراكات', 'النقاط والمكافآت',
])

function resolveSection(key: string): string | undefined {
  if (AUDIT_SECTIONS[key]) return AUDIT_SECTIONS[key]
  const dyn = AUDIT_DYNAMIC_PREFIXES.find(([prefix]) => key.startsWith(prefix))
  return dyn?.[1]
}
function dynamicClientId(key: string): string | undefined {
  const dyn = AUDIT_DYNAMIC_PREFIXES.find(([prefix]) => key.startsWith(prefix))
  return dyn ? key.slice(dyn[0].length) : undefined
}

function describeItem(item: any): string {
  if (!item || typeof item !== 'object') return ''
  const label = item.title || item.name || item.invoiceNumber || item.clientName
    || item.employee || item.employeeName || item.empName || item.reqNo || ''
  const amount = item.amount_egp || item.amount || item.points || item.basic_egp
  return [label, amount ? `${Number(amount).toLocaleString()}` : ''].filter(Boolean).join(' — ')
}

// من نفّذ الحركة: موظف من متجر الجلسة، وإلا عميل من جلسة البوابة (بلا استيراد دائري)
function currentActor(): { who: string; actorType: 'staff' | 'client'; clientId?: string } | null {
  try {
    const staffName = JSON.parse(localStorage.getItem('planet-crm-store') || '{}')?.state?.currentUser?.name
    if (staffName) return { who: staffName, actorType: 'staff' }
  } catch {}
  try {
    const client = JSON.parse(localStorage.getItem('portal_session') || 'null')
    if (client?.clientId) return { who: client.clientName || 'عميل', actorType: 'client', clientId: client.clientId }
  } catch {}
  return null
}

/**
 * ➕➖✏️ ما أُضيف وما حُذف وما عُدِّل بين نسختين من قائمة — لسجلّ الحركات.
 *
 * ⚡ خريطةٌ بالمعرّف (أوّلُ ظهورٍ يفوز — كـ`find`) بدل `before.find` داخل
 * `filter`: كان الفحص O(n²) على كل حفظ — ملايين المقارنات لقائمةٍ من آلاف،
 * تجري مع النقرة نفسها. الناتج مطابقٌ حرفياً للطريقة القديمة (اختبار
 * `scratchpad/perf-audit-diff-test.ts`).
 */
export function auditDiff(before: any[], after: any[]): { added: any[]; removed: any[]; edited: any[] } {
  // عنصرٌ بلا `id` له مفتاحٌ آخر أحياناً (`clientKey`) — وإلا عُدَّ كل تعديلٍ حذفاً وإضافة
  const idOf = (x: any) => x?.id ?? x?.clientKey ?? x?.key ?? JSON.stringify(x)
  const beforeById = new Map<unknown, any>()
  for (const b of before) { const k = idOf(b); if (!beforeById.has(k)) beforeById.set(k, b) }
  const afterIds = new Set(after.map(idOf))
  const added = after.filter(x => !beforeById.has(idOf(x)))
  const removed = before.filter(x => !afterIds.has(idOf(x)))
  const edited = after.filter(x => {
    const k = idOf(x)
    if (!beforeById.has(k)) return false
    const b = beforeById.get(k)
    return b !== x && JSON.stringify(x) !== JSON.stringify(b)
  })
  return { added, removed, edited }
}

function autoAudit(key: string, before: any[], after: any[]) {
  if (typeof window === 'undefined') return
  if (AUDIT_SKIP.has(key)) return
  const section = resolveSection(key)
  if (!section) return          // نسجّل الأقسام والمفاتيح ذات القيمة الإدارية فقط
  if (!Array.isArray(before) || !Array.isArray(after)) return
  const actor = currentActor()
  const who = actor?.who || ''
  const clientId = actor?.clientId || dynamicClientId(key)
  const { added, removed, edited } = auditDiff(before, after)

  const log = (action: string, critical: boolean) => {
    import('@planet/lib/audit').then(({ logAudit }) => logAudit(who, section, action, { actorType: actor?.actorType, clientId, critical })).catch(() => {})
  }
  const alwaysCritical = CRITICAL_SECTIONS.has(section)
  if (added.length === 1) log(`أضاف: ${describeItem(added[0]) || 'عنصر جديد'}`, alwaysCritical)
  else if (added.length > 1) log(`أضاف ${added.length} عناصر`, alwaysCritical)
  if (removed.length === 1) log(`حذف: ${describeItem(removed[0]) || 'عنصر'}`, true)
  else if (removed.length > 1) log(`حذف ${removed.length} عناصر`, true)
  if (!added.length && !removed.length && edited.length) {
    log(edited.length === 1 ? `عدّل: ${describeItem(edited[0]) || 'عنصر'}` : `عدّل ${edited.length} عناصر`, alwaysCritical)
  }
}

// Read the cached copy of a shared list (instant, no network). For non-hook contexts.
export function readSharedCache<T>(key: string): T[] {
  try {
    const c = JSON.parse(localStorage.getItem(cacheKey(key)) || 'null')
    return Array.isArray(c) ? c : []
  } catch { return [] }
}

/**
 * 📤 قراءة فورية من السيرفر لمفتاح واحد — لِما يجب أن يكون محدَّثاً **لحظةَ
 * الفعل** لا لحظةَ آخر نبضة: كشف الحساب عند الطباعة أو المعاينة مثلاً. نبضة
 * المزامنة تكفي للعرض، لكن مستنداً يُطبع ويُرسل للعميل لا يصح أن يحمل رقماً
 * عمره دقائق.
 *
 * عند تعذّر الشبكة يعود بالكاش المحلي — الوثيقة تخرج بآخر ما نعرفه لا فارغة.
 */
export async function readSharedNow<T>(key: string): Promise<T[]> {
  try {
    const res = await fetchWithTimeout(`/api/store?key=${encodeURIComponent(key)}`, { cache: 'no-store' }, READ_TIMEOUT_MS)
    if (!res.ok) return readSharedCache<T>(key)
    const d = await res.json()
    if (!Array.isArray(d.value)) return d.value == null ? [] : readSharedCache<T>(key)
    // نوزّعها على نسخ الهوك أيضاً، فما على الشاشة يطابق ما في المستند المطبوع
    // 🧯 (#185) لا مركزَ يُنشأ لمفتاحٍ لا يعرضه أحد (القراءة الآنية لشهرٍ أقدم كانت تترك مراكز يتيمة)، ولا توزيعَ لقيمةٍ
    // مطابقة، والتوزيع **بعد** مهمّةٍ صغيرة (`queueMicrotask`) — خارج أيّ التزامٍ لـReact ولو استُدعيت القراءة من داخله.
    try {
      const sig = JSON.stringify(d.value)
      safeSetItem(cacheKey(key), sig)
      const h = hubs.get(key)
      if (h && h.sig !== sig) {
        h.sig = sig
        const v = d.value as unknown[]
        queueMicrotask(() => { if (h.sig === sig) h.listeners.forEach(fn => { try { fn(v) } catch { /* مستمعٌ معطوب لا يوقف الباقين */ } }) })
      }
    } catch { /* التوزيع تحسين لا شرط */ }
    return d.value as T[]
  } catch {
    return readSharedCache<T>(key)
  }
}

// 🛟 نسخة نجاة في المتصفح: آخر كاش عامر قبل أن يُستبدل بقائمة شبه فارغة.
// بدونها كان جهازٌ يحمل النسخة الكاملة يفقدها فور فتح النظام — أول جلب يكتب
// القائمة الفارغة فوق الكاش، فتضيع آخر فرصة استرجاع محلية قبل الوصول لصفحته.
const rescueKey = (k: string) => `${cacheKey(k)}__rescue`
export function readRescueCache<T>(key: string): T[] {
  try {
    const c = JSON.parse(localStorage.getItem(rescueKey(key)) || 'null')
    return Array.isArray(c) ? c : []
  } catch { return [] }
}
/**
 * ⚡ **طول الكاش بلا تحليله.** `keepRescueCopy` تحتاج «كم عنصراً في الكاش الحالي؟» عند **كل** تغيّرٍ
 * يصل من الخادم — وكانت تحلّل الكاش كاملاً لتعرف (مهام اليوم وسجلّ القراءة: ميغابايتات، على كل
 * تبويبٍ مفتوح، كلّما كتب أيُّ زميل). القياس (`scratchpad/perf-roots-cpuprof.mjs` ببيانات بحجم
 * الإنتاج): هذا التحليل وحده ~٧٠ms لكل تغيّر. هنا نتذكّر **النصّ الذي كتبناه نحن** للكاش وطولَه:
 * إن كان الكاش ما زال هو نفسه حرفياً (مقارنة نصّين — لا تحليل) فالطول معروف؛ وإلا (تبويبٌ آخر
 * كتب · إخلاء · أوّل مرّة) نحلّل كما كان. القرار نفسه بالأرقام نفسها في كل الحالات.
 * والنصّ المحفوظ هو نفسه `h.sig` (نفس الكائن) فلا ذاكرة إضافية، ويُنسى مع المركز.
 */
const cachedText = new Map<string, { text: string; len: number }>()
function noteCacheWrite(key: string, text: string, len: number, ok: boolean) {
  if (ok) cachedText.set(key, { text, len })
  else cachedText.delete(key)
}
/** يحفظ الكاش الحالي كنسخة نجاة إن كانت القائمة الجديدة تُفرغه أو تنصّفه */
function keepRescueCopy(key: string, next: unknown) {
  try {
    let prev: unknown[] | null = null
    let prevLen: number
    const memo = cachedText.get(key)
    const raw = memo ? localStorage.getItem(cacheKey(key)) : null
    if (memo && raw !== null && raw === memo.text) prevLen = memo.len
    else { prev = readSharedCache<unknown>(key); prevLen = prev.length }
    if (!prevLen) return
    if (Array.isArray(next) && next.length > prevLen / 2) return
    // لا ندهس نسخة نجاة أكبر بنسخة أصغر
    if (readRescueCache<unknown>(key).length > prevLen) return
    localStorage.setItem(rescueKey(key), JSON.stringify(prev ?? readSharedCache<unknown>(key)))
  } catch { /* quota */ }
}
/** للاختبار وحده (`scratchpad/perf-roots-test.ts`): نفس القرار بالمذكّرة وبدونها */
export const __rescueInternals = { keepRescueCopy, noteCacheWrite, forget: (key: string) => cachedText.delete(key) }

/**
 * 📮 إرسالُ إلحاقٍ **بإعادة محاولةٍ آمنة** للأعطال العابرة (انقطاع · مهلة · 429 · 5xx).
 * الإلحاق ليس متساوي الأثر بذاته — فالإعادة **لعناصر بمعرّفاتٍ وحدها**، وتحمل `retry: true`
 * فيتخطّى الخادم ما وُجد معرّفه (المحاولة الأولى نجحت ولم يصل ردّها) بدل أن يكرّره.
 */
const hasId = (list: unknown[], x: unknown): boolean => {
  const id = (x as any)?.id
  return typeof id === 'string' && !!id && list.some(y => (y as any)?.id === id)
}
async function postAppend(payload: Record<string, unknown>, items: unknown[]): Promise<Response> {
  const canRetry = items.length > 0 && items.every(x => !!x && typeof (x as any).id === 'string' && !!(x as any).id)
  for (let attempt = 0; ; attempt++) {
    const body = JSON.stringify(attempt ? { ...payload, retry: true } : payload)
    let res: Response
    try {
      res = await fetchWithTimeout('/api/store/append', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: byteLen(body) < KEEPALIVE_MAX,
      }, WRITE_TIMEOUT_MS)
    } catch (e) {
      if (!canRetry || attempt >= SAVE_RETRY_DELAYS.length || (isAbort(e) && attempt >= 1) || deviceOffline()) throw e
      await new Promise(r => setTimeout(r, retryDelayMs(attempt)))
      continue
    }
    if (res.ok || !canRetry || !isTransientStatus(res.status) || attempt >= SAVE_RETRY_DELAYS.length) return res
    await new Promise(r => setTimeout(r, retryDelayMs(attempt, res.headers?.get?.('retry-after'))))
  }
}

/**
 * إضافة عنصر إلى قائمة مشتركة.
 *
 * ⚡ الدورة كلها صارت على الخادم (`/api/store/append`): كانت الإضافة تعني تنزيل
 * القائمة كاملة إلى المتصفح ثم رفعها كاملة — على قائمة فيها آلاف القيود يصير
 * زرٌّ واحد نصف ميغابايت ذهاباً ومثله إياباً، وهو سبب أن الحركات «تُسجَّل بعدين
 * لا لحظياً». الآن طلب واحد حمولته العنصر نفسه.
 *
 * القراءة قبل الكتابة لم تُلغَ — انتقلت إلى الخادم حيث هي أرخص وأقرب، وعطل
 * القراءة يمنع الكتابة كما كان.
 *
 * @param cap سقف اختياري لطول القائمة (يقصّ من الأقدم) — لسجلات لا تتوقف عن النمو
 */
export async function appendToSharedList<T>(key: string, item: T, cap?: number): Promise<boolean> {
  try {
    // 🧷 `keepalive` (داخل `postAppend`) يبقي الطلب حيّاً عبر ريفرشٍ فوري بعد الإضافة بدل أن
    // يُلغيه المتصفح مع تفريغ الصفحة — لكن المتصفح **يرفض** أي طلب keepalive
    // حمولته فوق ~٦٤ كيلوبايت (يرمي فوراً)، وعنصرٌ يحمل مرفق data-url قد
    // يبلغ ١.٥ ميجابايت. فالشرط على الحجم: صغيرٌ ⇒ ناجٍ من الريفرش،
    // كبيرٌ ⇒ طلبٌ عادي يعمل دائماً
    const res = await postAppend({ key, item, cap }, [item])
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      lastError = `فشلت الإضافة (${res.status}${body?.error ? ` — ${body.error}` : ''})`
      { const m = surfaceServerMessage(body); if (m) lastError = m }
      // 404 يعني نسخة خادم قديمة لا تعرف المسار — نرجع للطريق الأصلي بدل الفشل
      if (res.status === 404) return updateSharedList<T>(key, current => [...current, item])
      return false
    }
    lastError = ''
    // نُظهر الإضافة فوراً محلياً بدل انتظار جولة جلب: الخادم أكّد الحفظ،
    // وأي فارق مع نسخته يُسوّى في أول نبضة إصدارات (ثوانٍ).
    try {
      const h = hubOf(key)
      const base: unknown[] = h.sig ? JSON.parse(h.sig) : readSharedCache<unknown>(key)
      // (إعادةُ محاولةٍ نجحت أولاها: العنصر قد يكون في الأساس أصلاً — لا نكرّره على الشاشة)
      const next = hasId(base, item) ? base : [...base, item]
      try { autoAudit(key, base, next) } catch { /* السجل لا يعطل الحفظ */ }
      h.sig = JSON.stringify(next)
      safeSetItem(cacheKey(key), h.sig)
      h.listeners.forEach(fn => fn(next))
    } catch { /* التحديث المتفائل تحسين لا شرط */ }
    broadcastSync({ type: 'store', key })
    return true
  } catch (e) {
    lastError = isAbort(e) ? 'الإضافة لم تكتمل خلال 25 ثانية' : 'انقطع الاتصال أثناء الإضافة'
    return false
  }
}

/**
 * إضافة **أكثر من عنصر معاً** بكتابةٍ واحدة على الخادم — لحركتين مترابطتين
 * يجب أن تنجحا معاً أو تفشلا معاً (هدية نقاط: خصمٌ من المُهدي وإضافةٌ
 * للمُهدى إليه). نداءان منفصلان لـ`appendToSharedList` قد ينجح أحدهما ويفشل
 * الآخر — فتُخصَم النقاط ولا تصل، أو تصل نقاطٌ من لا مصدر لها.
 */
export async function appendManyToSharedList<T>(key: string, items: T[], cap?: number): Promise<boolean> {
  if (!items.length) return true
  try {
    const res = await postAppend({ key, items, cap }, items)
    if (!res.ok) {
      const resBody = await res.json().catch(() => ({}))
      lastError = `فشلت الإضافة (${res.status}${resBody?.error ? ` — ${resBody.error}` : ''})`
      { const m = surfaceServerMessage(resBody); if (m) lastError = m }
      if (res.status === 404) return updateSharedList<T>(key, current => [...current, ...items])
      return false
    }
    lastError = ''
    try {
      const h = hubOf(key)
      const base: unknown[] = h.sig ? JSON.parse(h.sig) : readSharedCache<unknown>(key)
      const next = [...base, ...items.filter(x => !hasId(base, x))]
      try { autoAudit(key, base, next) } catch { /* السجل لا يعطل الحفظ */ }
      h.sig = JSON.stringify(next)
      safeSetItem(cacheKey(key), h.sig)
      h.listeners.forEach(fn => fn(next))
    } catch { /* التحديث المتفائل تحسين لا شرط */ }
    broadcastSync({ type: 'store', key })
    return true
  } catch (e) {
    lastError = isAbort(e) ? 'الإضافة لم تكتمل خلال 25 ثانية' : 'انقطع الاتصال أثناء الإضافة'
    return false
  }
}

/**
 * تعديل قائمة مشتركة من خارج الهوك — يقرأ النسخة الرسمية من السيرفر ثم يطبّق
 * `updater` عليها. القراءة قبل الكتابة ضرورية: البناء على كاش المتصفح وحده
 * يدهس تعديلات غيره التي لم تصل هذا الجهاز بعد.
 * لا يكتب شيئاً إن لم يتغيّر شيء — فلا سجلّ تدقيق ولا بثّ بلا سبب.
 *
 * ترجع **هل حُفظ فعلاً**: من يعتمد على الحفظ (كتسجيل نتيجة لعبة) يحتاج جواباً
 * قاطعاً. التحقق بإعادة القراءة بعد الكتابة لا يصلح: التخزين لا يضمن أن قراءة
 * تالية مباشرةً ترى النسخة الجديدة، فيبدو الحفظ الناجح فاشلاً.
 */
export async function updateSharedList<T>(key: string, updater: (current: T[]) => T[]): Promise<boolean> {
  // 🛑 لا نبني على كاش المتصفح عند فشل قراءة السيرفر: جهاز بكاش فارغ كان
  // سيكتب قائمة شبه فارغة فوق بيانات كاملة ويمحوها للجميع. الفشل ⇒ لا كتابة.
  let current: T[]
  try {
    const res = await fetchWithTimeout(`/api/store?key=${encodeURIComponent(key)}`, { cache: 'no-store' }, READ_TIMEOUT_MS)
    if (!res.ok) { lastError = `تعذّرت قراءة السيرفر (${res.status})`; return false }
    const d = await res.json()
    // ✅ حالة 200 تعني أن السيرفر بحث وأجاب. قيمة فارغة عندها = مفتاح جديد،
    // والكتابة فوقه آمنة. (الاشتراط على وجود `found` كان يرفض الكتابة على أي
    // مفتاح جديد — فتفشل أول نتيجة لعبة وأول طلب إداري بلا سبب ظاهر.)
    // أما الخطر الحقيقي — عطل الشبكة أو 401/502 — فمردود أعلاه ولم يتغيّر.
    if (Array.isArray(d.value)) current = d.value
    else if (d.value === null || d.value === undefined) current = []
    else { lastError = 'شكل بيانات غير متوقع من السيرفر'; return false }
  } catch (e) {
    lastError = isAbort(e) ? 'السيرفر لم يردّ خلال 15 ثانية' : 'لا اتصال بالسيرفر'
    return false /* نؤجّل بدل أن نخاطر */
  }
  const next = updater(current)
  if (JSON.stringify(next) === JSON.stringify(current)) { lastError = ''; return true }   // لا جديد = محفوظ أصلاً
  // 📦 قائمةٌ كبُرت فوق سقف الطلب ⇒ يُرسَل ما تغيّر وحده — وإلا «فشلت الكتابة (413)»
  const big = bigWriteOps(current, next)
  if (big) return patchSharedList(key, big as any)
  try { autoAudit(key, current, next) } catch { /* السجل لا يعطل الحفظ */ }
  keepRescueCopy(key, next)
  safeSetItem(cacheKey(key), JSON.stringify(next))
  try {
    // prevLength = ما بنينا عليه فعلاً. الخادم يتخطّى تنزيل الملف كاملاً
    // للتحقق من النسخ الاحتياطي حين تكون الكتابة نمواً لا تقليصاً.
    // 📦 مضغوطٌ إن كبر — انظر `lib/jsonBody` (سقف 413)
    const req = await jsonRequestBody({ key, value: next, prevLength: current.length })
    const res = await fetchWithTimeout('/api/store', {
      method: 'POST', headers: req.headers, body: req.body,
    }, WRITE_TIMEOUT_MS)
    if (!res.ok) {
      const body: any = await res.json().catch(() => ({}))
      if (res.status === 409 && (body?.error === 'stale_base' || body?.error === 'stale_base_unknown')) {
        lastError = guardMessage({ allow: false, reason: body.error, storedLength: Number(body.storedLength) || 0, lost: Number(body.lost) || 0 })
      } else {
        lastError = (typeof body?.message === 'string' && body.message) || `فشلت الكتابة (${res.status}${body?.error ? ` — ${body.error}` : ''})`
      }
      notifyWriteBlocked(lastError)
      hubOf(key).verified = false
      void fetchShared(key, true)
      return false
    }
    lastError = ''
    // 🔁 الخادم أكّد الحفظ ⇒ نوزّع النسخة الجديدة على كل نسخ الهوك **في هذه الصفحة**
    // (نفس نمط `appendToSharedList`/`patchSharedList`). بدونه كان ما يُكتب هنا لا يظهر
    // على الشاشة نفسها حتى ريفرش أو نبضة استطلاع: البثّ (`broadcastSync`) يصل
    // الأجهزة **الأخرى** وحدها — بلاغ «طلب المطبخ ما بيظهر إلا بريفرش».
    try {
      const h = hubOf(key)
      h.sig = JSON.stringify(next)
      h.listeners.forEach(fn => fn(next as unknown[]))
    } catch { /* التوزيع المحلي تحسين لا شرط */ }
    broadcastSync({ type: 'store', key })
    return true
  } catch (e) {
    lastError = isAbort(e) ? 'الحفظ لم يكتمل خلال 25 ثانية' : 'انقطع الاتصال أثناء الحفظ'
    return false
  }
}

/**
 * 🩹 تعديل عناصر بعينها — **الحل الجذري لضياع التشيك**.
 *
 * `updateSharedList` تقرأ ثم تكتب **القائمة كاملة**: موظفان يعملان تشيك في
 * وقتٍ متقارب يدهس أحدهما تعديل الآخر بلا رفضٍ ولا رسالة (حارس الكتابة يمنع
 * فقدان العناصر لا فقدان تعديلٍ داخل عنصرٍ معرّفه موجود). هنا يُرسَل **العنصر
 * المعدَّل وحده** إلى `/api/store/patch`، والدورة كلها على الخادم — قراءةٌ
 * وتطبيقٌ وكتابةٌ ثم **قراءةُ تحقّقٍ بعد الكتابة** تعيد التطبيق إن دهسنا
 * كاتبٌ آخر في اللحظة نفسها. تعديلان متزامنان على مهمتين مختلفتين يعيشان معاً.
 *
 * عند خادمٍ قديم لا يعرف المسار (404) نسقط على `updateSharedList` بنفس
 * التعديلات — أفضل من فشلٍ صامت.
 */
export async function patchSharedList<T extends { id: string }>(key: string, ops: PatchOp<T>[]): Promise<boolean> {
  if (!ops.length) return true
  // 🧩 `base` لا يُرسَل كما هو — يُضغط إلى الحقول المتغيّرة (`lib/patchMerge`) فيطبّق الخادم
  // **الفرق** على نسخته؛ وبلا `base` (أو بلا فرق) ⇒ استبدالٌ كما كان
  const wire: WireOp<T>[] = ops.map(o => {
    const out: WireOp<T> = { id: o.id, item: o.item ?? null, ...(o.prepend ? { prepend: true } : {}) }
    if (o.item && o.base) { const b = compactBase(o.base, o.item); if (b) out.baseOf = b }
    return out
  })
  try {
    const req = await jsonRequestBody({ key, ops: wire })
    // 🔁 **إعادةُ محاولةٍ تلقائية للأعطال العابرة** (انقطاع · مهلة · 429 · 5xx) قبل أن نقول
    // «ما انحفظ»: الترقيع بالمعرّف متساوي الأثر — إعادته بعد نجاحٍ لم يصل ردّه لا تغيّر شيئاً
    // (الخادم يرى `opsApplied` فيردّ «لا جديد»). عواصف ازدحام التخزين تمرّ في ثوانٍ، وكان
    // المستخدم يرى تراجعاً وخطأً ثم يعيد بنفسه. المهلة الطويلة تُعاد مرّةً واحدة لا أكثر.
    let res: Response | null = null
    let lastErr: unknown = null
    for (let attempt = 0; ; attempt++) {
      try {
        res = await fetchWithTimeout('/api/store/patch', {
          method: 'POST', headers: req.headers, body: req.body,
          // نفس قاعدة `append`: keepalive للحمولة الصغيرة وحدها — المتصفح يرفض
          // فوق ~٦٤ كيلوبايت، ومهمّةٌ بمرفق data-url تتجاوزها
          keepalive: req.bytes < KEEPALIVE_MAX,
        }, WRITE_TIMEOUT_MS)
        lastErr = null
        if (res.ok || !isTransientStatus(res.status) || attempt >= SAVE_RETRY_DELAYS.length) break
      } catch (e) {
        res = null; lastErr = e
        if (attempt >= SAVE_RETRY_DELAYS.length || (isAbort(e) && attempt >= 1) || deviceOffline()) break
      }
      await new Promise(r => setTimeout(r, retryDelayMs(attempt, res?.headers?.get?.('retry-after'))))
    }
    if (!res) throw lastErr
    if (!res.ok) {
      const resBody = await res.json().catch(() => ({}))
      lastError = `فشل الحفظ (${res.status}${resBody?.error ? ` — ${resBody.error}` : ''})`
      { const m = surfaceServerMessage(resBody); if (m) lastError = m }
      // 404 يعني نسخة خادم قديمة لا تعرف المسار — نرجع للطريق القديم بدل الفشل
      if (res.status === 404) return updateSharedList<T>(key, current => applyPatchOps(current, ops))
      return false
    }
    lastError = ''
    // 🧩 الخادم دمج فرقنا مع تعديلٍ أحدث لزميل ⇒ ما على الخادم ≠ ما أرسلناه: نجلب الحقيقة
    // بعد التوزيع المتفائل أدناه (طلبٌ واحد، ولا يحدث إلا عند تعارضٍ فعليّ)
    const mergedOnServer = Number((await res.json().catch(() => ({})))?.merged) > 0
    // الخادم أكّد الحفظ ⇒ نطبّق نفس التعديلات محلياً ونوزّعها فوراً على كل
    // نسخ الهوك — نفس نمط `appendToSharedList`، وأي فارق تسوّيه نبضة الإصدارات
    try {
      const h = hubOf(key)
      // 🛡️ **لا أساس مقروء = لا توزيع.** بلا بصمةٍ ولا كاش (قراءةٌ فشلت أو كاشٌ أُخلي) كان الأساس `[]`
      // فيصير ما على الشاشة **العناصرَ المرقَّعة وحدها** — غرفةٌ واحدة تُرسم فتختفي الخريطة كلّها من
      // أمام صاحبها (والخادم سليم). نجلب الحقيقة بدل أن نوزّع فراغاً.
      let cached: string | null = null
      try { cached = localStorage.getItem(cacheKey(key)) } catch { /* خاصّ */ }
      const noBase = !h.sig && cached === null
      // (ولا جلبَ لمفتاحٍ لا يعرضه أحدٌ هنا — كاتبو السجلّات بلا مشترك لا يُضاعفون القراءات)
      if (noBase) { if (h.listeners.size) void fetchShared(key, true); broadcastSync({ type: 'store', key }); return true }
      const base: T[] = h.sig ? JSON.parse(h.sig) : readSharedCache<T>(key)
      const next = applyPatchOps(base, ops)
      try { autoAudit(key, base, next) } catch { /* السجل لا يعطل الحفظ */ }
      h.sig = JSON.stringify(next)
      safeSetItem(cacheKey(key), h.sig)
      h.listeners.forEach(fn => fn(next))
      if (mergedOnServer && h.listeners.size) void fetchShared(key, true)
    } catch { /* التحديث المتفائل تحسين لا شرط */ }
    broadcastSync({ type: 'store', key })
    return true
  } catch (e) {
    lastError = isAbort(e) ? 'الحفظ لم يكتمل خلال 25 ثانية' : 'انقطع الاتصال أثناء الحفظ'
    return false
  }
}

/**
 * 📦 **سقف جسم الطلب على Vercel ~٤٫٥ ميجا** — ما فوقه يُرفض بـ413 قبل أن يصل
 * الخادم («فشلت الكتابة (413)» في صفحة الألعاب). قائمةٌ تكبر مع الأيام تبلغه
 * حتماً، فحين تقترب الكتابة منه تُحوَّل إلى تعديلاتٍ بالمعرّف (`/api/store/patch`)
 * حمولتها ما تغيّر وحده. `null` = الكتابة صغيرة أو لا تُمثَّل بأمان ⇒ الطريق العادي.
 */
const BIG_WRITE_BYTES = 2_500_000
/**
 * 🔢 **بالبايت لا بالحرف.** `length` يعدّ وحدات UTF-16، والحرف العربي في جسم
 * الطلب (UTF-8) بايتان — فقائمةٌ عربية «٢٫٥ مليون حرف» هي ~٥ ميجا فعلاً،
 * فكانت تتخطّى الفحص وتسقط بـ413. هذا سبب بقاء الخطأ بعد الإصلاح الأول.
 */
function utf8Bytes(s: string): number {
  let n = 0
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : (c >= 0xd800 && c <= 0xdbff) ? (i++, 4) : 3
  }
  return n
}
function bigWriteOps<T>(current: T[], next: T[]): PatchOp<any>[] | null {
  if (utf8Bytes(JSON.stringify(next)) < BIG_WRITE_BYTES) return null
  const ops = diffAsPatchOps(current, next)
  return ops && ops.length ? ops : null
}

// ── 🚦 مُنسّق الطلبات لكل مفتاح ─────────────────────────────────────────────
// كل نسخة من الهوك كانت تفتح مؤقّتها الخاص (٣٠ث) وتجلب لنفسها. صفحة البوابة
// وحدها تركّب ٣٢ قائمة ⇒ ٦٤ طلباً في الدقيقة من تبويب واحد؛ ومع كل الموظفين
// صار عنوان المكتب الواحد يقصف /api/store (٨٨ ألف طلب في نافذة واحدة) حتى ردّت
// Supabase بـ429، فحجبت Vercel العنوان كله — 403 لكل من في المكتب، ولوسيط
// البصمة معهم فتوقّف الحضور.
// الآن: استطلاع واحد لكل مفتاح مهما تعدّدت نسخه، وطلب طائر واحد يتشاركه
// الجميع، وتراجع تصاعدي عند الازدحام بدل الإصرار الذي يوسّع الحظر.
type FetchOutcome = 'found' | 'missing' | 'error' | 'skipped'
interface KeyHub {
  listeners: Set<(v: unknown[]) => void>
  inflight: Promise<FetchOutcome> | null
  timer: ReturnType<typeof setInterval> | null
  lastWrite: number
  backoffUntil: number
  failures: number
  /** بصمة آخر قيمة وُزّعت — تمنع إعادة رسم الشجرة كلها بلا تغيّر فعلي */
  sig: string
  /**
   * هل رأينا نسخة الخادم لهذا المفتاح **في هذه الجلسة** بنجاح؟
   *
   * 🛑 بدونها كانت الكتابة تخرج من قائمةٍ مصدرها الكاش أو الفراغ: تفشل أول
   * قراءة (ازدحام · انقطاع لحظي · التطبيق يفتح قبل الشبكة)، ثم يضغط المستخدم
   * «حفظ» فيُرسَل ما على شاشته — قائمةٌ ناقصة — فوق ملف فيه آلاف القيود.
   * لا كتابة قبل قراءةٍ مؤكَّدة. أبداً.
   */
  verified: boolean
}
const hubs = new Map<string, KeyHub>()

// 🛡️ حارس التخزين يعرف الآن أيّ الكاشات معروضةٌ الآن فيؤجّل إخلاءها
setEvictionShield(() => {
  const out = new Set<string>()
  for (const [k, h] of hubs) if (h.listeners.size) out.add(cacheKey(k))
  return out
})

function hubOf(key: string): KeyHub {
  let h = hubs.get(key)
  if (!h) {
    h = { listeners: new Set(), inflight: null, timer: null, lastWrite: 0, backoffUntil: 0, failures: 0, sig: '', verified: false }
    hubs.set(key, h)
  }
  return h
}

const WRITE_GRACE_MS = 6000

/**
 * ⚡ **تحديثٌ متفائل للشاشة وحدها — قبل أن يردّ الخادم.**
 *
 * `patchSharedList` لا يوزّع التعديل على المشتركين إلا **بعد** نجاح الكتابة،
 * و`patchFresh` قبلها قراءة — فالتنسيق وتغيير الحالة كانا ينتظران جولتين على
 * الشبكة قبل أن يتغيّر شيءٌ على الشاشة («كل حركة بتاخد وقت»). هنا يُطبَّق
 * التعديل على نسخة المركز فوراً ويُوزَّع، ونافذة السماح (`lastWrite`) تمنع جلباً
 * دورياً قديماً من دهسه قبل وصول الكتابة. **لا شيء يُكتب هنا** — الكتابة
 * الحقيقية تبقى على مسارها (بالعنصر على نسخة الخادم) وتصحّح ما يلزم.
 *
 * يعيد دالّة **تراجع** تُعيد العناصر المعنيّة وحدها إلى ما كانت عليه (لا
 * القائمة كلّها — فلا تُمحى تعديلاتٌ وصلت بينهما) — لفشل الكتابة.
 */
export function optimisticPatch<T extends { id: string }>(key: string, ops: PatchOp<T>[]): () => void {
  const noop = () => {}
  if (!ops.length) return noop
  try {
    const h = hubOf(key)
    const base: T[] = h.sig ? JSON.parse(h.sig) : readSharedCache<T>(key)
    const before = new Map<string, T | null>()
    for (const op of ops) before.set(op.id, base.find(x => (x as any)?.id === op.id) ?? null)
    const next = applyPatchOps(base, ops)
    h.sig = JSON.stringify(next)
    h.lastWrite = Date.now()
    h.listeners.forEach(fn => fn(next))
    return () => {
      try {
        const cur: T[] = h.sig ? JSON.parse(h.sig) : []
        const back = applyPatchOps(cur, [...before].map(([id, item]) => ({ id, item })))
        h.sig = JSON.stringify(back)
        h.listeners.forEach(fn => fn(back))
      } catch { /* التراجع تحسينٌ لا شرط — الجلب التالي يصحّح */ }
    }
  } catch {
    return noop
  }
}
// ⏲️ نبضة عالمية واحدة تسأل **ماذا تغيّر** لا **ما المحتوى**.
//
// كان لكل مفتاح مؤقّته (٣٢ مفتاحاً = ٣٢ مؤقّتاً ⇒ طلب كل ثانيتين)، ثم صارت
// نبضة واحدة كل دقيقة تجرّ محتوى كل المفاتيح النشطة. الثانية أخفّ بكثير لكنها
// ظلّت تنقل نصف ميغابايت كل دقيقة لتكتشف أن لا شيء تغيّر — فاضطررنا لإبطائها
// إلى دقيقة كاملة، وصارت حركة زميلك تظهر عندك بعد دقيقة.
// الآن: طلب فهرسة صغير كل عشر ثوانٍ (`/api/store/versions`)، ولا يُنزَّل محتوى
// إلا لمفتاح تغيّرت بصمته فعلاً. أسرع في الظهور وأخفّ على الشبكة معاً.
const POLL_MS = 10000
// شبكة أمان: جولة محتوى كاملة على فترات متباعدة، تحسّباً لخلل في الفهرسة نفسها.
//
// ⚠️ **هذه الجولة تُنزّل كل القوائم النشطة كاملةً** (عشراتُ المفاتيح على كل
// صفحة) بصرف النظر عن تغيّرها — فهي أثقل تكلفةٍ دورية في النظام. وكانت كل
// خمس دقائق، أي أن كل موظفٍ يُعيد تنزيل كل شيء ١٢ مرة في الساعة بلا سبب.
// ونبضةُ البصمات (كل ١٠ ثوانٍ) تكفي لالتقاط أي تغيير فعليّ، فدور هذه الجولة
// **احتياطيٌّ بحت** لحالة أن تكذب الفهرسة نفسها — وعشرون دقيقة تفي بذلك.
const FULL_SWEEP_MS = 20 * 60000
// إن تعطّل مسار الفهرسة (نسخة خادم قديمة مثلاً) نعود للسلوك السابق بوتيرته
const FALLBACK_SWEEP_MS = 60000
const VERSION_FAIL_LIMIT = 3
const MAX_BACKOFF_MS = 5 * 60000

// بصمة آخر إصدار معروف لكل مفتاح (بالاسم المطهَّر كما يخزّنه الخادم)
// Westeros: one-to-one (Arabic names in keys must not collide)
const safeStoreKey = (k: string) => k.replace(/[^a-zA-Z0-9_-]/g, c => `~${c.charCodeAt(0).toString(36)}`)
const knownVersions = new Map<string, string>()
let versionFailures = 0
let lastSweep = 0

// ⚡ تجميع القراءات: كل صفحة تُركّب ١١ محرّكاً عالمياً فتطلب ٣٢ مفتاحاً في
// اللحظة نفسها — ٣٢ رحلة ذهاب وإياب قبل أن تستقر الشاشة، وهي سبب البطء
// المزمن. نجمع ما يُطلب خلال نافذة قصيرة في طلب واحد إلى /api/store/batch.
const BATCH_WINDOW_MS = 40
let batchQueue: string[] = []
let batchTimer: ReturnType<typeof setTimeout> | null = null
const batchWaiters = new Map<string, ((r: any) => void)[]>()
// 📚 الإصدار الذي رأته النبضة لكل مفتاح يُجلب لأنه تغيّر — الخادم لا يقدّم من كاش
// قراءته نسخةً بإصدارٍ غيره (`lib/storeReadCache`)، ويقدّم المطابقة لكل الفريق من تنزيلٍ واحد
let batchWants: Record<string, string> = {}

function enqueueRead(key: string, want?: string): Promise<any> {
  return new Promise(resolve => {
    if (!batchWaiters.has(key)) { batchWaiters.set(key, []); batchQueue.push(key) }
    batchWaiters.get(key)!.push(resolve)
    if (want) batchWants[key] = want
    if (!batchTimer) batchTimer = setTimeout(flushBatch, BATCH_WINDOW_MS)
  })
}

async function flushBatch() {
  batchTimer = null
  const keys = batchQueue
  const want = batchWants
  batchQueue = []
  batchWants = {}
  if (!keys.length) return
  const take = (k: string) => {
    const w = batchWaiters.get(k) || []
    batchWaiters.delete(k)
    return w
  }
  try {
    const body = JSON.stringify(Object.keys(want).length ? { keys, want } : { keys })
    const send = () => fetchWithTimeout('/api/store/batch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
    }, READ_TIMEOUT_MS)
    // 🔁 تعثّر شبكةٍ لحظي (لا مهلة) ⇒ محاولةٌ ثانية واحدة بعد ثانية ونصف قبل إعلان العطل
    let res: Response
    try { res = await send() } catch (e) {
      if (isAbort(e)) throw e
      await new Promise(r => setTimeout(r, 1500))
      res = await send()
    }
    if (!res.ok) {
      // فشل الدفعة كلها: كل مفتاح يتلقى «عطل» — لا يُقرأ أبداً كمفتاح فارغ
      const status = res.status
      if (status === 401) noteAuth(true)
      for (const k of keys) take(k).forEach(fn => fn({ error: true, status }))
      return
    }
    noteAuth(false)
    const d = await res.json()
    for (const k of keys) take(k).forEach(fn => fn(d.results?.[k] ?? { error: true }))
  } catch {
    for (const k of keys) take(k).forEach(fn => fn({ error: true }))
  }
}

/** جولة محتوى كاملة لكل المفاتيح النشطة (نافذة التجميع تلمّها في طلب واحد) */
function sweepAll(active: string[]) {
  lastSweep = Date.now()
  for (const key of active) void fetchShared(key)
}

/**
 * `onReturn` = العودة إلى التبويب. كان كل مشترك يجلب **محتوى** مفتاحه كاملاً عند
 * كل عودة (عشرات المفاتيح في كل مرّة) ولو لم يتغيّر حرف. الآن العودة نبضةُ
 * بصماتٍ واحدة كغيرها: لا يُنزَّل إلا ما تغيّر فعلاً — والمفاتيح التي لا يُظهرها
 * الفهرس لصاحب الجلسة (`wallet_`… انظر `/api/store/versions`) تُجلب كما كانت.
 */
// 🧯 تراجعُ النبضة عند ازدحام الخادم (429/5xx/انقطاع): ٢٠ث ⇒ ٤٠ث ⇒ … حتى دقيقتين.
// كان كل تبويبٍ يعيد السؤال كل ١٠ث بلا توقّف، ثم بعد ثلاثة أعطال **ينقلب إلى جولة تنزيلٍ
// كاملة كل دقيقة** — أي أن عطل التخزين كان يضاعف الحمل عليه. الازدحام الآن تراجعٌ لا
// انقلاب؛ والانقلاب للجولة الكاملة باقٍ لمسار فهرسةٍ معطّل فعلاً (404 · نسخة قديمة).
const VERSIONS_MAX_BACKOFF_MS = 2 * 60000
let versionsBusy = 0
let versionsBackoffUntil = 0
// 📨 طلبٌ شرطيّ: بصمة آخر ردٍّ (ETag) ⇒ 304 بلا جسم حين لم يتغيّر شيء
let versionsEtag = ''
let versionsCached: Record<string, string> | null = null
const isBusyStatus = (st: number) => st === 429 || st >= 500
function noteVersionsBusy() {
  versionsBusy++
  versionsBackoffUntil = Date.now() + Math.min(VERSIONS_MAX_BACKOFF_MS, POLL_MS * 2 ** Math.min(versionsBusy, 4))
}

async function pollTick(onReturn = false) {
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
  const active: string[] = []
  for (const [key, h] of hubs) if (h.listeners.size) active.push(key)
  if (!active.length) return
  const now = Date.now()
  if (!onReturn && now < versionsBackoffUntil) return

  // مسار الفهرسة معطّل ⇒ السلوك السابق بوتيرته الهادئة، لا صمت
  if (versionFailures >= VERSION_FAIL_LIMIT) {
    if (onReturn || now - lastSweep >= FALLBACK_SWEEP_MS) sweepAll(active)
    return
  }
  if (!onReturn && now - lastSweep >= FULL_SWEEP_MS) { sweepAll(active); return }

  try {
    // ⏰ نبضة المزامنة هي **مصدر ساعة الخادم**: ترويسة `Date` تصل كل عشر ثوانٍ
    // أصلاً، فتُصحَّح بها أختام البصمات بلا أي طلبٍ إضافي (`lib/clockSkew`)
    const sentAt = Date.now()
    const res = await fetchWithTimeout('/api/store/versions', {
      cache: 'no-store', ...(versionsEtag && versionsCached ? { headers: { 'If-None-Match': versionsEtag } } : {}),
    }, READ_TIMEOUT_MS)
    learnServerClock(res, sentAt)
    let versions: Record<string, string>
    if (res.status === 304 && versionsCached) {
      versions = versionsCached
    } else {
      if (!res.ok) {
        if (res.status === 401) noteAuth(true)
        if (isBusyStatus(res.status)) noteVersionsBusy()
        else versionFailures++
        return
      }
      versions = (await res.json())?.versions || {}
      versionsEtag = res.headers.get('etag') || ''
      versionsCached = versions
    }
    noteAuth(false)
    versionFailures = 0
    versionsBusy = 0
    versionsBackoffUntil = 0
    noteRead(true)   // الخادم ردّ بنجاح ⇒ متاح؛ لا تبقى اللافتة بانتظار مفتاحٍ يتغيّر
    for (const key of active) {
      const sk = safeStoreKey(key)
      const cur = versions[sk]
      if (cur === undefined) { if (onReturn) void fetchShared(key); continue }  // لم يُكتب قط أو مخفيّ عن الفهرس
      if (knownVersions.get(sk) === cur) continue        // لم يتغيّر — لا تنزيل
      // البصمة تُسجَّل بعد جلب ناجح فقط: تسجيلها قبله يبتلع التغيير إن رُفض
      // الجلب (نافذة ما بعد الكتابة أو تراجع ازدحام) فيبقى الجهاز على نسخة قديمة
      void fetchShared(key, false, cur).then(outcome => {
        if (outcome === 'found' || outcome === 'missing') knownVersions.set(sk, cur)
      })
    }
  } catch { noteVersionsBusy() }   // انقطاع/مهلة: تراجع — لا انقلاب لجولة تنزيلٍ كاملة
}

let returnWired = false
function wireReturnCheck() {
  if (returnWired || typeof document === 'undefined') return
  returnWired = true
  // ⏳ لحظةٌ قبل النبضة: iOS يعيد التطبيق قبل أن تعود الشبكة، فطلبٌ فوريّ يفشل
  const RETURN_DELAY_MS = 800
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') setTimeout(() => { void pollTick(true) }, RETURN_DELAY_MS)
  })
  window.addEventListener('online', () => { setTimeout(() => { void pollTick(true) }, RETURN_DELAY_MS) })
}

let globalPoll: ReturnType<typeof setInterval> | null = null
function startGlobalPoll() {
  if (globalPoll) return
  lastSweep = Date.now()
  globalPoll = setInterval(() => { void pollTick() }, POLL_MS)
}
function stopGlobalPollIfIdle() {
  if (!globalPoll) return
  for (const h of hubs.values()) if (h.listeners.size) return
  clearInterval(globalPoll); globalPoll = null
}

/**
 * جلب مُوحَّد: يدمج الطلبات المتزامنة لنفس المفتاح، ويحترم التراجع.
 *
 * `force` يتخطّى **نافذة ما بعد الكتابة** — ويُستعمل حصراً مع البثّ الفوري.
 * 🐛 هذه النافذة كانت سبب «الرسائل بتوصلني متأخر»: بعد أن أُرسل رسالة تُغلَق
 * ست ثوانٍ لا أجلب فيها شيئاً (منعاً لإعادة جلب كتابتي). فإن ردّ الطرف الآخر
 * خلالها، يصل بثّه فيُرفض الجلب، ولا أرى ردّه حتى ينتهي الحظر أو يأتي
 * الاستطلاع بعد عشر ثوانٍ. والبثّ يعني بالتحديد أن **غيري** كتب — وهي اللحظة
 * التي يجب أن نجلب فيها لا أن نمتنع. وتَكرار المحتوى محميٌّ بالبصمة أصلاً
 * (`h.sig`) فلا ضرر في جلبٍ زائد.
 */
async function fetchShared(key: string, force = false, want?: string): Promise<FetchOutcome> {
  const h = hubOf(key)
  if (h.inflight) return h.inflight                       // طلب طائر — شاركه بدل فتح ثانٍ
  if (Date.now() < h.backoffUntil) return 'error'         // تحت التراجع: لا نزيد الضغط
  if (!force && Date.now() - h.lastWrite < WRITE_GRACE_MS) return 'skipped'
  const run = (async (): Promise<FetchOutcome> => {
    try {
      const d = await enqueueRead(key, want)
      // 429/5xx = «خفِّف». الإصرار هنا هو ما صعّد الحظر من التخزين إلى الشبكة كلها.
      // (502/504 أيضاً: «تعذّرت قراءة التخزين» من الخادم هو الازدحام نفسه بوجهٍ آخر)
      if (d?.status === 429 || d?.status === 502 || d?.status === 503 || d?.status === 504) {
        h.failures++
        h.backoffUntil = Date.now() + Math.min(MAX_BACKOFF_MS, 5000 * 2 ** Math.min(h.failures, 6))
        lastError = 'الخادم مزدحم — إعادة المحاولة تلقائياً بعد قليل'
        noteRead(false)
        return 'error'
      }
      if (d?.error) {
        // 🧹 «محجوبٌ عنك الآن» (عضوٌ مقيَّد · «مثل الضيف» — `lib/storeReadAs`) ليس عطلاً عابراً:
        // نسخته المحلية من أيام الصلاحية تُمسح كي لا تبقى تُعرض (`lib/security/staffCachePurge`)
        if (typeof d.denied === 'string' && d.denied) {
          h.sig = ''
          purgeSharedKeyCache(key)
          if (d.denied === GUEST_FROZEN_DENIAL) onGuestFrozenDenial()
        }
        // ٤٠١ ليست ازدحاماً: لا تراجع ولا إعادة محاولة تُصلحها — الجلسة نفسها
        // انتهت، ومن يقرأ الآن يقرأ كاشاً قديماً. تُقال باسمها.
        if (d?.status === 401) lastError = 'انتهت جلستك — سجّل الدخول من جديد'
        noteRead(false)
        return 'error'                                     // عطل قراءة — لا نعرف شيئاً عن المفتاح
      }
      noteRead(true)
      h.failures = 0; h.backoffUntil = 0
      if (!force && Date.now() - h.lastWrite < WRITE_GRACE_MS) return 'skipped'
      if (Array.isArray(d?.value)) {
        // 🚦 القيمة نفسها؟ لا نوزّعها. كان كل استطلاع يدفع مصفوفة جديدة لكل
        // مشترك، فتُعاد رسم شجرة الصفحة كاملة كل دورة ولو لم يتغيّر حرف —
        // وهذا سبب البطء داخل الصفحات لا عدد الطلبات وحده.
        const sig = JSON.stringify(d.value)
        h.verified = true
        if (sig === h.sig) {
          // البصمة نفسها — لكن الكاش قد يكون أُخلي تحت ضغط التخزين. نعيده كي لا
          // يبدأ مشتركٌ جديد (أو تبويبٌ يُفتح لاحقاً) من فراغ.
          try {
            if (localStorage.getItem(cacheKey(key)) === null) safeSetItem(cacheKey(key), sig)
          } catch { /* الكاش تحسين لا شرط */ }
          return 'found'
        }
        h.sig = sig
        keepRescueCopy(key, d.value)
        noteCacheWrite(key, sig, d.value.length, safeSetItem(cacheKey(key), sig))
        h.verified = true
        h.listeners.forEach(fn => fn(d.value))             // نسخة واحدة تُغذّي كل المشتركين
        return 'found'
      }
      if (d?.found === false) { h.verified = true; return 'missing' }
      return 'error'
    } catch { return 'error' }
    finally { h.inflight = null }
  })()
  h.inflight = run
  return run
}

/**
 * A list that lives in the shared server store (Supabase) instead of per-browser
 * localStorage. Every admin change propagates to all users in realtime.
 *
 * - Reads instantly from a localStorage cache, then refreshes from the server.
 * - One-time seeds from `seed` if the server has nothing yet.
 * - `setList(next)` persists to the server and broadcasts to all clients.
 */
export function useSharedList<T>(
  key: string,
  seed?: () => T[] | Promise<T[]>,
): {
  list: T[]
  /** يُرجع وعداً بنتيجة الكتابة على الخادم (`true` = حُفظ) — من لا يحتاجها يتجاهله
   *  كما كان؛ وزرّ النشر (`LoadingButton`) ينتظره كي لا يقول «تم» قبل الحفظ */
  setList: (next: T[]) => Promise<boolean>
  loaded: boolean
  /** آخر قراءة فشلت — «تعذّرت القراءة» لا «لا بيانات» */
  failed: boolean
  /** إعادة جلب فورية من السيرفر — لازمة بعد كتابة تمت خارج الهوك
   *  (appendToSharedList/updateSharedList): قناة البث مضبوطة `self:false`
   *  فالتبويب الكاتب لا يستقبل تحديثه، وتبقى قائمته قديمة حتى الاستطلاع التالي. */
  refresh: () => Promise<void>
} {
  // 🧯 (#185 · ١ ديسمبر) **البداية في الرسم الأوّل، لا في المؤثِّر.** كانت كل نسخةٍ تُركَّب تبدأ بـ`[]` ثم يضبط مؤثِّر
  // الاشتراك القيمةَ الابتدائية + `loaded/failed` — أي **تحديثُ حالةٍ عند كل تركيب**. وفي React 19 يُفرَّغ المؤثِّر متزامناً
  // بعد التزامٍ متزامن ويُحسب تحديثه «متداخلاً»: فصفوفٌ تُركَّب في سلسلة التزاماتٍ متزامنة كانت تبلغ حدّ الـ٥٠ وترمي #185.
  // الآن: القيمة الابتدائية تُحسب هنا (`peekInitial` بلا إنشاء مركز)، والمؤثِّر لا يضبط شيئاً إلا إن تغيّر المفتاح أو
  // تغيّرت القيمة فعلاً بين الرسم والاشتراك — والمستمع لا يضبط مصفوفةً هي نفسها المعروضة.
  const [list, setListState] = useState<T[]>(() => peekInitial(key) as T[])
  const shownRef = useRef<{ key: string; list: unknown[] }>({ key, list })
  shownRef.current.list = list
  const [loaded, setLoaded] = useState(!key)
  /** آخر قراءة فشلت — تُميّز «تعذّرت القراءة» عن «لا بيانات» */
  const [failed, setFailed] = useState(false)
  const seededRef = useRef(false)
  // مرجع لمستمع هذه النسخة — لاستثنائها من البث المحلي بعد الكتابة (حدّثت نفسها)
  const onValueRef = useRef<((v: unknown[]) => void) | null>(null)
  // آخر كتابة محلية صارت على مستوى المفتاح لا النسخة: نسخة تكتب وأخرى تجلب في
  // اللحظة نفسها كانت تمحو الإضافة الجديدة من الشاشة قبل أن تستقر على السيرفر
  // `isSeed` تُمرَّر للسيرفر ليرفض أي زرع فارغ فوق مفتاح عامر — الحاجز الأخير
  // ضد تكرار محو الفواتير والرصيد الإعلاني
  const persist = useCallback(async (next: T[], broadcast = true, isSeed = false) => {
    // مفتاحٌ فارغ = هوكٌ معطَّل بقرار الصفحة (بلا صلاحية) — لا كتابة ولا مركز
    if (!key) return false
    const h = hubOf(key)
    // 🛑 **لا كتابة قبل قراءةٍ مؤكَّدة من الخادم.**
    // هذا هو الحاجز الأول ضد المحو: ما على الشاشة قد يكون كاشاً قديماً أو
    // فراغاً بعد قراءة فاشلة، وإرساله كاملاً يدهس الملف الحقيقي. نحاول قراءةً
    // واحدة فوراً، فإن تعذّرت رفضنا الحفظ وأبلغنا بدل أن نخاطر.
    if (!h.verified) {
      const out = await fetchShared(key, true)
      if (out === 'error') {
        lastError = 'تعذّرت قراءة النسخة الحالية — لم يُحفظ شيء حمايةً لبياناتك'
        notifyWriteBlocked('تعذّر الوصول للخادم — لم يُحفظ التعديل حمايةً لبياناتك. تحقّق من الاتصال وأعد المحاولة.')
        return false
      }
    }
    h.lastWrite = Date.now()
    // ⚡ **الشاشة أولاً**: الحالة تتغيّر الآن فتُرسم النقرة في الإطار التالي،
    // وما لا يراه المستخدم (فرق السجل · نسخة النجاة · كاش التخزين المحلي —
    // تحليلٌ وتسلسلٌ للقائمة كاملة) ينتظر ما بعد الرسم. كان كله متزامناً داخل
    // معالج النقرة فيؤخّر أول رسمٍ بقدر حجم القائمة. الترتيب بينها كما هو.
    setListState(next)
    await afterPaint()
    // 📜 تسجيل تلقائي في سجل الحركات: أي إضافة/حذف/تعديل على أي قائمة مشتركة
    // تُلتقط هنا مركزياً (بدل الاعتماد على استدعاء يدوي في كل صفحة)
    try { autoAudit(key, list, next) } catch { /* السجل لا يعطل الحفظ */ }
    keepRescueCopy(key, next)
    safeSetItem(cacheKey(key), JSON.stringify(next))
    // 📦 نفس سقف الـ413 — الفرق بالمعرّف بدل القائمة كاملة (البذر لا يمرّ هنا)
    const bigOps = !isSeed && Array.isArray(list) ? bigWriteOps(list, next) : null
    if (bigOps) {
      const ok = await patchSharedList(key, bigOps as any)
      if (!ok) {
        h.lastWrite = 0; h.sig = ''; h.verified = false
        notifyWriteBlocked(`لم يُحفظ التعديل — ${lastError}`)
        await fetchShared(key, true)
      }
      return ok
    }
    try {
      const req = await jsonRequestBody({
        key, value: next, seed: isSeed,
        prevLength: Array.isArray(list) ? list.length : undefined,
      })
      const res = await fetch('/api/store', { method: 'POST', headers: req.headers, body: req.body })
      // ⛔ `fetch` لا يرمي عند 4xx. كان الرفض يمرّ من هنا كأنه نجاح، فيثبّت
      // المتصفح ما رفضه السيرفر: الحالة والكاش والبصمة كلها تصير القيمة
      // المرفوضة، وتُوزَّع على كل نسخ الهوك. حارس الزرع على السيرفر كان يحمي
      // الملف فعلاً، لكن الشاشة تُظهر الفراغ الذي كتبته هي — فتبدو البيانات
      // «مختفية» وهي سليمة على السيرفر.
      if (!res.ok) {
        h.lastWrite = 0            // لا نافذة سماح: نريد الحقيقة الآن
        h.sig = ''                 // أبطل البصمة كي لا تُبتلع القيمة الحقيقية
        try { localStorage.removeItem(cacheKey(key)) } catch { /* quota */ }
        // 🛡️ رفضٌ من حارس الكتابة (409) = «نسختك أقدم وكان سيختفي كذا عنصراً».
        // نقولها بصراحة: رسالة «تعذّر الحفظ» المبهمة كانت تدفع المستخدم لإعادة
        // المحاولة بنفس النسخة القديمة مراراً بدل أن يعرف أنها هي المشكلة.
        const body = await res.json().catch(() => ({} as any))
        if (res.status === 409 && (body?.error === 'stale_base' || body?.error === 'stale_base_unknown')) {
          lastError = guardMessage({ allow: false, reason: body.error, storedLength: Number(body.storedLength) || 0, lost: Number(body.lost) || 0 })
          notifyWriteBlocked(lastError)
        } else {
          lastError = `رفض السيرفر الكتابة (${res.status}${body?.error ? ` — ${body.error}` : ''})`
          const m = typeof body?.message === 'string' ? body.message : ''
          // 🌐 بلغة الواجهة (`<html lang>`) — نصٌّ إنجليزيٌّ صريح لا مفتاح: هذا الملف في الهيكل ولا يحمل أجزاء القاموس
          const uiEn = document.documentElement?.getAttribute('lang') === 'en'
          notifyWriteBlocked(m
            ? (uiEn ? `Change not saved — ${m}` : `لم يُحفظ التعديل — ${m}`)
            : (uiEn ? 'Change not saved — the correct version was reloaded from the server. Review it, then redo your change.'
              : 'لم يُحفظ التعديل — أُعيد تحميل النسخة الصحيحة من الخادم. راجعها ثم أعد التعديل.'))
        }
        h.verified = false         // نسختنا مشكوك فيها حتى تُقرأ من جديد
        await fetchShared(key, true)   // أعد الحقيقة إلى الشاشة فوراً
        return false
      }
      h.lastWrite = Date.now()   // اكتمال الكتابة يجدد النافذة
      h.sig = JSON.stringify(next)   // ما كتبناه هو الحالي — لا يُعاد توزيعه
      // كل نسخ الهوك لنفس المفتاح تُحدَّث فوراً — لا تنتظر جولة جلب
      h.listeners.forEach(fn => { if (fn !== onValueRef.current) fn(next as unknown[]) })
      if (broadcast) broadcastSync({ type: 'store', key })
      return true
    } catch {
      // ⚠️ انقطاعُ الشبكة لا يعني «حُفظ محلياً». الحالة والكاش صارا يحملان
      // التعديل، فتبدو الشاشة كأن كل شيء تمام — ثم تمسحه أول نبضة مزامنة بلا
      // أن يعرف أحد. نُبطل الادّعاء ونقولها.
      const hh = hubOf(key)
      hh.lastWrite = 0; hh.sig = ''; hh.verified = false
      try { localStorage.removeItem(cacheKey(key)) } catch { /* quota */ }
      lastError = 'انقطع الاتصال أثناء الحفظ — لم يصل التعديل للخادم'
      notifyWriteBlocked('انقطع الاتصال — لم يُحفظ التعديل على الخادم. أعد المحاولة بعد عودة الشبكة.')
      void fetchShared(key, true)
      return false
    }
  }, [key, list])

  // ⚠️ ثلاث حالات لا حالتان. خلط «فشلت القراءة» بـ«المفتاح فارغ» هو ما محا
  // ملف الفواتير بالكامل: أي عطل شبكة لحظي كان يُقرأ كأن المفتاح لا وجود له،
  // فيُزرع فوقه `[]` ويُكتب على السيرفر فتضيع البيانات الحقيقية للجميع.
  // القراءة نفسها انتقلت إلى fetchShared: طلب واحد لكل مفتاح مهما تعدّدت النسخ.
  const fetchFromServer = useCallback(async () => {
    const out = await fetchShared(key)
    setFailed(out === 'error')
    return out
  }, [key])

  useEffect(() => {
    // 🚫 **مفتاحٌ فارغ = لا قراءة إطلاقاً.** هذا هو الشكل الصحيح لـ«ما لا يُعرض
    // لا يُنزَّل»: الصفحة تمرّر `''` حين لا يملك المستخدم صلاحية هذا القسم، فلا
    // يُسجَّل مركزٌ ولا يُطلَق طلبٌ ولا يدخل المفتاح في الاستطلاع الدوري. والبديل
    // — قراءةُ كل شيء ثم إخفاؤه في الواجهة — يُنزّل على كل موظفٍ بياناتٍ لا يراها،
    // وهو بعينه ما جعل فتحة الصفحة ثقيلة. ولا شرطَ حول الهوك نفسه: الحارس
    // **داخل** المؤثِّر فيبقى عدد الهوكات ثابتاً في كل رسمة.
    const keyChanged = shownRef.current.key !== key
    shownRef.current.key = key
    // (كل ضبطٍ هنا مشروطٌ بتغيّرٍ فعليّ — انظر رأس الهوك: لا تحديثَ حالةٍ عند مجرّد التركيب)
    const show = (v: unknown[]) => { if (shownRef.current.list !== v) { shownRef.current.list = v; setListState(v as T[]) } }
    if (!key) { show(EMPTY_LIST); setLoaded(true); setFailed(false); return }
    // 0) الاشتراك في مركز المفتاح: أي جلب ناجح — أياً كانت النسخة التي أطلقته —
    //    يغذّي كل المشتركين، فلا تجلب كل نسخة لنفسها. والمستمع **لا يضبط القيمة المعروضة نفسها** (المركز يوزّع
    //    مصفوفةً واحدة على الجميع — فالمقارنة بالمرجع تكفي ولا تكلّف تسلسلاً)
    const hub = hubOf(key)
    const onValue = (v: unknown[]) => show(v)
    onValueRef.current = onValue
    hub.listeners.add(onValue)

    // 1) بداية فورية: من بصمة المركز إن وُجدت، وإلا من الكاش المحلي — والتصفير
    // عند غيابهما معاً، فتغييرُ المفتاح (كقنوات الدردشة) لا يُبقي رسائل القناة
    // السابقة معروضة ثم يكتبها داخل الجديدة عند أول إرسال. (`parseShared` يعيد **المصفوفة نفسها** للنصّ نفسه،
    // فالتركيب العاديّ لا يضبط شيئاً: الرسم الأوّل حسبها بالفعل)
    show(initialFor(key, hub.sig))
    if (keyChanged) { setLoaded(false); setFailed(false) }

    // 2) authoritative from server (seed once if empty)
    let cancelled = false
    ;(async () => {
      let outcome = await fetchFromServer()
      // عطل لحظي؟ نعيد المحاولة مرة قبل أي قرار — لا نزرع فوق مفتاح لم نتأكد منه
      if (outcome === 'error') {
        await new Promise(r => setTimeout(r, 1200))
        if (!cancelled) outcome = await fetchFromServer()
      }
      // الزرع فقط عندما يؤكّد السيرفر أن المفتاح غير موجود أصلاً، ومرة واحدة
      // لكل مفتاح مهما تعدّدت نسخ الهوك المركّبة له في الصفحة
      if (!cancelled && outcome === 'missing' && seed && !seededRef.current && !seedingKeys.has(key)) {
        seededRef.current = true
        seedingKeys.add(key)
        try {
          const seeded = await seed()
          // 🛑 الزرع الفارغ لا يُكتب. المفتاح الغائب يُقرأ فارغاً أصلاً، فكتابة
          // `[]` فوقه لا تضيف شيئاً — لكنها تثبّت الفراغ في الحالة والكاش
          // والبصمة وتوزّعه على كل نسخ الهوك. وهذا ما جعل «حسابات العملاء»
          // تبدو مختفية: محرّك التجديدات يركّب `useSharedList(…, () => [])`،
          // فيكفي جوابُ «غير موجود» واحد ليُفرَّغ ما تراه الشاشة في كل مكان.
          if (seeded.length) await persist(seeded, true, true)
        } finally { seedingKeys.delete(key) }
      }
      if (!cancelled) { setFailed(outcome === 'error'); setLoaded(true) }
    })()

    // 3) realtime: any client changed this key → re-fetch (مدموج عبر fetchShared)
    const unsub = subscribeSync((p) => {
      // البثّ = غيري كتب ⇒ اجلب فوراً ولو كنتُ كتبتُ قبل ثانية
      if (p.type === 'store' && p.key === key) void fetchShared(key, true)
    })

    // 4) استطلاع احتياطي حين يسقط البث (نوم الموبايل، تعثّر الشبكة).
    //    مؤقّت واحد لكل مفتاح: يُنشأ مع أول مشترك ويُلغى مع آخر من يغادر.
    startGlobalPoll()
    wireReturnCheck()   // العودة للتبويب: نبضة بصمات واحدة لكل الصفحة — لا جلب لكل مفتاح

    return () => {
      cancelled = true; unsub()
      hub.listeners.delete(onValue)
      if (!hub.listeners.size) {
        hubs.delete(key); cachedText.delete(key)
        // تحليل الكاش يُنسى **بعد** الالتزام: نسخةٌ تُركَّب مكانها في الالتزام نفسه (مفتاحٌ تغيّر · إعادة تركيب) تجده فتأخذ
        // المصفوفة نفسها التي حسبها رسمها الأوّل — فلا تحديثَ حالةٍ لمجرّد التركيب
        setTimeout(() => { if (!hubs.get(key)?.listeners.size) parsedInitial.delete(key) }, 0)
      }
      stopGlobalPollIfIdle()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return {
    list,
    setList: (next: T[]) => persist(next),
    loaded,
    /**
     * ⚠️ **فشلت القراءة** — وليس «المفتاح فارغ».
     * `loaded` كان يصير `true` أياً كانت النتيجة، حتى بعد محاولتين فاشلتين،
     * فتعرض الصفحة «لا توجد بيانات» بينما السيرفر لم يُسأل أصلاً بنجاح.
     * هذا ما يجعل «حسابات العملاء» تبدو **ذاهبة** وهي سليمة على الخادم.
     * الصفحات التي تعرض فراغاً يجب أن تفرّق بين الحالتين.
     */
    failed,
    refresh: async () => { await fetchFromServer() },
  }
}
