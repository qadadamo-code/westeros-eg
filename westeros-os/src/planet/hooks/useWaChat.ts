'use client'
// 💬 هوكات الدردشة على نمط واتساب — **مصدرٌ واحد** لصفحة الدردشات والمرسى معاً.
//
// كانت الصفحة والمرسى يبنيان قائمة القنوات كلٌّ بطريقته، فتفترق مفاتيح قنوات
// العملاء (الصفحة تمرّ بالأسماء المستعارة والمرسى لا) ويفترق عدّ غير المقروء
// (الصفحة بالنبضة والهيدر بالإشعارات). هنا كل ذلك في مكانٍ واحد:
//   • `useChatDirectory` — القنوات المرئية بقواعد الصفحة حرفياً.
//   • `useChatUnread`   — غير المقروء **من الإشعارات نفسها** التي يعدّها الهيدر
//     والقائمة الجانبية (`unreadUnder('/chats')`)، والنبضة احتياطٌ فوري.
//   • `useChatPrefs`    — تثبيت/كتم/أرشفة/مفضّلة/آخر قراءة في مساحة المستخدم الخاصّة.
//   • `useChatIndex`    — آخر رسالة لكل محادثة لسطر المعاينة.
//   • `useChatReads`    — آخر قراءة لكل عضو لعلامة ✓✓ الزرقاء.
//   • `useTypingMap`    — «يكتب…» عبر قناة البثّ القائمة، بلا أي تخزين.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '@planet/store/useStore'
import { useShallow } from 'zustand/react/shallow'
import { useSharedList, patchSharedList } from '@planet/hooks/useSharedList'
import { useAllClients } from '@planet/hooks/useAllClients'
import { useVisibleClients } from '@planet/hooks/useVisibleClients'
import { useAllEmployees } from '@planet/hooks/useAllEmployees'
import { useNotifications } from '@planet/hooks/useNotifications'
import { isManagement } from '@planet/utils/permissions'
import { privKey } from '@planet/lib/privateKeys'
import { CLIENT_ALIASES } from '@planet/lib/clientAliases'
import { OTHER_DEPT, deptLabel, deptIcon, orderDepts } from '@planet/lib/deptGroups'
import { summarizeChatUnread, isChatLink, type ChatNotifLike } from '@planet/lib/chatUnread'
import { clearPing, readPings } from '@planet/lib/chatPings.client'
import { CHAT_PINGS_KEY, unreadConvs, readSeenMap, type PingMap } from '@planet/lib/chatPings'
import { broadcastSync, subscribeSync } from '@planet/lib/realtime'
import type { PatchOp } from '@planet/lib/patchOps'
import { ONLINE_THRESHOLD_MS } from '@planet/lib/presence'
import type { ChatRowData } from '@planet/components/chat/wa/WaParts'
import {
  CHAT_INDEX_KEY, CHAT_PREFS_SUFFIX, CHAT_STARRED_SUFFIX, chatReadsKey, previewOf, sortChats,
  type Receipt, type ChatIndexEntry, type ChatPref, type ChatReadMark, type StarredRef, type WaConv, type WaMessage,
} from '@planet/lib/waChat'
import { visibleInterval } from '@planet/lib/visibleInterval'
import { activityByKey, rowLastAt } from '@planet/lib/chatOrder'
import { fmtDate, fmtTime } from '@planet/lib/intlLocale'

// ── 🧰 قائمةٌ مفتاحها المعرّف — تعديلٌ بالعنصر (`patch`) مع عرضٍ متفائل فوري ──
export function useKeyedList<T extends { id: string }>(key: string) {
  const { list, loaded, failed } = useSharedList<T>(key)
  const [opt, setOpt] = useState<Record<string, T>>({})
  const map = useMemo(() => {
    const m: Record<string, T> = {}
    for (const x of list) if (x && typeof x.id === 'string') m[x.id] = x
    for (const [k, v] of Object.entries(opt)) m[k] = v
    return m
  }, [list, opt])
  const mapRef = useRef(map)
  mapRef.current = map
  /** يعدّل عنصراً بدالة على أحدث نسخة — والكتابة للعنصر وحده فلا يُدهس غيره */
  /** يعيد وعد الكتابة (`true` = حُفظ) — لمن يبني على المخزَّن بعدها (فهرس الربط `lib/chatTopicLinks`) */
  const update = useCallback((id: string, fn: (cur: T | undefined) => T | null): Promise<boolean> => {
    if (!key || !id) return Promise.resolve(false)
    const next = fn(mapRef.current[id])
    if (!next) return Promise.resolve(false)
    setOpt(o => ({ ...o, [id]: next }))
    return patchSharedList<T>(key, [{ id, item: next }]).catch(() => false).finally(() => {
      setOpt(o => { if (o[id] !== next) return o; const n = { ...o }; delete n[id]; return n })
    })
  }, [key])
  return { map, list, loaded, failed, update }
}

