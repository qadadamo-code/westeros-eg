// 👑 **أدوات المراقبة للمالك وحده** — منطقٌ خالص يُختبَر بلا شبكة (`scratchpad/owner-only-monitoring-test.ts`).
//
// بطلب المالك نصّاً: «الغي وضع المراقبة من كل الناس الا من محمد قدادة، بس هو الوحيد اللي مخوّل يشوف
// كل اشي. وباقي الإدارة لا.. علشان يكون أمان للموظفين أكتر». فكل ميزةٍ يرى بها مستخدمٌ زملاءه
// (التصفّح كموظف · الكاميرات · الموقع · تسجيلات مكالمات غيره · الخاملون · سجلّ النشاط · دفتر
// الأمان · خريطة المكتب الحيّة · «من أونلاين وفي أي صفحة» · محادثات الفريق الثنائية) تمرّ بهذا
// الحكم الواحد — لا بقائمة إيميلات ولا بدور `management`.
//
// **المالك** = دور `boss` **و**معرّفٌ من الإدارة الكاملة (`isFullAdmin`) معاً، غير مقيَّد (`m`)،
// ليس جلسة عرضٍ تجريبي (`d`) ولا طلباً يُخدَم «كموظفٍ آخر» (`va`). هو نفسه حكم «شاهد مباشر»
// منذ البداية (`lib/liveView/model.isLiveViewOwner` يعيد تصدير هذا). باقي الإدارة الكاملة لا.
//
// الخادم: `lib/ownerOnlyServer` (يقرأ العضوية المقيَّدة طازجةً من السجلّ).
import { isFullAdmin } from '@planet/utils/permissions'

export interface OwnerSessionLike { i?: string; r?: string; d?: unknown; va?: string; m?: string }

/** 👑 حكم الخادم على جلسةٍ موقَّعة. `restricted` = عضوية مقيَّدة من السجلّ الطازج (فريلانسر · مورّد) */
export function isOwnerSession(s: OwnerSessionLike | null | undefined, restricted = false): boolean {
  if (!s || !s.i || s.d || s.va || s.m || restricted) return false
  return String(s.r || '') === 'boss' && isFullAdmin(s.i)
}

/** نفس الحكم من أجزائه (القائمة الجانبية تملك الدور و`isFullAdmin` والتقييد لا الجلسة) */
export function isOwnerParts(role: string | null | undefined, fullAdmin: boolean, restricted = false): boolean {
  return !restricted && fullAdmin && String(role || '') === 'boss'
}

/**
 * نسخة الواجهة — **إظهارٌ لا حراسة** (الحكم الحقيقي على الخادم في كل مسار). أثناء «تتصفّح كـ»
 * (`impersonating`) لا شيء: الواجهة تُعرض كالموظف، وطلباتها تُخدَم كالموظف.
 */
export function isOwnerUser(u: { id?: string; role?: string; memberType?: string | null } | null | undefined, impersonating: boolean): boolean {
  if (!u || impersonating) return false
  if (u.memberType && u.memberType !== 'employee') return false
  return isOwnerParts(u.role, isFullAdmin(u.id))
}

// ── 💬 المحادثات الفردية `chat_<أ>-<ب>` (المعرّفان مرتّبان ومفصولان بشرطة) ──────────────
//
// المعرّفات نفسها فيها شرطات (`emp-001`) فلا يُقسَم المفتاح — يُسأل: هل هو `<أنا>-<آخر>` أو
// `<آخر>-<أنا>` بالترتيب نفسه الذي يبنيه `dmKeyOf`؟ مفاتيح `chat_` المشتركة غير الفردية
// (`chat_groups` · `chat_pings` · `chat_index` · `chat_ai_members` · `chat_nudge_log`) بلا شرطة.
// والجروبات `grp_*` خارج هذا كلّه (عضويتها في `chat_groups`).

const DM_PREFIX = 'chat_'
/** بادئاتٌ تحت `chat_` ليست محادثةً فردية بذاتها (`chat_posts_<محادثة>` يُحكم بمحادثته) */
const NON_DM_SUBPREFIXES = ['posts_', 'seen_', 'dock_', 'topics_']

/** جسم مفتاح المحادثة الفردية (`<أ>-<ب>`) أو `null` إن لم يكن مفتاحَ محادثةٍ فردية */
export function dmBodyOf(key: string): string | null {
  const k = String(key || '')
  if (!k.startsWith(DM_PREFIX)) return null
  const body = k.slice(DM_PREFIX.length)
  if (!body || !body.includes('-') || NON_DM_SUBPREFIXES.some(p => body.startsWith(p))) return null
  return body
}

/**
 * مفتاحٌ يحمل محتوى محادثةٍ فردية: المحادثة نفسها، أو منشوراتها (`chat_posts_chat_<أ>-<ب>`)،
 * أو إيصالات قراءتها (`chatwa_reads_chat_<أ>-<ب>`)، أو مواضيعها وقراءات مواضيعها
 * (`chat_topics_chat_…` · `chatwa_topic_reads_chat_…`). يعيد مفتاح المحادثة أو `null`.
 */
export function dmConvOfKey(key: string): string | null {
  const k = String(key || '')
  if (dmBodyOf(k)) return k
  // 🗂️ مواضيع المحادثة (`chat_topics_<محادثة>`) وقراءاتها (`chatwa_topic_reads_<محادثة>`) — `lib/chatTopics`
  for (const pre of ['chat_posts_', 'chatwa_reads_', 'chat_topics_', 'chatwa_topic_reads_']) {
    if (k.startsWith(pre) && dmBodyOf(k.slice(pre.length))) return k.slice(pre.length)
  }
  return null
}

/** هل `me` أحد طرفي هذه المحادثة الفردية؟ (`dmKeyOf(a,b)` = `chat_` + `[a,b].sort().join('-')`) */
export function isDmParticipant(convKey: string, me: string | null | undefined): boolean {
  const body = dmBodyOf(convKey)
  if (!body || !me) return false
  if (body.startsWith(`${me}-`)) {
    const other = body.slice(me.length + 1)
    return !!other && other !== me && [me, other].sort()[0] === me
  }
  if (body.endsWith(`-${me}`)) {
    const other = body.slice(0, body.length - me.length - 1)
    return !!other && other !== me && [me, other].sort()[0] === other
  }
  return false
}

export type DmOp = 'read' | 'write'

/**
 * 💬 الحكم على مفتاحٍ يحمل محتوى محادثةٍ فردية: الطرفان قراءةً وكتابة، والمالك قراءةً وحده.
 * `null` = ليس مفتاح محادثةٍ فردية (لا رأي لهذا الحارس).
 */
export function dmKeyVerdict(key: string, op: DmOp, who: { id: string | null | undefined; owner: boolean; demo?: boolean; cron?: boolean }): { allow: boolean; error?: string } | null {
  const conv = dmConvOfKey(key)
  if (!conv) return null
  if (who.cron || who.demo) return { allow: true }
  if (isDmParticipant(conv, who.id)) return { allow: true }
  if (op === 'read' && who.owner) return { allow: true }
  return { allow: false, error: 'chat_not_participant' }
}

/** فهرس آخر رسالة (`chatwa_index`): سطور المحادثات الفردية لطرفيها وحدهما (والمالك) — والقنوات كما هي */
export function chatIndexForViewer<T extends { id?: unknown }>(value: unknown, me: string, owner: boolean): T[] | unknown {
  if (owner || !Array.isArray(value)) return value
  return (value as T[]).filter(e => {
    const id = String((e as any)?.id || '')
    return !dmBodyOf(id) || isDmParticipant(id, me)
  })
}