// ── ⚙️ تفضيلاتي لكل محادثة ─────────────────────────────────────────────────
export function useChatPrefs() {
  const { currentUser } = useStore(useShallow(s => ({ currentUser: s.currentUser })))
  const uid = currentUser?.id || ''
  const { map, update, loaded, failed } = useKeyedList<ChatPref>(uid ? privKey(uid, CHAT_PREFS_SUFFIX) : '')
  // 🛑 **لا كتابة قبل قراءةٍ مؤكَّدة.** التعديل يستبدل عنصر المحادثة كاملاً،
  // فكتابةٌ قبل وصول النسخة الحالية (أو بعد قراءةٍ فاشلة) كانت ستمحو التثبيت
  // والكتم والأرشفة بعنصرٍ فارغ. ما يُطلب قبل القراءة ينتظرها ثم يُطبَّق.
  const ready = loaded && !failed
  const queue = useRef<[string, Partial<ChatPref> | ((cur: ChatPref) => Partial<ChatPref>)][]>([])
  const apply = useCallback((convKey: string, patch: Partial<ChatPref> | ((cur: ChatPref) => Partial<ChatPref>)) => {
    update(convKey, cur => {
      const base: ChatPref = cur || { id: convKey }
      const p = typeof patch === 'function' ? patch(base) : patch
      const next = { ...base, ...p, id: convKey }
      return JSON.stringify(next) === JSON.stringify(base) && cur ? null : next
    })
  }, [update])
  useEffect(() => {
    if (!ready || !queue.current.length) return
    const q = queue.current.splice(0)
    q.forEach(([k, p]) => apply(k, p))
  }, [ready, apply])
  const setPref = useCallback((convKey: string, patch: Partial<ChatPref> | ((cur: ChatPref) => Partial<ChatPref>)) => {
    if (!ready) { queue.current.push([convKey, patch]); return }
    apply(convKey, patch)
  }, [ready, apply])
  return { prefs: map, setPref, loaded: ready }
}

// ── ⭐ رسائلي المميّزة بنجمة (نسخٌ في مساحتي الخاصّة) ──────────────────────
export function useStarred() {
  const { currentUser } = useStore(useShallow(s => ({ currentUser: s.currentUser })))
  const uid = currentUser?.id || ''
  const key = uid ? privKey(uid, CHAT_STARRED_SUFFIX) : ''
  const { map, list } = useKeyedList<StarredRef>(key)
  const toggle = useCallback((conv: string, m: WaMessage, on: boolean) => {
    if (!key) return
    const id = `${conv}|${m.id}`
    const item: StarredRef | null = on ? {
      id, conv, msgId: m.id, at: new Date().toISOString(), fromName: m.fromName,
      preview: previewOf(m).slice(0, 200), createdAt: m.createdAt,
    } : null
    // الإزالة من **قائمتي الخاصّة** لا من الرسالة — والرسالة نفسها تحمل `starredBy`
    void patchSharedList<StarredRef>(key, [{ id, item }])
  }, [key])
  const starred = useMemo(() => Object.values(map).filter(Boolean).sort((a, b) => b.at.localeCompare(a.at)), [map])
  return { starred, toggle, raw: list }
}

// ── 🗂️ فهرس آخر رسالة ──────────────────────────────────────────────────────
export function useChatIndex() {
  const { map, loaded } = useKeyedList<ChatIndexEntry>(CHAT_INDEX_KEY)
  return { index: map, loaded }
}

/** يحدّث سطر المعاينة بعد الإرسال — تعديلٌ بالعنصر فلا تتدافع محادثتان */
export function bumpChatIndex(convKey: string, m: WaMessage): void {
  if (!convKey) return
  const item: ChatIndexEntry = {
    id: convKey, at: m.createdAt, msgId: m.id, fromId: m.fromId, fromName: m.fromName,
    preview: previewOf(m).slice(0, 90), readBy: [m.fromId],
  }
  void patchSharedList<ChatIndexEntry>(CHAT_INDEX_KEY, [{ id: convKey, item }])
}

/**
 * 🩹 سطر الفهرس متأخّرٌ عن آخر رسالةٍ في المحادثة المفتوحة (فشلت كتابته بعد
 * الإلحاق، أو كُتبت الرسالة من طريقٍ لا يحدّثه) ⇒ يُكتب من الرسالة نفسها، وأنا
 * قارئُها. كتابةٌ واحدة بالعنصر عند الفتح فقط — بعدها يطابق السطرُ الرسالةَ فلا تتكرّر.
 */
export function healChatIndex(convKey: string, m: WaMessage, me: string): void {
  if (!convKey || !m?.id || !m.createdAt) return
  const item: ChatIndexEntry = {
    id: convKey, at: m.createdAt, msgId: m.id, fromId: m.fromId, fromName: m.fromName,
    preview: previewOf(m).slice(0, 90), readBy: Array.from(new Set([m.fromId, me].filter(Boolean))),
  }
  void patchSharedList<ChatIndexEntry>(CHAT_INDEX_KEY, [{ id: convKey, item }])
}

/** قرأتُ آخر رسالة ⇒ أضيف نفسي إلى `readBy` (لعلامتي القائمة) */
export function markIndexRead(entry: ChatIndexEntry | undefined, me: string): void {
  if (!entry || !me || entry.fromId === me || (entry.readBy || []).includes(me)) return
  void patchSharedList<ChatIndexEntry>(CHAT_INDEX_KEY, [{ id: entry.id, item: { ...entry, readBy: [...(entry.readBy || []), me] } }])
}

/**
 * 🧩 تعبئة الفهرس لمرّة واحدة — المحادثات التي سبقت الفهرس بلا سطر معاينة.
 * قراءةٌ مجمّعة (`/api/store/batch`) بدفعاتٍ صغيرة، وتعديلٌ واحد بالعناصر.
 * مرّةً لكل جلسة، وللمفاتيح الغائبة وحدها — فلا تتكرّر مع كل فتحة.
 */
export function useIndexBackfill(keys: string[], index: Record<string, ChatIndexEntry>, ready: boolean, me: string) {
  const done = useRef(false)
  useEffect(() => {
    if (!ready || !me || done.current || !keys.length) return
    const flag = `wa_idx_backfill_${me}`
    try { if (sessionStorage.getItem(flag)) { done.current = true; return } } catch { /* محجوب */ }
    done.current = true
    const missing = keys.filter(k => !index[k]).slice(0, 180)
    if (!missing.length) return
    ;(async () => {
      const ops: PatchOp<ChatIndexEntry>[] = []
      for (let i = 0; i < missing.length; i += 45) {
        const chunk = missing.slice(i, i + 45)
        try {
          const res = await fetch('/api/store/batch', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ keys: chunk }),
          })
          const data = await res.json().catch(() => ({}))
          for (const k of chunk) {
            const v = data?.results?.[k]?.value
            if (!Array.isArray(v) || !v.length) continue
            // 🧾 رسائل النظام (`lib/chatTopics`) لا تصير سطر معاينة
            const last = ([...v].reverse().find((x: any) => x && !x.system) || v[v.length - 1]) as WaMessage
            if (!last?.createdAt) continue
            ops.push({ id: k, item: {
              id: k, at: last.createdAt, msgId: last.id, fromId: last.fromId, fromName: last.fromName,
              preview: previewOf(last).slice(0, 90), readBy: [last.fromId],
            } })
          }
        } catch { /* التعبئة تحسين لا شرط */ }
      }
      if (ops.length) await patchSharedList<ChatIndexEntry>(CHAT_INDEX_KEY, ops)
      try { sessionStorage.setItem(flag, '1') } catch { /* محجوب */ }
    })()
  }, [ready, me, keys, index])
}

// ── ✓✓ قراءات المحادثة ─────────────────────────────────────────────────────
export function useChatReads(convKey: string) {
  const { map } = useKeyedList<ChatReadMark>(convKey ? chatReadsKey(convKey) : '')
  const reads = useMemo(() => {
    const out: Record<string, string> = {}
    for (const [u, r] of Object.entries(map)) if (r?.at) out[u] = r.at
    return out
  }, [map])
  const readsRef = useRef(reads)
  readsRef.current = reads
  /** أعلن قراءتي حتى `at` — ولا كتابة إن لم يتقدّم شيء */
  const markRead = useCallback((me: string, at: string) => {
    if (!convKey || !me || !at) return
    if ((readsRef.current[me] || '') >= at) return
    readsRef.current = { ...readsRef.current, [me]: at }
    void patchSharedList<ChatReadMark>(chatReadsKey(convKey), [{ id: me, item: { id: me, at } }])
  }, [convKey])
  return { reads, markRead }
}

// ── ✍️ «يكتب…» ─────────────────────────────────────────────────────────────
// مخزنٌ واحد على مستوى الوحدة: مستمعٌ واحد لقناة البثّ مهما تعدّدت النوافذ.
type TypingMap = Record<string, Record<string, { name: string; at: number }>>
let typingState: TypingMap = {}
const typingSubs = new Set<(m: TypingMap) => void>()
let typingUnsub: (() => void) | null = null
let typingTimer: ReturnType<typeof setInterval> | null = null
const TYPING_TTL = 5000

function emitTyping() { typingSubs.forEach(fn => fn(typingState)) }
function ensureTypingListener() {
  if (typingUnsub) return
  typingUnsub = subscribeSync(p => {
    if (p?.type !== 'chat_typing' || !p.key || !p.id) return
    const cur = { ...(typingState[p.key] || {}) }
    if (p.stop) delete cur[p.id]
    else cur[p.id] = { name: String(p.name || ''), at: Date.now() }
    typingState = { ...typingState, [p.key]: cur }
    emitTyping()
    sweepWhileTyping()
  })
}
/** ⚡ مُنظِّف «يكتب…» المنتهي يعمل **ما دام أحدٌ يكتب** فقط — كان نبضةً كل ١٫٥ث على كل صفحة
 *  (المرسى يركّب هذا الهوك دائماً) والقائمة فارغة في أغلب الوقت */
function sweepWhileTyping() {
  if (typingTimer || !Object.keys(typingState).length) return
  typingTimer = setInterval(() => {
    const now = Date.now()
    let changed = false
    const next: TypingMap = {}
    for (const [k, who] of Object.entries(typingState)) {
      const keep: Record<string, { name: string; at: number }> = {}
      if (!Object.keys(who).length) changed = true   // مفتاحٌ أُفرغ بـ«توقّف» ⇒ يُزال فيتوقّف المُنظِّف
      for (const [id, v] of Object.entries(who)) {
        if (now - v.at < TYPING_TTL) keep[id] = v
        else changed = true
      }
      if (Object.keys(keep).length) next[k] = keep
    }
    if (changed) { typingState = next; emitTyping() }
    if (!Object.keys(typingState).length && typingTimer) { clearInterval(typingTimer); typingTimer = null }
  }, 1500)
}

/** من يكتب الآن في كل محادثة: `{ مفتاح: [أسماء] }` */
export function useTypingMap(): Record<string, string[]> {
  const [m, setM] = useState<TypingMap>(typingState)
  useEffect(() => {
    ensureTypingListener()
    typingSubs.add(setM)
    return () => {
      typingSubs.delete(setM)
      if (!typingSubs.size) {
        typingUnsub?.(); typingUnsub = null
        if (typingTimer) clearInterval(typingTimer)
        typingTimer = null
      }
    }
  }, [])
  return useMemo(() => {
    const out: Record<string, string[]> = {}
    for (const [k, who] of Object.entries(m)) out[k] = Object.values(who).map(v => v.name).filter(Boolean)
    return out
  }, [m])
}

/** يعلن «أكتب الآن» — مرّةً كل ثانيتين ونصف على الأكثر */
export function useTypingNotifier(convKey: string) {
  const { currentUser } = useStore(useShallow(s => ({ currentUser: s.currentUser })))
  const last = useRef(0)
  const ping = useCallback(() => {
    if (!currentUser || !convKey) return
    const now = Date.now()
    if (now - last.current < 2500) return
    last.current = now
    broadcastSync({ type: 'chat_typing', key: convKey, id: currentUser.id, name: currentUser.name })
  }, [convKey, currentUser])
  const stop = useCallback(() => {
    if (!currentUser || !convKey || !last.current) return
    last.current = 0
    broadcastSync({ type: 'chat_typing', key: convKey, id: currentUser.id, name: currentUser.name, stop: true })
  }, [convKey, currentUser])
  return { ping, stop }
}

// ── 🔴 غير المقروء — نفس مصدر الهيدر والقائمة الجانبية ──────────────────────
export function useChatUnread() {
  const { currentUser } = useStore(useShallow(s => ({ currentUser: s.currentUser })))
  const me = currentUser?.id || ''
  const { unreadUnder, markManyRead, unread } = useNotifications()
  const [pings, setPings] = useState<PingMap>({})
  const [seen, setSeen] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!me) return
    const load = (poll = false) => { readPings({ poll }).then(setPings).catch(() => {}); setSeen(readSeenMap(me)) }
    load()
    // ⏸️ لا جلب والتبويب مخفي · 📚 النبضة من كاش القراءة القصير؛ البثّ (أحدٌ كتب الآن) طازج
    const stopPoll = visibleInterval(() => load(true), 15000)
    const un = subscribeSync(p => { if (p?.type === 'store' && p.key === CHAT_PINGS_KEY) load() })
    return () => { stopPoll(); un() }
  }, [me])
  const pinged = useMemo(() => unreadConvs(pings, me, seen), [pings, me, seen])
  const pingSet = useMemo(() => new Set(pinged.map(p => p.key)), [pinged])
  /** إشعارات الدردشات غير المقروءة — **المصدر نفسه** لرقم الهيدر والقائمة */
  const chatUnreadList = useMemo<ChatNotifLike[]>(() => unread.filter(n => isChatLink(n.link)), [unread])
  /** نسبةُ كل إشعارٍ لمحادثته (رسالةً أو مكالمةً) — `lib/chatUnread` */
  const summary = useMemo(() => summarizeChatUnread(chatUnreadList, me), [chatUnreadList, me])
  /** 🔢 الرقم الكلّي = رقم «الدردشات» في الهيدر والقائمة حرفياً */
  const total = unreadUnder('/chats')
  const countFor = useCallback((key: string) => {
    const n = summary.byKey[key]?.length || 0
    return n || (pingSet.has(key) ? 1 : 0)
  }, [summary, pingSet])
  /**
   * فتح المحادثة = قراءتها: إشعارات رسائلها **ومكالماتها الفائتة** والنبضة معاً
   * فينطفئ الهيدر والمرسى سويّاً. بالمعرّفات المنسوبة لا بمطابقة نصّ الرابط —
   * كان `?call=` ورابطٌ بترميزٍ آخر يبقيان غير مقروءين للأبد.
   */
  const markConvRead = useCallback((key: string) => {
    if (!me || !key) return
    const ids = summary.byKey[key] || []
    if (ids.length) markManyRead(ids)
    void clearPing(me, key)
    setSeen(s => ({ ...s, [key]: new Date().toISOString() }))
  }, [me, markManyRead, summary])
  /** إشعارات **رسائل** الدردشة غير المقروءة (الأحدث أولاً) — لفتح النوافذ تلقائياً في المرسى */
  const chatNotifs = useMemo(() => chatUnreadList
    .map(n => {
      let key = ''
      try { key = new URLSearchParams((n.link || '').split('?')[1] || '').get('chat') || '' } catch { /* رابط تالف */ }
      return { key, at: n.created_at || '', id: n.id }
    })
    .filter(x => x.key), [chatUnreadList])
  /** نبضاتي كما هي (`{ [مفتاح]: { at } }`) — إشارة «آخر نشاط» لترتيب القائمة */
  const myPings = pings?.[me]
  return { total, countFor, markConvRead, markManyRead, pinged, chatNotifs, chatUnreadList, summary, myPings }
}

// ── 📒 دليل القنوات — قواعد صفحة الدردشات حرفياً ───────────────────────────
export interface CustomGroup {
  id: string
  name: string
  members: string[]
  createdBy: string
  createdAt: string
  /** حذفٌ ناعم — الجروب يختفي من القوائم ورسائله باقية في السجل */
  deletedAt?: string
}

export const slug = (s: string) => (s || '').toLowerCase().replace(/[^a-z؀-ۿ0-9]/g, '')
export const cleanName = (s: string) => (s || '').replace(/#/g, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
export const cnorm = (s: string) => cleanName(s).toLowerCase().replace(/[^a-z؀-ۿ0-9]/g, '')

export function canonicalClientName(name: string, allNames: string[]): string {
  const t = cnorm(name)
  if (!t) return ''
  for (const [canonical, aliases] of Object.entries(CLIENT_ALIASES)) {
    const keys = [canonical, ...aliases].map(cnorm).filter(k => k.length >= 3)
    if (keys.some(k => t === k || t.includes(k) || k.includes(t))) return canonical
  }
  const direct = allNames.find(n => {
    const k = cnorm(n)
    return k && (k === t || k.includes(t) || t.includes(k))
  })
  return direct || cleanName(name)
}

export const dmKeyOf = (a: string, b: string) => `chat_${[a, b].sort().join('-')}`

/**
 * القنوات المرئية للمستخدم — **نفس قواعد صفحة الدردشات** (كل الفريق · قسمه أو
 * كل الأقسام للإدارة · قنوات العملاء · جروباته · الفردية مع كل زميل).
 * `keepKey`: قناةٌ مفتوحةٌ الآن تبقى ولو كان عميلها موقوفاً.
 */
export function useChatDirectory(keepKey = '') {
  const { currentUser } = useStore(useShallow(s => ({ currentUser: s.currentUser })))
  const management = currentUser ? isManagement(currentUser.role) : false
  const { names: clientNames } = useAllClients()
  const visClients = useVisibleClients()
  const team = useAllEmployees()
  const { list: groupsRaw, setList: setGroups } = useSharedList<CustomGroup>('chat_groups')
  const groups = useMemo(() => groupsRaw.filter(g => g && !g.deletedAt), [groupsRaw])

  const channels = useMemo<WaConv[]>(() => {
    if (!currentUser) return []
    const myDept = currentUser.department
    const all: WaConv[] = [{ key: 'grp_all', title: 'كل الفريق', type: 'all', icon: '🌍' }]
    // Westeros: the departments are the staff's job titles actually present in the team
    const deptIds = management ? orderDepts(team.map(e => String(e.department || '')).filter(Boolean)) : (myDept ? [myDept] : [])
    for (const d of deptIds) {
      if (!d || d === OTHER_DEPT) continue
      all.push({ key: `grp_dept_${d}`, title: `فريق ${deptLabel(d)}`, type: 'dept', icon: deptIcon(d) })
    }
    const seenClients = new Set<string>()
    for (const c of clientNames) {
      const name = canonicalClientName(c, clientNames)
      const k = cnorm(name)
      if (!k || seenClients.has(k)) continue
      if (!visClients.showAll && visClients.isStopped(c) && keepKey !== `grp_client_${slug(name)}`) continue
      seenClients.add(k)
      all.push({ key: `grp_client_${slug(name)}`, title: name, type: 'client', icon: '📁' })
    }
    for (const g of groups) {
      if (management || (g.members || []).includes(currentUser.id)) {
        all.push({ key: `grp_custom_${g.id}`, title: g.name, type: 'custom', icon: '⭐' })
      }
    }
    for (const e of team) {
      if (e.id === currentUser.id) continue
      all.push({ key: dmKeyOf(currentUser.id, e.id), title: e.name, type: 'dm', icon: '👤', dmWith: e.id })
    }
    return all
  }, [currentUser, management, clientNames, groups, team, visClients, keepKey])

  const groupOf = useCallback((key: string) =>
    key.startsWith('grp_custom_') ? groups.find(g => `grp_custom_${g.id}` === key) || null : null, [groups])

  /** أعضاء المحادثة — لإيصالات القراءة ولوحة المعلومات */
  const participantsOf = useCallback((c: WaConv): string[] => {
    if (!currentUser) return []
    if (c.type === 'dm') return c.dmWith ? [currentUser.id, c.dmWith] : [currentUser.id]
    if (c.type === 'custom') return groupOf(c.key)?.members || []
    if (c.type === 'dept') {
      const d = c.key.replace('grp_dept_', '')
      return team.filter(e => (e as any).department === d).map(e => e.id)
    }
    if (c.type === 'all') return team.map(e => e.id)
    return []   // قنوات العملاء مفتوحة للفريق كلّه بلا عضوية مسجَّلة
  }, [currentUser, groupOf, team])

  /**
   * 👥 من يصله إشعار الرسالة — القاعدة الموثَّقة: الفردية لصاحبها، والجروب
   * لأعضائه، والقسم لأهله، و«كل الفريق» للجميع، والعملاء بلا إشعار.
   */
  const targetsOf = useCallback((c: WaConv): string[] => {
    if (c.type === 'client') return []
    return participantsOf(c)
  }, [participantsOf])

  const convOf = useCallback((key: string) => channels.find(c => c.key === key) || null, [channels])

  return {
    channels, convOf, groups, groupsRaw, setGroups, groupOf, team, management,
    clientNames, visClients, participantsOf, targetsOf,
  }
}

// ── 🟢 «متصل الآن» / «آخر ظهور» — من نبضة الحضور القائمة (`lib/presence`) ──
// ⚡ (perf-audit) **مستطلِعٌ واحد مشترك** لكل من يعرض الحضور (المرسى · صفحة المحادثات · ملف الزميل):
// كان كل مكوّنٍ يستطلع `presence` وحده كل ٣٠ث **من التخزين مباشرةً** — الآن طلبٌ واحد لكل تبويب كل ٣٠ث
// ما دام مشتركٌ واحد على الأقل، ومن كاش القراءة على الخادم (`poll=1` — عرضٌ لا يكتب بما يقرأ).
type PresenceMap = Record<string, { lastSeen?: string } | undefined>
const presenceSubs = new Set<(m: PresenceMap | null) => void>()
let presenceLast: PresenceMap | null = null
let presenceStop: (() => void) | null = null
let presenceInflight: Promise<void> | null = null
function loadPresenceShared(): Promise<void> {
  if (presenceInflight) return presenceInflight
  presenceInflight = (async () => {
    try {
      const d = await (await fetch('/api/store?key=presence&poll=1', { cache: 'no-store' })).json()
      presenceLast = (d?.value && typeof d.value === 'object') ? d.value as PresenceMap : null
      presenceSubs.forEach(fn => fn(presenceLast))
    } catch { /* الحضور تحسين لا شرط */ }
  })().finally(() => { presenceInflight = null })
  return presenceInflight
}
function subscribePresence(fn: (m: PresenceMap | null) => void): () => void {
  presenceSubs.add(fn)
  if (presenceLast) fn(presenceLast)
  if (!presenceStop) {
    void loadPresenceShared()
    presenceStop = visibleInterval(() => { void loadPresenceShared() }, 30000)
  }
  return () => {
    presenceSubs.delete(fn)
    if (!presenceSubs.size && presenceStop) { presenceStop(); presenceStop = null }
  }
}

export function usePresenceOf(empId?: string): string {
  const [label, setLabel] = useState('')
  useEffect(() => {
    if (!empId) { setLabel(''); return }
    return subscribePresence(map => {
      const e = map?.[empId]
      if (!e?.lastSeen) { setLabel(''); return }
      const ago = Date.now() - Date.parse(e.lastSeen)
      if (ago < ONLINE_THRESHOLD_MS) { setLabel('متصل الآن'); return }
      const d0 = new Date(e.lastSeen)
      const sameDay = d0.toDateString() === new Date().toDateString()
      const yest = d0.toDateString() === new Date(Date.now() - 86400000).toDateString()
      const clock = fmtTime(d0, { hour: 'numeric', minute: '2-digit' })
      setLabel(`آخر ظهور ${sameDay ? 'اليوم' : yest ? 'أمس' : fmtDate(d0, { day: 'numeric', month: 'short' })} الساعة ${clock}`)
    })
  }, [empId])
  return label
}

// ── 🗂️ أسطر قائمة المحادثات (الصفحة والمرسى) ─────────────────────────────────
export type ChatRow = ChatRowData & { archived: boolean }

export function useChatRows(
  channels: WaConv[],
  participantsOf: (c: WaConv) => string[],
  unread: ReturnType<typeof useChatUnread>,
  fallbackSub?: (c: WaConv) => string,
) {
  const { currentUser } = useStore(useShallow(s => ({ currentUser: s.currentUser })))
  const me = currentUser?.id || ''
  const { index, loaded: indexLoaded } = useChatIndex()
  const { prefs, setPref, loaded: prefsLoaded } = useChatPrefs()
  const typing = useTypingMap()
  const { countFor, chatUnreadList, myPings } = unread
  /** 🕒 آخر نشاطٍ من الإشعارات (رسائل · مكالمات فائتة) والنبضات — محمَّلةٌ أصلاً */
  const activity = useMemo(() => activityByKey(chatUnreadList, me, myPings), [chatUnreadList, me, myPings])
  /** نفس النسبة لكن **بالظهور**: ما لا سطرَ له يصير «سائباً» يُعرض تحت «غير مقروءة» */
  const visSummary = useMemo(() => summarizeChatUnread(chatUnreadList, me, channels.map(c => c.key)),
    [chatUnreadList, me, channels])
  const rows = useMemo<ChatRow[]>(() => {
    const out: ChatRow[] = channels.map(conv => {
      const last = index[conv.key]
      const pref = prefs[conv.key]
      const shown = !!last && !(pref?.clearedAt && last.at <= pref.clearedAt)
      const lastFromMe = shown && last!.fromId === me
      let lastReceipt: Receipt | undefined
      if (lastFromMe) {
        const others = participantsOf(conv).filter(x => x && x !== me)
        const rb = (last!.readBy || []).filter(x => x !== me)
        lastReceipt = others.length && others.every(o => rb.includes(o)) ? 'read' : rb.length ? 'delivered' : 'sent'
      }
      let subtitle = ''
      if (shown) {
        const p = last!.preview
        if (conv.type === 'dm' || last!.fromId === me) subtitle = p
        else subtitle = `${(last!.fromName || '').split(' ')[0]}: ${p}`
      } else subtitle = fallbackSub?.(conv) || ''
      const notif = countFor(conv.key)
      const idxUnread = shown && last!.fromId !== me && !!pref?.lastRead && last!.at > pref.lastRead
      return {
        conv, subtitle,
        // ⬆️ الأحدث بين سطر الفهرس وإشارات الوصول — رسالةٌ أو مكالمةٌ وصلت ولم
        // يلحقها الفهرس بعد (أو فشلت كتابته) ترفع المحادثة فوراً. «مسح المحادثة»
        // يُسقط ما قبله كما يُسقط سطر المعاينة.
        lastAt: rowLastAt(shown ? last!.at : '', activity[conv.key], pref?.clearedAt),
        lastFromMe, lastReceipt,
        unread: notif || (idxUnread ? 1 : 0),
        manualUnread: !!pref?.unread,
        missedCalls: visSummary.callsByKey[conv.key] || 0,
        pinned: !!pref?.pinnedAt,
        muted: !!pref?.muted,
        fav: !!pref?.fav,
        archived: !!pref?.archived,
        typing: (typing[conv.key] || []).filter(n => n !== currentUser?.name),
      }
    })
    const lastAt = new Map(out.map(r => [r.conv.key, r.lastAt]))
    return sortChats(out.map(r => ({ ...r, key: r.conv.key, title: r.conv.title })),
      k => lastAt.get(k) || '',
      k => prefs[k]?.pinnedAt || '')
  }, [channels, index, prefs, me, participantsOf, countFor, typing, fallbackSub, currentUser?.name, visSummary, activity])
  return { rows, prefs, setPref, prefsLoaded, index, indexLoaded, looseUnread: visSummary.loose }
}
