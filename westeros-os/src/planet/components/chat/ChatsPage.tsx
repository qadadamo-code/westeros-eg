'use client'
import '@planet/i18n/parts/work.ar.pgchats'
import '@planet/i18n/parts/work.ar.common'
// 💬 الدردشات — على نمط واتساب ويب/سطح المكتب بالضبط، مع إضافات النظام.
//
// بطلب المستخدم: «بدي الدردشات والمحادثات تكون زي الواتساب بالضبط بنفس الميزات
// مع الإضافات اللي بالسيستم، نفس الشكل والتصميم… وكمان متناسق على الجوال
// والآيباد». فالصفحة ثلاث طبقات كواتساب:
//   • شريط جانبي ضيّق (الدردشات · المجتمعات · التحديثات · المكالمات · المميّزة ·
//     المؤرشفة · الوسائط) — على الحاسوب والآيباد.
//   • قائمة المحادثات: بحث، رقائق تصفية (الكل/غير مقروءة/المفضّلة/المجموعات)،
//     سطر «المؤرشفة»، وكل سطر بصورته واسمه ومعاينة آخر رسالة بعلامتي ✓✓ ووقتها
//     وشارة غير المقروء الخضراء وأيقونتي التثبيت والكتم.
//   • المحادثة نفسها (`ChatThread` — المكوّن ذاته في نوافذ المرسى) ولوحة
//     المعلومات (الوسائط/الروابط/المستندات/الأعضاء).
// والجوال: شاشة القائمة ← شاشة المحادثة بزرّ رجوع، وشريط تبويبات سفلي كواتساب
// الجوال (التحديثات · المكالمات · المجتمعات · الدردشات · أنت).
//
// إضافات النظام باقية كلها: قنوات العملاء والأقسام، الجروبات المخصّصة وإدارة
// أعضائها، العضو الآلي، منشورات النقاش، المكالمات داخل النظام وSlack، المنشن،
// وروابط المهام والإشعارات.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { visibleInterval } from '@planet/lib/visibleInterval'
import Link from 'next/link'
import {
  MessageCircle, UsersRound, Video, Star, Archive, ArchiveRestore, Image as ImageIcon,
  Search, SquarePen, MoreVertical, ArrowRight, X, Users, Trash2, Pin, PinOff, BellOff, Bell,
  MailOpen, Mail, Info, Eraser, UserPlus, MessageSquare, Smile, Lock, PhoneMissed, CheckCheck, Radio,
} from 'lucide-react'
import { cn } from '@planet/utils/cn'
import toast from 'react-hot-toast'
import { useStore } from '@planet/store/useStore'
import { useShallow } from 'zustand/react/shallow'
import { useSharedList, appendToSharedList } from '@planet/hooks/useSharedList'
import { AutoLink } from '@planet/components/AutoLink'
import { ChatAiBadge, ChatAiPanel } from '@planet/components/chat/ChatAiMember'
import { CHAT_AI_KEY, aiConfigFor, upsertAiConfig, removeAiConfig, type ChatAiConfig } from '@planet/lib/chatAi'
import { ShowAllClientsToggle } from '@planet/components/ShowAllClientsToggle'
import { pushNotification } from '@planet/lib/notifications'
import { openSlackDM } from '@planet/lib/calls'
import { startCall } from '@planet/components/calls/CallEngine'
import { roomForChannel, roomForPair } from '@planet/lib/webrtc'
import { feedTimeAgo, Linkified, STICKERS, ReactionsModal } from '@planet/components/FeedParts'
import { ReactionButton, ReactionSummary } from '@planet/components/feed/ReactionBar'
import type { PostComment } from '@planet/lib/announcements'
import { EmpAvatar } from '@planet/components/EmpAvatar'
import { EmpHoverWrap, EmpName } from '@planet/components/emp/EmpHover'
import { readCachedEmpOverrides, fetchAllEmpOverrides } from '@planet/lib/empData'
import { subtitleFor } from '@planet/lib/bio'
import { useSharedList as useList } from '@planet/hooks/useSharedList'
import {
  useChatDirectory, useChatUnread, useChatRows, useStarred, useIndexBackfill, useTypingMap,
  usePresenceOf, bumpChatIndex, canonicalClientName, cnorm, dmKeyOf, type ChatRow,
} from '@planet/hooks/useWaChat'
import { ChatThread } from '@planet/components/chat/wa/ChatThread'
import { NajmMeetSoloButton } from '@planet/components/najmMeet/NajmMeetSoloButton'
import { ChatInfoPanel, type InfoTab } from '@planet/components/chat/wa/ChatInfoPanel'
import { ChatListRow, ConvAvatar, DropMenu, convTitleShown, type MenuItem } from '@planet/components/chat/wa/WaParts'
import { PaneResizer, useResizablePane, paneWidthClass } from '@planet/components/chat/wa/PaneResizer'
import { MAX_PINNED_CHATS, newMsgId, dayLabel, clockOf, type WaConv, type WaMessage } from '@planet/lib/waChat'
import { systemMessage } from '@planet/lib/chatTopics'
import { parseChatDeepLink } from '@planet/lib/chatTopicLinks'
import { isRowUnread, unreadFilterRows, chatNotifTarget, type ChatNotifLike } from '@planet/lib/chatUnread'
import { confirmDelete } from '@planet/lib/confirmDelete'
import { SelectAllPeople, confirmBigInvite } from '@planet/components/ui/select-all-people'
import { usePickPeople } from '@planet/hooks/usePickPeople'
import { useT } from '@planet/i18n/client'
import { showNameNow, showPersonNow } from '@planet/lib/nameDisplay'

// ─── منشورات النقاش (إضافة النظام) ─────────────────────────────────────────
interface ChatPost {
  id: string
  fromId: string
  fromName: string
  body: string
  createdAt: string
  reactions?: Record<string, string[]>
  comments?: (PostComment & { deletedAt?: string })[]
  /** حذفٌ ناعم — المنشور يختفي ويبقى في السجل */
  deletedAt?: string
}

interface ClientAccountRef {
  clientName: string
  slackChannel?: string
  brands?: { clientId: string; clientName: string; managers?: { id: string; name: string }[] }[]
}

const slackId = (s?: string) => (s || '').trim().replace(/^#|^@/, '')

type ListView = 'chats' | 'archived' | 'starred' | 'communities' | 'new'
type Filter = 'all' | 'unread' | 'fav' | 'groups'

export default function ChatsPage() {
  const { t: tr, dir: uiDir } = useT()
  const { currentUser } = useStore(useShallow(s => ({ currentUser: s.currentUser })))
  const me = currentUser?.id || ''
  const [activeId, setActiveId] = useState('')
  const dir = useChatDirectory(activeId)
  const { channels, convOf, team, management, groupsRaw, setGroups, groupOf, participantsOf, targetsOf, visClients, clientNames } = dir
  const unread = useChatUnread()
  // 👥 «اختيار الكل» في «مجموعة جديدة/إدارة الأعضاء» — على قائمة الفريق نفسها
  const { people: pickPeople } = usePickPeople({ source: team as any[] })
  // ↔️ عرض القائمة بالسحب كواتساب سطح المكتب — محفوظٌ لكل مستخدم
  const pane = useResizablePane('chats', me)

  // 🪪 جمل الزملاء عن أنفسهم — خريطة واحدة تُقرأ مرة
  const [empOvr, setEmpOvr] = useState<Record<string, any>>(() =>
    typeof window === 'undefined' ? {} : readCachedEmpOverrides())
  useEffect(() => { fetchAllEmpOverrides().then(setEmpOvr).catch(() => {}) }, [])
  const jobTitleOf = useCallback((id: string) => team.find(e => e.id === id)?.job_title || '', [team])
  const bioOf = useCallback((id: string) => subtitleFor(id, jobTitleOf(id), empOvr), [jobTitleOf, empOvr])
  const fallbackSub = useCallback((c: WaConv) => c.type === 'dm' && c.dmWith ? bioOf(c.dmWith)
    : c.type === 'client' ? tr('chatsPage.theTeamSArchive')
    : c.type === 'dept' ? tr('chatsPage.departmentChannel') : c.type === 'custom' ? tr('chatsPage.privateGroup') : tr('chatsPage.wholeTeam'), [bioOf])

  const { rows, prefs, setPref, index, indexLoaded, looseUnread } = useChatRows(channels, participantsOf, unread, fallbackSub)
  const { starred } = useStarred()
  const typingMap = useTypingMap()
  // 🧩 سطر المعاينة للمحادثات التي سبقت الفهرس — مرّة لكل جلسة
  const backfillKeys = useMemo(() => channels.map(c => c.key), [channels])
  useIndexBackfill(backfillKeys, index, indexLoaded && channels.length > 1, me)

  const active = activeId ? convOf(activeId) : null
  const activePref = active ? prefs[active.key] : undefined
  const activeGroup = active ? groupOf(active.key) : null

  // ── 🧭 التنقّل ─────────────────────────────────────────────────────────
  const [listView, setListView] = useState<ListView>('chats')
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [mobileChat, setMobileChat] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [infoTab, setInfoTab] = useState<InfoTab>('media')
  const [searchOpen, setSearchOpen] = useState(false)
  const [jumpTo, setJumpTo] = useState<string | null>(null)
  const [rowMenu, setRowMenu] = useState<{ key: string; x: number; y: number } | null>(null)
  const [listMenu, setListMenu] = useState(false)
  const [headMenu, setHeadMenu] = useState(false)
  const [postsOpen, setPostsOpen] = useState(false)
  /** 🔗 فتح موضوعٍ بعينه من رابط `?chat=…&topic=…` (`lib/chatTopicLinks.parseChatDeepLink`) */
  const [topicJump, setTopicJump] = useState<{ chat: string; id: string; nonce: number } | null>(null)

  const openChat = useCallback((key: string, opts?: { jump?: string }) => {
    setActiveId(key)
    setMobileChat(true)
    setSearchOpen(false)
    setInfoOpen(false)
    setHeadMenu(false)
    setPostsOpen(false)
    if (listView === 'new') setListView('chats')
    setJumpTo(opts?.jump || null)
    setTopicJump(null)
    try {
      const u = new URL(window.location.href)
      u.searchParams.set('chat', key)
      u.searchParams.delete('topic')
      window.history.replaceState(null, '', u.toString())
    } catch { /* لا تاريخ */ }
  }, [listView])
  const backToList = () => {
    setMobileChat(false)
    setInfoOpen(false)
    try {
      const u = new URL(window.location.href)
      u.searchParams.delete('chat')
      u.searchParams.delete('topic')
      window.history.replaceState(null, '', u.toString())
    } catch { /* لا تاريخ */ }
  }
  // القدوم برابط محادثة بعينها (إشعار · منشن · ملف زميل) = اختيارٌ صريح.
  // يُقرأ الرابط **قبل** اكتمال تحميل القنوات (قناة عميلٍ موقوف تُبقى ظاهرةً ما
  // دامت مفتوحة)، ويُراقَب أثناء البقاء في الصفحة: الضغط على إشعار دردشةٍ وأنت
  // هنا يغيّر الرابط بلا إعادة تركيب للصفحة، فيجب أن يفتح المحادثة أيضاً.
  const activeRef = useRef('')
  activeRef.current = activeId
  useEffect(() => {
    let lastSearch = ''
    const check = () => {
      const s = window.location.search
      if (s === lastSearch) return
      lastSearch = s
      const { chat, topic, m } = parseChatDeepLink(s)
      if (chat && chat !== activeRef.current) {
        setActiveId(chat); setMobileChat(true); setInfoOpen(false); setSearchOpen(false); setJumpTo(null)
      }
      // 🔗 `&topic=` يفتح الموضوع نفسه داخل المحادثة (من «المحادثات» في صفحة السجلّ)
      if (chat && topic) { setMobileChat(true); setTopicJump({ chat, id: topic, nonce: Date.now() }) }
      // ✅ `&m=` يقفز إلى الرسالة نفسها (رابط الرجوع من مهمّةٍ حُوِّلت منها · ملفٌّ في ملف العميل)
      if (chat && m) { setMobileChat(true); setJumpTo(m) }
    }
    check()
    // لا فحص والتبويب مخفي (ويُفحص فوراً عند العودة) — `lib/visibleInterval`
    return visibleInterval(check, 800)
  }, [])
  // 🧭 محادثة ملء الشاشة: نُصفّر المساحة المحجوزة للشريط السفلي
  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--crm-bottom-pad', '0px')
    return () => { root.style.removeProperty('--crm-bottom-pad') }
  }, [])
  // Esc يغلق اللوحات بالترتيب كواتساب ويب
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (searchOpen) setSearchOpen(false)
      else if (infoOpen) setInfoOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [searchOpen, infoOpen])

  // ── 🗂️ القائمة المعروضة ─────────────────────────────────────────────────
  const needle = search.trim().toLowerCase()
  const matchesSearch = (r: ChatRow) => !needle || r.conv.title.toLowerCase().includes(needle) || r.subtitle.toLowerCase().includes(needle)
    // 🔤 والاسم الظاهر بالإنجليزية أيضاً (إضافةً — العربي يبقى يطابق)
    || convTitleShown(r.conv).toLowerCase().includes(needle)
  const archivedRows = rows.filter(r => r.archived)
  const archivedUnread = archivedRows.filter(isRowUnread).length
  /** 🔴 «غير مقروءة» بالقاعدة الواحدة (`lib/chatUnread`) — **تشمل المؤرشفة** */
  const unreadRows = useMemo(() => unreadFilterRows(rows), [rows])
  const shownRows = useMemo(() => {
    let list = rows
    if (listView === 'archived') list = list.filter(r => r.archived)
    else if (listView === 'communities') list = list.filter(r => r.conv.type !== 'dm')
    // 🔴 «غير مقروءة» تشمل المؤرشفة: الشارة تعدّها، فإخفاؤها كان «رقماً بلا دردشة»
    else if (listView === 'chats' && filter === 'unread') list = unreadFilterRows(list)
    else list = list.filter(r => !r.archived || (needle && matchesSearch(r)))
    if (listView === 'chats') {
      if (filter === 'fav') list = list.filter(r => r.fav)
      if (filter === 'groups') list = list.filter(r => r.conv.type !== 'dm')
    }
    return list.filter(matchesSearch)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, listView, filter, needle])

  // ── ⚙️ أفعال المحادثة ───────────────────────────────────────────────────
  const togglePin = (key: string) => {
    const on = !prefs[key]?.pinnedAt
    if (on && rows.filter(r => r.pinned).length >= MAX_PINNED_CHATS) { toast.error(tr('chatsPage.youCanOnlyPin', { MAX_PINNED_CHATS })); return }
    setPref(key, { pinnedAt: on ? new Date().toISOString() : undefined })
  }
  const toggleMute = (key: string) => { const on = !prefs[key]?.muted; setPref(key, { muted: on }); toast(on ? tr('chatsPage.chatMuted') : tr('chatsPage.unmuted')) }
  const toggleFav = (key: string) => { const on = !prefs[key]?.fav; setPref(key, { fav: on }); toast(on ? tr('chatsPage.addedToFavorites') : tr('chatsPage.removedFromFavorites')) }
  const toggleArchive = (key: string) => {
    const on = !prefs[key]?.archived
    setPref(key, { archived: on, ...(on ? { pinnedAt: undefined } : {}) })
    toast(on ? tr('chatsPage.chatArchived') : tr('chatsPage.unarchived'))
    if (on && key === activeId) backToList()
  }
  const toggleUnread = (key: string) => {
    const r = rows.find(x => x.conv.key === key)
    const isUnread = !!(r && isRowUnread(r))
    if (isUnread) { setPref(key, { unread: false, lastRead: new Date().toISOString() }); unread.markConvRead(key) }
    else setPref(key, { unread: true })
  }
  const clearChat = async (key: string) => {
    if (!await confirmDelete({ title: tr('chatsPage.clearThisChatFor'), message: tr('chatsPage.clearAllMessagesIn'), restorable: true, holdLabel: tr('chatsPage.pressAndHoldTo'), confirmedLabel: tr('chatsPage.cleared') })) return
    setPref(key, { clearedAt: new Date().toISOString() })
    toast.success(tr('chatsPage.chatClearedForYou'))
  }
  const rowMenuItems = (key: string): MenuItem[] => {
    const p = prefs[key]
    const r = rows.find(x => x.conv.key === key)
    const isUnread = !!(r && isRowUnread(r))
    return [
      { label: p?.archived ? tr('chatsPage.unarchiveChat') : tr('chatsPage.archiveChat'), icon: p?.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />, onClick: () => toggleArchive(key) },
      { label: p?.muted ? tr('chatsPage.unmuteNotifications') : tr('chatsPage.muteNotifications'), icon: p?.muted ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />, onClick: () => toggleMute(key) },
      { label: p?.pinnedAt ? tr('chatsPage.unpinChat') : tr('chatsPage.pinChat'), icon: p?.pinnedAt ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />, onClick: () => togglePin(key), hidden: !!p?.archived },
      { label: isUnread ? tr('chatsPage.markAsRead') : tr('chatsPage.markAsUnread'), icon: isUnread ? <MailOpen className="h-4 w-4" /> : <Mail className="h-4 w-4" />, onClick: () => toggleUnread(key) },
      { label: p?.fav ? tr('chatsPage.removeFromFavorites') : tr('chatsPage.addToFavorites'), icon: <Star className="h-4 w-4" />, onClick: () => toggleFav(key) },
      { label: tr('chatsPage.clearChat'), icon: <Eraser className="h-4 w-4" />, onClick: () => clearChat(key), danger: true },
    ]
  }

  // ── 📞 المكالمات (داخل النظام · وSlack احتياطاً) ─────────────────────────
  const { list: clientAccounts } = useSharedList<ClientAccountRef>('client_accounts')
  const activeMembers = useMemo(() => {
    if (!active) return []
    const ids = new Set(participantsOf(active))
    return team.filter(e => ids.has(e.id))
  }, [active, participantsOf, team])
  const recipientsForActive = () => {
    if (!active) return []
    if (active.type === 'dm' && active.dmWith) return [active.dmWith]
    if (active.type === 'custom' || active.type === 'dept') return activeMembers.filter(e => e.id !== me).map(e => e.id)
    return []
  }
  /** رسالة نظامٍ داخل المحادثة (بدء مكالمة) — إلحاقٌ لا كتابة القائمة */
  const postSystem = async (content: string) => {
    if (!currentUser || !active) return
    const m: WaMessage = { id: newMsgId(), fromId: currentUser.id, fromName: currentUser.name, content, createdAt: new Date().toISOString() }
    if (await appendToSharedList<WaMessage>(active.key, m)) bumpChatIndex(active.key, m)
  }
  const startCallHere = (mode: 'audio' | 'video') => {
    if (!currentUser || !active) return
    const to = recipientsForActive()
    if (!to.length && active.type !== 'client') { toast.error(tr('chatsPage.noOneToCall')); return }
    // 📞 الفردية بغرفة الزوج نفسها التي يستعملها مرسى الدردشة (`roomForPair`)
    // — كانت هنا `ch-<مفتاح>` وهناك `dm-<أ>-<ب>`: غرفتان لنفس الشخصين.
    // وسطر المكالمة في المحادثة يكتبه المحرّك عند الإغلاق (`chatKey`) بصيغةٍ
    // واحدة: مدّتها أو «فائتة» — لا «بدأ مكالمة» يبقى بلا نهاية.
    const room = active.type === 'dm' && active.dmWith ? roomForPair(currentUser.id, active.dmWith) : roomForChannel(active.key)
    startCall({ room, title: active.title, mode, to, chatKey: active.key })
  }
  const slackTargetForActive = () => {
    if (!active) return ''
    if (active.type === 'dm' && active.dmWith) return slackId((team.find(e => e.id === active.dmWith) as any)?.slack_id)
    if (active.type === 'client') {
      const targetName = canonicalClientName(active.title, clientNames)
      const account = clientAccounts.find(a => cnorm(canonicalClientName(a.clientName, clientNames)) === cnorm(targetName))
        || clientAccounts.find(a => (a.brands || []).some(b => cnorm(canonicalClientName(b.clientName, clientNames)) === cnorm(targetName)))
      return slackId(account?.slackChannel)
    }
    return ''
  }
  const startSlackCall = () => {
    if (!currentUser || !active) return
    const target = slackTargetForActive()
    if (!target) { toast.error(active.type === 'client' ? tr('chatsPage.linkASlackChannel') : tr('chatsPage.addTheEmployeeS')); return }
    openSlackDM(target)
    void postSystem('🎥 بدأت مكالمة عبر Slack Huddle — افتح نفس المحادثة في Slack وانضم') // i18n-keep
    recipientsForActive().forEach(id => pushNotification({
      to: id, title: `🎥 ${currentUser.name} بدأ مكالمة في ${active.title}`, // i18n-keep
      body: 'اضغط للدخول إلى الدردشة، وافتح Slack للانضمام إلى الـ Huddle', // i18n-keep
      link: `/chats?chat=${encodeURIComponent(active.key)}`, fromName: currentUser.name,
    }))
    toast.success(tr('chatsPage.slackOpenedStartThe'))
  }

  // ── 👥 الجروبات المخصّصة (إدارة) ─────────────────────────────────────────
  const [groupModal, setGroupModal] = useState<{ id?: string; name: string; members: string[] } | null>(null)
  const saveGroup = () => {
    if (!groupModal || !currentUser) return
    if (!groupModal.name.trim()) { toast.error(tr('chatsPage.enterTheGroupName')); return }
    if (groupModal.members.length === 0) { toast.error(tr('chatsPage.pickAtLeastOne')); return }
    const members = Array.from(new Set([...groupModal.members, currentUser.id]))
    if (groupModal.id) {
      const before = groupsRaw.find(g => g.id === groupModal.id)
      if (!before) return
      const added = members.filter(m => !before.members.includes(m))
      if (!confirmBigInvite(added.filter(m => m !== currentUser.id).length, 'إضافة')) return // i18n-keep
      const removed = before.members.filter(m => !members.includes(m))
      setGroups(groupsRaw.map(g => g.id === groupModal.id ? { ...g, name: groupModal.name.trim(), members } : g))
      setGroupModal(null)
      // 🧾 رسالة نظام صغيرة في «عام» الجروب: من أُضيف ومن أُخرج (`lib/chatTopics`) — بلا إشعار
      {
        const gKey = `grp_custom_${groupModal.id}`
        const nameOf = (id: string) => team.find(e => e.id === id)?.name || id
        const by = { id: currentUser.id, name: currentUser.name }
        if (added.length) void appendToSharedList<WaMessage>(gKey, systemMessage({ kind: 'member_added', names: added.map(nameOf) }, by))
        if (removed.length) void appendToSharedList<WaMessage>(gKey, systemMessage({ kind: 'member_removed', names: removed.map(nameOf) }, by))
      }
      // من أُضيف يعرف أنه صار عضواً، ومن أُخرج لا يُشعَر
      added.filter(m => m !== currentUser.id).forEach(m => pushNotification({
        to: m, title: `⭐ أُضفت لجروب "${groupModal.name.trim()}"`, body: `أضافك ${currentUser.name}`, // i18n-keep
        link: `/chats?chat=${encodeURIComponent(`grp_custom_${groupModal.id}`)}`, fromName: currentUser.name,
      }))
      const parts = [added.length && `+${added.length}`, removed.length && `−${removed.length}`].filter(Boolean)
      toast.success(parts.length ? tr('chatsPage.membersUpdated', { v1: parts.join(' · ') }) : tr('chatsPage.changesSaved'))
      return
    }
    if (!confirmBigInvite(members.filter(m => m !== currentUser.id).length, 'إضافة')) return // i18n-keep
    const g = { id: `${Date.now()}`, name: groupModal.name.trim(), members, createdBy: currentUser.name, createdAt: new Date().toISOString() }
    setGroups([...groupsRaw, g])
    setGroupModal(null)
    setTimeout(() => openChat(`grp_custom_${g.id}`), 200)
    g.members.filter(m => m !== currentUser.id).forEach(m => pushNotification({
      to: m, title: `⭐ أُضفت لجروب "${g.name}"`, body: `أنشأه ${currentUser.name}`, // i18n-keep
      link: `/chats?chat=${encodeURIComponent(`grp_custom_${g.id}`)}`, fromName: currentUser.name,
    }))
    toast.success(tr('chatsPage.groupCreated'))
  }
  /** 🗑️ حذف الجروب **ناعم**: يختفي من القوائم، ورسائله باقية في السجل كما هي */
  const deleteGroup = async (id: string) => {
    const g = groupsRaw.find(x => x.id === id)
    if (!g || !await confirmDelete(tr('chatsPage.deleteGroupItDisappears', { name: g.name }))) return
    setGroups(groupsRaw.map(x => x.id === id ? { ...x, deletedAt: new Date().toISOString() } : x))
    if (activeId === `grp_custom_${id}`) { setActiveId(''); backToList() }
    toast.success(tr('chatsPage.groupDeleted'))
  }

  // ── 🤖 العضو الآليّ (الإعداد — والردّ نفسه داخل `ChatThread`) ─────────────
  const { list: aiMembers, setList: setAiMembers } = useSharedList<ChatAiConfig>(CHAT_AI_KEY)
  const aiCfg = active && active.type !== 'dm' ? aiConfigFor(aiMembers, active.key) : null
  const [aiPanel, setAiPanel] = useState(false)
  const canEditAi = management || (!!activeGroup && activeGroup.createdBy === currentUser?.name)

  const people = useMemo(() => team.map(e => ({ id: e.id, name: e.name, department: (e as any).department })), [team])
  const forwardTargets = useMemo(() => rows.map(r => r.conv), [rows])
  const onRead = useCallback((key: string) => unread.markConvRead(key), [unread])

  // عنوان فرعي تحت اسم المحادثة
  const presence = usePresenceOf(active?.type === 'dm' ? active.dmWith : undefined)
  const typingHere = active ? (typingMap[active.key] || []).filter(n => n !== currentUser?.name) : []
  const headerSub = !active ? '' : typingHere.length
    ? (active.type === 'dm' ? tr('chatsPage.typing') : tr('chatsPage.isTyping', { v1: typingHere[0] }))
    : active.type === 'dm' ? (presence || (active.dmWith ? bioOf(active.dmWith) : '') || tr('chatsPage.clickHereForContact'))
    : active.type === 'client' ? tr('chatsPage.theTeamSArchive2')
    : activeMembers.length ? activeMembers.map(e => e.id === me ? tr('chatsPage.you') : e.name.split(' ')[0]).join(tr('chatsPage.x'))
    : tr('chatsPage.clickHereForGroup')

  if (!currentUser) return null

  const canUseChatPosts = !!active && active.type !== 'dm'
  const totalUnread = unread.total
  const listTitle = listView === 'archived' ? tr('chatsPage.archived') : listView === 'starred' ? tr('chatsPage.starredMessages')
    : listView === 'communities' ? tr('chatsPage.communities') : listView === 'new' ? tr('chatsPage.newChat') : tr('chatsPage.chats')

  const railItem = (id: string, label: string, icon: React.ReactNode, on: boolean, run: () => void, badge = 0) => (
    <button key={id} onClick={run} title={label} aria-label={label}
      className={cn('relative grid h-10 w-10 place-items-center rounded-full wa-muted transition-colors hover:bg-black/5', on && 'bg-black/10 wa-text')}>
      {icon}
      {badge > 0 && <span className="absolute -top-0.5 -end-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#25d366] px-1 text-[0.625rem] font-bold text-white">{badge > 99 ? '99+' : badge}</span>}
    </button>
  )

  return (
    <div ref={pane.containerRef} className="chat-viewport wa-app relative flex min-h-0 overflow-hidden md:rounded-xl md:border md:border-black/10 md:shadow-sm" dir={uiDir}>
      {/* ── 🧭 الشريط الجانبي الضيّق (حاسوب وآيباد) ── */}
      <nav className="hidden w-16 shrink-0 flex-col items-center justify-between border-e wa-divider wa-rail py-3 md:flex">
        <div className="flex flex-col items-center gap-2">
          {railItem('chats', tr('chatsPage.chats'), <MessageCircle className="h-6 w-6" />, listView === 'chats' || listView === 'new', () => setListView('chats'), totalUnread)}
          {railItem('communities', tr('chatsPage.communitiesChannelsAndGroups'), <UsersRound className="h-6 w-6" />, listView === 'communities', () => setListView('communities'))}
          <Link href="/walkie" title={tr('chatsPage.walkieTalkie')} aria-label={tr('chatsPage.walkieTalkie2')} className="grid h-10 w-10 place-items-center rounded-full wa-muted hover:bg-black/5"><Radio className="h-[22px] w-[22px]" /></Link>
        </div>
        <div className="flex flex-col items-center gap-2">
          {railItem('starred', tr('chatsPage.starredMessages'), <Star className="h-[22px] w-[22px]" />, listView === 'starred', () => setListView('starred'))}
          {railItem('archived', tr('chatsPage.archived'), <Archive className="h-[22px] w-[22px]" />, listView === 'archived', () => setListView('archived'), archivedUnread)}
          {railItem('media', tr('chatsPage.mediaLinksDocs'), <ImageIcon className="h-[22px] w-[22px]" />, infoOpen && infoTab === 'media', () => {
            if (!active) { toast(tr('chatsPage.openAChatTo')); return }
            setInfoTab('media'); setInfoOpen(true)
          })}
          <span className="my-1 h-px w-8 bg-black/10" />
          <Link href="/me" title={tr('chatsPage.myProfile')} aria-label={tr('chatsPage.myProfile')}><EmpAvatar id={me} name={currentUser.name} size={34} link={false} hoverActions={false} /></Link>
        </div>
      </nav>

      {/* ── 🗂️ قائمة المحادثات ── */}
      <section id="wa-chat-list" ref={pane.paneRef as React.RefObject<HTMLElement>} style={pane.style}
        className={cn('min-h-0 w-full shrink-0 flex-col border-e wa-divider wa-list md:flex', paneWidthClass(pane, 'md:w-[330px] lg:w-[380px] xl:w-[420px]'), mobileChat ? 'hidden' : 'flex')}>
        <header className="shrink-0 px-4 pb-2 pt-3" data-tour="chats-list-header">
          <div className="flex items-center gap-2">
            {(listView === 'archived' || listView === 'starred' || listView === 'new') && (
              <button onClick={() => setListView('chats')} aria-label={tr('chatsPage.back')} className="-ms-1 grid h-9 w-9 place-items-center rounded-full wa-muted hover:bg-black/5"><ArrowRight className="h-5 w-5" /></button>
            )}
            <h1 className={cn('min-w-0 flex-1 truncate font-bold wa-text', listView === 'chats' ? 'text-[1.375rem]' : 'text-[1.125rem]')}>{listTitle}</h1>
            {/* 🤖 «اجتماع مع نجم» — جلسة فردية (كسولة) */}
            {listView === 'chats' && <NajmMeetSoloButton compact />}
            {listView !== 'new' && (
              <button onClick={() => setListView('new')} title={tr('chatsPage.newChat')} aria-label={tr('chatsPage.newChat')}
                className="grid h-10 w-10 place-items-center rounded-full wa-muted hover:bg-black/5"><SquarePen className="h-5 w-5" /></button>
            )}
            <div className="relative">
              <button onClick={() => setListMenu(v => !v)} aria-label={tr('chatsPage.menu')} className="grid h-10 w-10 place-items-center rounded-full wa-muted hover:bg-black/5"><MoreVertical className="h-5 w-5" /></button>
              {listMenu && (
                <DropMenu onClose={() => setListMenu(false)} className="end-0 top-11" items={[
                  { label: tr('chatsPage.newGroup'), icon: <Users className="h-4 w-4" />, onClick: () => setGroupModal({ name: '', members: [] }), hidden: !management },
                  { label: tr('chatsPage.starredMessages'), icon: <Star className="h-4 w-4" />, onClick: () => setListView('starred') },
                  { label: tr('chatsPage.archived'), icon: <Archive className="h-4 w-4" />, onClick: () => setListView('archived') },
                  { label: tr('chatsPage.communities'), icon: <UsersRound className="h-4 w-4" />, onClick: () => setListView('communities') },
                ]} />
              )}
            </div>
          </div>
          {listView !== 'starred' && (
            <div className="mt-2 flex items-center gap-3 rounded-lg bg-black/5 px-3 py-1.5 dark:bg-white/5">
              <Search className="h-4 w-4 shrink-0 wa-muted" />
              <input value={search} onChange={e => setSearch(e.target.value)}
                placeholder={listView === 'new' ? tr('chatsPage.searchForAColleague') : tr('chatsPage.searchChatsOrStart')}
                className="min-w-0 flex-1 bg-transparent py-0.5 text-[0.875rem] outline-none wa-text placeholder:text-[#8696a0]" />
              {search && <button onClick={() => setSearch('')} aria-label={tr('chatsPage.clear')} className="wa-muted"><X className="h-4 w-4" /></button>}
            </div>
          )}
          {listView === 'chats' && (
            <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto">
              {([['all', tr('chatsPage.all')], ['unread', tr('chatsPage.unread')], ['fav', tr('chatsPage.favorites')], ['groups', tr('chatsPage.groups')]] as [Filter, string][]).map(([id, label]) => (
                <button key={id} onClick={() => setFilter(id)}
                  className={cn('shrink-0 rounded-full px-3 py-1 text-[0.875rem] transition-colors',
                    filter === id ? 'bg-[#d9fdd3] font-bold text-[#008069] dark:bg-[#0a332c] dark:text-[#00a884]' : 'bg-black/5 wa-muted hover:bg-black/10 dark:bg-white/5')}>
                  {label}
                  {id === 'unread' && unreadRows.length + looseUnread.length > 0 && (
                    <span className="ms-1 text-[0.75rem]">{unreadRows.length + looseUnread.length}</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto pb-20 md:pb-2">
          {/* 🔒 إفصاحٌ ثابت: المحادثات للشغل، ومراقبة المحادثات (`lib/chatMonitor`) تطّلع عليها بمنحٍ من المالك */}
          {listView === 'chats' && (
            <p data-tour="chats-monitor-notice" className="mx-4 mb-1 mt-1 flex items-center gap-1.5 rounded-lg bg-black/[0.03] px-3 py-1.5 text-[0.71875rem] leading-snug wa-muted dark:bg-white/5">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{tr('chatsPage.monitorNotice')}</span>
            </p>
          )}
          {/* 🗃️ سطر «المؤرشفة» أعلى القائمة كواتساب */}
          {listView === 'chats' && filter === 'all' && !needle && archivedRows.length > 0 && (
            <button onClick={() => setListView('archived')} className="flex w-full items-center gap-5 px-6 py-3 text-start wa-row">
              <Archive className="h-5 w-5 text-[#00a884]" />
              <span className="flex-1 text-[1rem] wa-text">{tr('chatsPage.archived')}</span>
              {archivedUnread > 0 && <span className="text-[0.75rem] font-bold text-[#00a884]">{archivedUnread}</span>}
            </button>
          )}
          {listView === 'archived' && (
            <p className="px-8 py-3 text-center text-[0.8125rem] wa-muted">{tr('chatsPage.theseChatsStayArchived')}</p>
          )}

          {listView === 'starred' ? (
            starred.length ? starred.map(s => {
              const c = convOf(s.conv)
              return (
                <button key={s.id} onClick={() => c && openChat(s.conv, { jump: s.msgId })}
                  className="block w-full border-b wa-divider px-4 py-3 text-start wa-row">
                  <span className="flex items-center gap-2 text-[0.78125rem] wa-muted">
                    {c && <ConvAvatar conv={c} size={22} />}
                    <span className="truncate">{showNameNow(s.fromName)}{c ? ` ◂ ${c.title}` : ''}</span>
                    <span className="ms-auto shrink-0">{dayLabel(s.createdAt)}</span>
                  </span>
                  <span className="mt-1 flex items-center gap-2">
                    <span className="rounded-lg bg-[#d9fdd3] px-2 py-1 text-[0.875rem] text-slate-800 dark:bg-[#005c4b] dark:text-white">{s.preview}</span>
                    <span className="flex shrink-0 items-center gap-1 text-[0.6875rem] wa-muted"><Star className="h-3 w-3 fill-current" />{clockOf(s.createdAt)}</span>
                  </span>
                </button>
              )
            }) : <EmptyList icon={<Star className="h-10 w-10" />} text={tr('chatsPage.longPressAnyMessage')} />
          ) : listView === 'new' ? (
            <NewChatList team={team.filter(e => e.id !== me)} bioOf={bioOf} needle={needle} management={management}
              groups={rows.filter(r => r.conv.type !== 'dm').map(r => r.conv)}
              onNewGroup={() => setGroupModal({ name: '', members: [] })}
              onOpen={id => openChat(dmKeyOf(me, id))} onOpenConv={k => openChat(k)} />
          ) : listView === 'communities' ? (
            <>
              {([['all', tr('chatsPage.general')], ['dept', tr('chatsPage.departments')], ['custom', tr('chatsPage.privateGroups')], ['client', tr('chatsPage.clients')]] as [WaConv['type'], string][]).map(([t, label]) => {
                const list = shownRows.filter(r => r.conv.type === t)
                if (!list.length) return null
                return (
                  <div key={t}>
                    <p className="px-4 pb-1 pt-3 text-[0.8125rem] font-bold text-[#008069] dark:text-[#00a884]">{label}</p>
                    {list.map(r => (
                      <ChatListRow key={r.conv.key} row={r} active={activeId === r.conv.key} onClick={() => openChat(r.conv.key)}
                        onMenu={e => setRowMenu({ key: r.conv.key, ...pointOf(e) })} />
                    ))}
                  </div>
                )
              })}
              <div className="px-4 py-3"><ShowAllClientsToggle hiddenCount={visClients.hiddenCount} /></div>
            </>
          ) : (
            <>
              {shownRows.map(r => (
                <ChatListRow key={r.conv.key} row={r} active={activeId === r.conv.key} onClick={() => openChat(r.conv.key)}
                  onMenu={e => setRowMenu({ key: r.conv.key, ...pointOf(e) })} />
              ))}
              {listView === 'chats' && filter === 'unread' && looseUnread.length > 0 && (
                <LooseUnreadList items={looseUnread} me={me}
                  onOpenChat={(key, id) => { unread.markManyRead([id]); openChat(key) }}
                  onRead={ids => unread.markManyRead(ids)} />
              )}
              {!shownRows.length && !(listView === 'chats' && filter === 'unread' && looseUnread.length > 0) && (
                <EmptyList icon={<MessageCircle className="h-10 w-10" />}
                  text={filter === 'unread' ? tr('chatsPage.noUnreadChats') : filter === 'fav' ? tr('chatsPage.addChatsToFavorites') : needle ? tr('chatsPage.noResults') : tr('chatsPage.noChats')} />
              )}
              {listView === 'chats' && !needle && (
                <p className="flex items-center justify-center gap-1.5 px-6 py-6 text-center text-[0.75rem] wa-muted">
                  <Lock className="h-3 w-3" /> {tr('chatsPage.yourMessagesAreKept')}
                </p>
              )}
            </>
          )}
        </div>

        {/* 📱 زرّ «دردشة جديدة» العائم كواتساب أندرويد */}
        {listView === 'chats' && (
          <button onClick={() => setListView('new')} aria-label={tr('chatsPage.newChat')}
            className="fixed bottom-[76px] end-4 z-20 grid h-14 w-14 place-items-center rounded-2xl bg-[#00a884] text-white shadow-lg md:hidden">
            <MessageSquare className="h-6 w-6" />
          </button>
        )}
        {/* 📱 شريط التبويبات السفلي كواتساب الجوال */}
        <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t wa-divider wa-list pb-[env(safe-area-inset-bottom)] md:hidden">
          <MobileTab href="/walkie" label={tr('chatsPage.walkieTalkie')} icon={<Radio className="h-6 w-6" />} />
          <MobileTab label={tr('chatsPage.communities')} icon={<UsersRound className="h-6 w-6" />} on={listView === 'communities'} onClick={() => setListView('communities')} />
          <MobileTab label={tr('chatsPage.chats')} icon={<MessageCircle className="h-6 w-6" />} on={listView !== 'communities'} onClick={() => setListView('chats')} badge={totalUnread} />
          <MobileTab href="/me" label={tr('chatsPage.you')} icon={<EmpAvatar id={me} name={currentUser.name} size={26} link={false} hoverActions={false} />} />
        </nav>
      </section>

      <PaneResizer pane={pane} controls="wa-chat-list" />

      {/* ── 💬 المحادثة ── */}
      <section className={cn('relative min-h-0 min-w-0 flex-1 flex-col', mobileChat ? 'flex' : 'hidden md:flex')}>
        {!active ? (
          <div className="relative flex flex-1 flex-col items-center justify-center gap-4 border-b-[6px] border-[#25d366] wa-panel px-10 text-center">
            <button onClick={backToList} aria-label={tr('chatsPage.back')} className="absolute start-3 top-3 grid h-9 w-9 place-items-center rounded-full wa-muted hover:bg-black/5 md:hidden">
              <ArrowRight className="h-6 w-6" />
            </button>
            <div className="grid h-40 w-40 place-items-center rounded-full bg-black/5"><MessageCircle className="h-20 w-20 text-[#00a884]" /></div>
            <h2 className="text-[1.875rem] font-light wa-text">{tr('chatsPage.planetChats')}</h2>
            <p className="max-w-md text-[0.875rem] leading-6 wa-muted">{tr('chatsPage.pickAChatFrom')}</p>
            <p className="mt-6 flex items-center gap-1.5 text-[0.8125rem] wa-muted"><Lock className="h-3.5 w-3.5" /> {tr('chatsPage.keptInsideTheCompany')}</p>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1">
            <div className={cn('flex min-h-0 min-w-0 flex-1 flex-col', infoOpen && 'hidden xl:flex')}>
              {/* رأس المحادثة */}
              <header className="relative flex h-[59px] shrink-0 items-center gap-2 border-b wa-divider wa-panel px-2 sm:px-4">
                <button onClick={backToList} aria-label={tr('chatsPage.back')} className="grid h-9 w-9 shrink-0 place-items-center rounded-full wa-muted hover:bg-black/5 md:hidden">
                  <ArrowRight className="h-6 w-6" />
                </button>
                <button onClick={() => { setInfoTab('media'); setInfoOpen(true) }} className="flex min-w-0 flex-1 items-center gap-3 text-start">
                  <ConvAvatar conv={active} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[1rem] wa-text">{convTitleShown(active)}</span>
                    <span className={cn('block truncate text-[0.8125rem]', typingHere.length ? 'text-[#00a884]' : 'wa-muted')}>{headerSub}</span>
                  </span>
                </button>
                {/* 🤖 العضو الآليّ — حالتُه تُقرأ من الشارة قبل فتح لوحته */}
                {active.type !== 'dm' && <span className="hidden sm:block"><ChatAiBadge cfg={aiCfg} onClick={() => setAiPanel(true)} /></span>}
                <button onClick={() => setSearchOpen(v => !v)} title={tr('chatsPage.search')} aria-label={tr('chatsPage.search')} className="hidden h-10 w-10 shrink-0 place-items-center rounded-full wa-muted hover:bg-black/5 sm:grid"><Search className="h-5 w-5" /></button>
                <div className="relative">
                  <button onClick={() => setHeadMenu(v => !v)} aria-label={tr('chatsPage.menu')} className="grid h-10 w-10 shrink-0 place-items-center rounded-full wa-muted hover:bg-black/5"><MoreVertical className="h-5 w-5" /></button>
                  {headMenu && (
                    <DropMenu onClose={() => setHeadMenu(false)} className="end-0 top-11" items={[
                      { label: active.type === 'dm' ? tr('chatsPage.contactInfo') : tr('chatsPage.groupInfo'), icon: <Info className="h-4 w-4" />, onClick: () => { setInfoTab('media'); setInfoOpen(true) } },
                      { label: tr('chatsPage.search'), icon: <Search className="h-4 w-4" />, onClick: () => setSearchOpen(true) },
                      { label: tr('chatsPage.mediaLinksDocs'), icon: <ImageIcon className="h-4 w-4" />, onClick: () => { setInfoTab('media'); setInfoOpen(true) } },
                      { label: tr('chatsPage.discussionPosts'), icon: <MessageSquare className="h-4 w-4" />, onClick: () => setPostsOpen(true), hidden: !canUseChatPosts },
                      { label: tr('chatsPage.aiMember'), icon: <Smile className="h-4 w-4" />, onClick: () => setAiPanel(true), hidden: true },
                      { label: tr('chatsPage.callViaSlackHuddle'), icon: <Video className="h-4 w-4" />, onClick: startSlackCall, hidden: true },
                      { label: activePref?.muted ? tr('chatsPage.unmuteNotifications') : tr('chatsPage.muteNotifications'), icon: activePref?.muted ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />, onClick: () => toggleMute(active.key) },
                      { label: activePref?.fav ? tr('chatsPage.removeFromFavorites') : tr('chatsPage.addToFavorites'), icon: <Star className="h-4 w-4" />, onClick: () => toggleFav(active.key) },
                      { label: activePref?.archived ? tr('chatsPage.unarchive') : tr('chatsPage.archiveChat'), icon: <Archive className="h-4 w-4" />, onClick: () => toggleArchive(active.key) },
                      { label: tr('chatsPage.manageMembers'), icon: <UserPlus className="h-4 w-4" />, onClick: () => activeGroup && setGroupModal({ id: activeGroup.id, name: activeGroup.name, members: activeGroup.members }), hidden: !(management && activeGroup) },
                      { label: tr('chatsPage.closeChat'), icon: <X className="h-4 w-4" />, onClick: () => { setActiveId(''); backToList() } },
                      { label: tr('chatsPage.clearChat'), icon: <Eraser className="h-4 w-4" />, onClick: () => clearChat(active.key), danger: true },
                      { label: tr('chatsPage.deleteGroup'), icon: <Trash2 className="h-4 w-4" />, onClick: () => activeGroup && deleteGroup(activeGroup.id), danger: true, hidden: !(management && activeGroup) },
                    ]} />
                  )}
                </div>
              </header>

              <ChatThread
                key={active.key}
                conv={active}
                participants={participantsOf(active)}
                notifyTargets={targetsOf(active)}
                people={people}
                management={management}
                forwardTargets={forwardTargets}
                targetsOf={targetsOf}
                onRead={onRead}
                unreadHint={unread.countFor(active.key)}
                searchOpen={searchOpen}
                onSearchClose={() => setSearchOpen(false)}
                jumpTo={jumpTo}
                onJumped={() => setJumpTo(null)}
                topics={false}
                topicJump={topicJump && topicJump.chat === active.key ? topicJump : null}
                topSlot={canUseChatPosts ? (
                  <ChatPostsSection convKey={active.key} convName={active.title} open={postsOpen} setOpen={setPostsOpen}
                    management={management} recipients={recipientsForActive()} />
                ) : undefined}
              />
            </div>

            {infoOpen && (
              <div className="absolute inset-0 z-30 flex border-s wa-divider xl:static xl:w-[400px] xl:shrink-0">
                <ChatInfoPanel
                  key={`${active.key}-${infoTab}`}
                  conv={active}
                  subtitle={active.type === 'dm'
                    ? (active.dmWith ? bioOf(active.dmWith) || presence : '')
                    : active.type === 'client' ? tr('chatsPage.clientChannelOpenTo')
                    : tr('chatsPage.groupMembers', { length: activeMembers.length, v2: activeGroup ? tr('chatsPage.createdBy', { createdBy: activeGroup.createdBy }) : '' })}
                  members={activeMembers.map(e => ({ id: e.id, name: e.name, sub: bioOf(e.id) }))}
                  me={me}
                  pref={activePref}
                  starred={starred}
                  management={management}
                  initialTab={infoTab}
                  onClose={() => setInfoOpen(false)}
                  onCall={mode => startCallHere(mode)}
                  onSearch={() => { setInfoOpen(false); setSearchOpen(true) }}
                  onJump={id => { setInfoOpen(false); setJumpTo(id) }}
                  onToggleMute={() => toggleMute(active.key)}
                  onToggleFav={() => toggleFav(active.key)}
                  onToggleArchive={() => toggleArchive(active.key)}
                  onClear={() => clearChat(active.key)}
                  onManageMembers={management && activeGroup ? () => setGroupModal({ id: activeGroup.id, name: activeGroup.name, members: activeGroup.members }) : undefined}
                  onDeleteGroup={management && activeGroup ? () => deleteGroup(activeGroup.id) : undefined}
                  onOpenDm={id => openChat(dmKeyOf(me, id))}
                  extra={active.type !== 'dm' ? (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[0.875rem] wa-text">{tr('chatsPage.aiMember')}</span>
                      <ChatAiBadge cfg={aiCfg} onClick={() => setAiPanel(true)} />
                    </div>
                  ) : undefined}
                />
              </div>
            )}
          </div>
        )}
      </section>

      {/* قائمة سطر المحادثة (زرّ ⌄ · ضغطة مطوّلة · زرّ الفأرة الأيمن) */}
      {rowMenu && (
        <div className="fixed z-[80]" style={{ top: Math.min(rowMenu.y, window.innerHeight - 300), left: Math.max(8, Math.min(uiDir === 'rtl' ? rowMenu.x - 220 : rowMenu.x, window.innerWidth - 240)) }}>
          <div className="relative">
            <DropMenu items={rowMenuItems(rowMenu.key)} onClose={() => setRowMenu(null)} className="top-0 end-0" />
          </div>
        </div>
      )}

      {aiPanel && active && (
        <ChatAiPanel
          channelId={active.key} channelName={active.title} current={aiCfg}
          clients={visClients.filterNames(clientNames, aiCfg?.clientName)} byName={currentUser?.name || ''} canEdit={canEditAi}
          onSave={cfg => { void setAiMembers(upsertAiConfig(aiMembers, cfg)) }}
          onRemove={() => { void setAiMembers(removeAiConfig(aiMembers, active.key)) }}
          onClose={() => setAiPanel(false)} />
      )}

      {groupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setGroupModal(null)} />
          <div className="relative flex max-h-[85vh] w-full max-w-md flex-col rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 p-5">
              <h3 className="flex items-center gap-2 font-bold text-slate-800">
                <Users className="h-4 w-4 text-[#00a884]" />
                {groupModal.id ? tr('chatsPage.manageMembersOf', { name: groupModal.name }) : tr('chatsPage.newGroup')}
              </h3>
              <button onClick={() => setGroupModal(null)} className="rounded-lg p-1.5 hover:bg-slate-100"><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <div>
                <label className="form-label">{tr('chatsPage.groupName')}</label>
                <input value={groupModal.name} onChange={e => setGroupModal({ ...groupModal, name: e.target.value })}
                  className="form-input" placeholder={tr('chatsPage.eGRamadanCampaign')} />
              </div>
              <div>
                <label className="form-label">{tr('chatsPage.members')} <span className="text-xs font-bold text-[#00a884]">{tr('chatsPage.selected', { length: groupModal.members.length })}</span></label>
                <SelectAllPeople className="mb-2" people={pickPeople} selected={groupModal.members} selfId={me}
                  onChange={ids => setGroupModal(m => (m ? { ...m, members: ids } : m))} />
                <div className="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto p-1">
                  {team.map(emp => {
                    const sel = groupModal.members.includes(emp.id)
                    return (
                      <button key={emp.id} type="button"
                        onClick={() => setGroupModal({ ...groupModal, members: sel ? groupModal.members.filter(m => m !== emp.id) : [...groupModal.members, emp.id] })}
                        className={cn('flex items-center gap-2 rounded-xl border p-2 text-start text-xs transition-all',
                          sel ? 'border-[#00a884] bg-[#d9fdd3] font-bold text-[#008069] dark:text-[#e9edef]' : 'border-slate-200 bg-slate-50 text-slate-600')}>
                        <EmpAvatar id={emp.id} name={emp.name} size={24} link={false} hoverActions={false} />
                        <span className="truncate">{showPersonNow(emp)}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
            <div className="flex gap-3 border-t border-slate-100 p-5">
              <button onClick={saveGroup} className="flex-1 rounded-xl bg-[#00a884] py-2.5 font-bold text-white hover:brightness-105">
                {groupModal.id ? tr('chatsPage.saveMembers') : tr('chatsPage.createGroup')}
              </button>
              <button onClick={() => setGroupModal(null)} className="btn-secondary">{tr('chatsPage.cancel')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const pointOf = (e: React.MouseEvent | React.TouchEvent) => {
  const t = 'touches' in e ? e.touches[0] : (e as React.MouseEvent)
  return { x: t?.clientX ?? 200, y: t?.clientY ?? 200 }
}

function EmptyList({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex flex-col items-center gap-3 px-10 py-16 text-center wa-muted">
      <span className="opacity-50">{icon}</span>
      <p className="text-[0.875rem] leading-6">{text}</p>
    </div>
  )
}

function MobileTab({ label, icon, href, on, onClick, badge = 0 }: {
  label: string; icon: React.ReactNode; href?: string; on?: boolean; onClick?: () => void; badge?: number
}) {
  const inner = (
    <>
      <span className={cn('relative grid h-8 w-14 place-items-center rounded-full transition-colors', on ? 'bg-[#d9fdd3] text-[#008069] dark:bg-[#0a332c] dark:text-[#00a884]' : 'wa-text')}>
        {icon}
        {badge > 0 && <span className="absolute -top-1 end-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#25d366] px-1 text-[0.625rem] font-bold text-white">{badge > 99 ? '99+' : badge}</span>}
      </span>
      <span className={cn('text-[0.71875rem]', on ? 'font-bold wa-text' : 'wa-muted')}>{label}</span>
    </>
  )
  const cls = 'flex flex-1 flex-col items-center gap-0.5 py-2'
  return href ? <Link href={href} className={cls}>{inner}</Link> : <button onClick={onClick} className={cls}>{inner}</button>
}

// ── ✏️ دردشة جديدة ─────────────────────────────────────────────────────────
function NewChatList({ team, bioOf, needle, management, groups, onNewGroup, onOpen, onOpenConv }: {
  team: { id: string; name: string }[]; bioOf: (id: string) => string; needle: string; management: boolean
  groups: WaConv[]; onNewGroup: () => void; onOpen: (id: string) => void; onOpenConv: (key: string) => void
}) {
  const { t: tr } = useT()
  const people = team.filter(e => !needle || e.name.toLowerCase().includes(needle)).sort((a, b) => a.name.localeCompare(b.name, 'ar'))
  const gs = groups.filter(g => !needle || g.title.toLowerCase().includes(needle)).slice(0, 30)
  return (
    <div>
      {management && !needle && (
        <button onClick={onNewGroup} className="flex w-full items-center gap-4 px-4 py-3 text-start wa-row">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-[#00a884] text-white"><Users className="h-6 w-6" /></span>
          <span className="text-[1rem] wa-text">{tr('chatsPage.newGroup')}</span>
        </button>
      )}
      <p className="px-6 pb-2 pt-4 text-[0.875rem] text-[#008069] dark:text-[#00a884]">{tr('chatsPage.colleagues')}</p>
      {people.map(e => (
        <button key={e.id} onClick={() => onOpen(e.id)} className="flex w-full items-center gap-4 px-4 py-2.5 text-start wa-row">
          <EmpAvatar id={e.id} name={e.name} size={46} link={false} hoverActions={false} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[1rem] wa-text">{showPersonNow(e)}</span>
            <span className="block truncate text-[0.8125rem] wa-muted">{bioOf(e.id)}</span>
          </span>
        </button>
      ))}
      {gs.length > 0 && <p className="px-6 pb-2 pt-4 text-[0.875rem] text-[#008069] dark:text-[#00a884]">{tr('chatsPage.groupsChannels')}</p>}
      {gs.map(g => (
        <button key={g.key} onClick={() => onOpenConv(g.key)} className="flex w-full items-center gap-4 px-4 py-2.5 text-start wa-row">
          <ConvAvatar conv={g} size={46} />
          <span className="min-w-0 flex-1 truncate text-[1rem] wa-text">{g.title}</span>
        </button>
      ))}
    </div>
  )
}

// ── 📌 منشورات النقاش — بنفس لغة منشورات الفيد، مطويّةٌ أعلى المحادثة ─────
function ChatPostsSection({ convKey, convName, open, setOpen, management, recipients }: {
  convKey: string; convName: string; open: boolean; setOpen: (v: boolean) => void
  management: boolean; recipients: string[]
}) {
  const { t: tr } = useT()
  const { currentUser } = useStore(useShallow(s => ({ currentUser: s.currentUser })))
  const { list: chatPostsRaw, setList: setChatPosts } = useList<ChatPost>(`chat_posts_${convKey}`)
  const chatPosts = chatPostsRaw.filter(p => p && !p.deletedAt)
  const [postText, setPostText] = useState('')
  const [postComments, setPostComments] = useState<Record<string, string>>({})
  const [postStickerOpen, setPostStickerOpen] = useState(false)
  const [commentStickerOpen, setCommentStickerOpen] = useState<string | null>(null)
  const [openPostId, setOpenPostId] = useState<string | null>(null)
  const [rxView, setRxView] = useState<Record<string, string[]> | null>(null)
  if (!currentUser) return null

  const publish = () => {
    if (!postText.trim()) { toast.error(tr('chatsPage.writeThePostText')); return }
    const p: ChatPost = { id: `chp-${Date.now()}`, fromId: currentUser.id, fromName: currentUser.name, body: postText.trim(), createdAt: new Date().toISOString(), reactions: {}, comments: [] }
    setChatPosts([p, ...chatPostsRaw])
    recipients.forEach(id => pushNotification({
      to: id, title: `منشور نقاش جديد في ${convName}`, body: postText.trim().slice(0, 120), // i18n-keep
      link: `/chats?chat=${encodeURIComponent(convKey)}`, fromName: currentUser.name,
    }))
    setPostText('')
    toast.success(tr('chatsPage.discussionPostedInThe'))
  }
  const react = (p: ChatPost, emoji: string) => setChatPosts(chatPostsRaw.map(x => {
    if (x.id !== p.id) return x
    const reactions = { ...(x.reactions || {}) }
    const names = reactions[emoji] || []
    reactions[emoji] = names.includes(currentUser.name) ? names.filter(n => n !== currentUser.name) : [...names, currentUser.name]
    if (reactions[emoji].length === 0) delete reactions[emoji]
    return { ...x, reactions }
  }))
  const comment = (p: ChatPost) => {
    const content = (postComments[p.id] || '').trim()
    if (!content) return
    const c: PostComment = { id: `c-${Date.now()}`, byId: currentUser.id, byName: currentUser.name, text: content, at: new Date().toISOString(), reactions: {}, replies: [] }
    setChatPosts(chatPostsRaw.map(x => x.id === p.id ? { ...x, comments: [...(x.comments || []), c] } : x))
    setPostComments({ ...postComments, [p.id]: '' })
  }
  // 🗑️ الحذف **ناعم** — يختفي المنشور/الرد ويبقى في السجل (لا حذف بيانات أبداً)
  const removePost = async (p: ChatPost) => {
    if (p.fromId !== currentUser.id && !management) return
    if (!await confirmDelete(tr('chatsPage.deleteDiscussionPost'))) return
    setChatPosts(chatPostsRaw.map(x => x.id === p.id ? { ...x, deletedAt: new Date().toISOString() } : x))
  }
  const removeComment = async (postId: string, commentId: string, byId: string) => {
    if (byId !== currentUser.id && !management) return
    if (!await confirmDelete(tr('chatsPage.deleteThisReply'))) return
    setChatPosts(chatPostsRaw.map(p => p.id === postId
      ? { ...p, comments: (p.comments || []).map(c => c.id === commentId ? { ...c, deletedAt: new Date().toISOString() } : c) } : p))
  }

  if (!open) {
    return (
      <div className="mb-2 flex justify-center">
        <button onClick={() => setOpen(true)}
          className="flex items-center gap-1.5 rounded-lg bg-white/95 px-3 py-1 text-[0.78125rem] wa-muted shadow-[0_1px_.5px_rgba(11,20,26,.13)] hover:text-[#00a884] wa-date-chip">
          <MessageSquare className="h-3.5 w-3.5" /> {tr('chatsPage.discussionPostsStartA', { v1: chatPosts.length ? ` (${chatPosts.length})` : '' })}
        </button>
      </div>
    )
  }
  return (
    <div className="mx-auto mb-4 max-w-2xl space-y-2.5">
      <div className="flex justify-center">
        <button onClick={() => setOpen(false)} className="rounded-lg bg-white/95 px-3 py-1 text-[0.75rem] wa-muted shadow-sm wa-date-chip">{tr('chatsPage.hideDiscussionPosts')}</button>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex items-center gap-2">
          <EmpAvatar id={currentUser.id} name={currentUser.name} size={36} />
          <textarea value={postText} onChange={e => setPostText(e.target.value)} rows={postText ? 3 : 1}
            className="flex-1 resize-none rounded-2xl bg-slate-100 px-4 py-2.5 text-[0.875rem] outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-200"
            placeholder={tr('chatsPage.startADiscussionIn', { convName })} />
        </div>
        {!!postText.trim() && (
          <div className="mt-2 flex items-center justify-end gap-2 border-t border-slate-100 pt-2">
            <div className="relative">
              <button onClick={() => setPostStickerOpen(v => !v)} className="rounded-lg px-2.5 py-1.5 text-[0.8125rem] font-bold text-slate-500 hover:bg-slate-100">{tr('chatsPage.sticker')}</button>
              {postStickerOpen && (
                <div className="absolute end-0 top-10 z-30 grid w-64 grid-cols-4 gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl">
                  {STICKERS.map(st => <button key={st} onClick={() => { setPostText(t => `${t}${st} `); setPostStickerOpen(false) }} className="min-h-9 rounded-xl text-xs font-bold text-slate-700 hover:bg-amber-50">{st}</button>)}
                </div>
              )}
            </div>
            <button onClick={publish} className="rounded-xl bg-[#00a884] px-5 py-1.5 text-[0.8125rem] font-black text-white hover:brightness-105">{tr('chatsPage.post')}</button>
          </div>
        )}
      </div>
      {chatPosts.slice(0, 6).map(p => {
        const rx = p.reactions || {}
        const totalRx = Object.values(rx).reduce((s, n) => s + (n || []).length, 0)
        const comments = (p.comments || []).filter(c => !c.deletedAt)
        const isOpen = openPostId === p.id
        const shown = isOpen ? comments : comments.slice(-2)
        return (
          <div key={p.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 px-3 pt-3">
              <EmpAvatar id={p.fromId} name={p.fromName} size={36} link />
              <div className="min-w-0">
                <EmpHoverWrap id={p.fromId} name={p.fromName}><Link href={`/team/${p.fromId}`} className="block truncate text-[0.8125rem] font-black text-slate-800 hover:underline">{showNameNow(p.fromName)}</Link></EmpHoverWrap>
                <p className="text-[0.6875rem] text-slate-400">{feedTimeAgo(p.createdAt)}</p>
              </div>
              {(p.fromId === currentUser.id || management) && (
                <button onClick={() => removePost(p)} title={tr('chatsPage.deleteDiscussionPost2')}
                  className="ms-auto grid h-8 w-8 place-items-center rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
              )}
            </div>
            <div className="px-3 pt-2"><Linkified text={p.body} className="text-[0.875rem] leading-relaxed text-slate-700" /></div>
            {(totalRx > 0 || comments.length > 0) && (
              <div className="flex items-center justify-between gap-2 px-3 pt-2 text-[0.8125rem] text-slate-500">
                <ReactionSummary reactions={rx} onOpen={() => setRxView(rx)} />
                {comments.length > 0 && <button onClick={() => setOpenPostId(isOpen ? null : p.id)} className="hover:underline">{comments.length} {tr('chatsPage.comment')}</button>}
              </div>
            )}
            <div className="mx-3 mt-1.5 flex items-stretch gap-1 border-t border-slate-200 py-0.5">
              <ReactionButton myReaction={Object.entries(rx).find(([, names]) => (names || []).includes(currentUser.name))?.[0]} onPick={em => react(p, em)} />
              <button onClick={() => setOpenPostId(isOpen ? null : p.id)} className="flex flex-1 items-center justify-center gap-1.5 rounded-md py-2 text-[0.875rem] font-bold text-slate-500 hover:bg-slate-100">
                <MessageSquare className="h-[18px] w-[18px]" /> {tr('chatsPage.comment')}
              </button>
            </div>
            {shown.length > 0 && (
              <div className="space-y-1.5 px-3 pb-1 pt-1.5">
                {!isOpen && comments.length > shown.length && (
                  <button onClick={() => setOpenPostId(p.id)} className="text-[0.75rem] font-bold text-slate-500 hover:underline">{tr('chatsPage.viewAllComments', { length: comments.length })}</button>
                )}
                {shown.map(c => (
                  <div key={c.id} className="flex items-start gap-2">
                    <EmpAvatar id={c.byId || ''} name={c.byName} size={28} link />
                    <div className="min-w-0 flex-1">
                      <div className="inline-block max-w-full rounded-2xl bg-slate-100 px-3 py-1.5">
                        <EmpName id={c.byId} name={c.byName} className="text-[0.75rem] font-black text-slate-800" />
                        <p className="whitespace-pre-wrap break-words text-[0.8125rem] leading-relaxed text-slate-700"><AutoLink text={c.text} /></p>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 px-2">
                        <span className="text-[0.625rem] text-slate-400">{feedTimeAgo(c.at)}</span>
                        {((c.byId && c.byId === currentUser.id) || management) && (
                          <button onClick={() => removeComment(p.id, c.id, c.byId || '')} className="text-[0.625rem] font-bold text-slate-400 hover:text-red-600">{tr('chatsPage.delete')}</button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2 px-3 pb-3 pt-1.5">
              <EmpAvatar id={currentUser.id} name={currentUser.name} size={28} />
              <div className="relative flex-1">
                <input value={postComments[p.id] || ''} onChange={e => setPostComments({ ...postComments, [p.id]: e.target.value })}
                  onKeyDown={e => e.key === 'Enter' && comment(p)}
                  className="w-full rounded-full bg-slate-100 py-2 pe-9 ps-4 text-[0.8125rem] outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-200"
                  placeholder={tr('chatsPage.writeAComment')} />
                <button onClick={() => setCommentStickerOpen(commentStickerOpen === p.id ? null : p.id)} title={tr('chatsPage.sticker2')}
                  className="absolute end-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-amber-500"><Smile className="h-4 w-4" /></button>
                {commentStickerOpen === p.id && (
                  <div className="absolute bottom-10 end-0 z-30 grid w-64 grid-cols-4 gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl">
                    {STICKERS.map(st => <button key={st} onClick={() => { setPostComments(x => ({ ...x, [p.id]: `${x[p.id] || ''}${st} ` })); setCommentStickerOpen(null) }} className="min-h-9 rounded-xl text-xs font-bold text-slate-700 hover:bg-amber-50">{st}</button>)}
                  </div>
                )}
              </div>
              {!!(postComments[p.id] || '').trim() && (
                <button onClick={() => comment(p)} className="shrink-0 rounded-full bg-[#00a884] px-4 py-1.5 text-[0.75rem] font-black text-white">{tr('chatsPage.reply')}</button>
              )}
            </div>
          </div>
        )
      })}
      {rxView && (
        <ReactionsModal rx={rxView} onClose={() => setRxView(null)}
          avatar={({ name, cls }) => <span className={cn('grid place-items-center bg-slate-200 font-black text-slate-600', cls)}>{name.trim().charAt(0) || tr('chatsPage.x2')}</span>} />
      )}
    </div>
  )
}

/**
 * 🔔 **ما تعدّه الشارة ولا سطرَ له** — مكالمةٌ لغرفةٍ لا تخصّ محادثةً ظاهرة،
 * أو إشعارُ محادثةٍ لم تعد في قائمتك (جروب حُذف · عميل موقوف). كان يرفع الرقم
 * بصمت وفلتر «غير مقروءة» فارغ؛ الآن يُعرض هنا ويُقرأ بضغطة.
 */
function LooseUnreadList({ items, me, onOpenChat, onRead }: {
  items: ChatNotifLike[]; me: string
  onOpenChat: (key: string, id: string) => void
  onRead: (ids: string[]) => void
}) {
  const { t: tr } = useT()
  return (
    <div className="border-t wa-divider pt-1">
      <div className="flex items-center gap-2 px-4 pb-1 pt-2">
        <p className="flex-1 text-[0.8125rem] font-bold text-[#008069] dark:text-[#00a884]">{tr('chatsPage.alertsOutsideTheChat')}</p>
        <button onClick={() => onRead(items.map(n => n.id))}
          className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.75rem] wa-muted hover:bg-black/5">
          <CheckCheck className="h-3.5 w-3.5" /> {tr('chatsPage.markAllAsRead')}
        </button>
      </div>
      {items.map(n => {
        const t = chatNotifTarget(n.link, me)
        const key = t.kind === 'conv' ? t.key : ''
        return (
          <div key={n.id} className="flex items-center gap-3 px-4 py-2.5 wa-row">
            <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full', t.call ? 'bg-red-50 text-red-500 dark:bg-red-500/10' : 'bg-black/5 wa-muted')}>
              {t.call ? <PhoneMissed className="h-5 w-5" /> : <MessageCircle className="h-5 w-5" />}
            </span>
            <button type="button" disabled={!key} onClick={() => key && onOpenChat(key, n.id)}
              className="min-w-0 flex-1 text-start disabled:cursor-default">
              <span className="block truncate text-[0.90625rem] font-bold wa-text">{n.title || (t.call ? tr('chatsPage.missedCall') : tr('chatsPage.message'))}</span>
              <span className="block truncate text-[0.78125rem] wa-muted">
                {[n.body, n.created_at ? feedTimeAgo(n.created_at) : ''].filter(Boolean).join(' · ')}
              </span>
            </button>
            <button onClick={() => onRead([n.id])} title={tr('chatsPage.markAsRead2')} aria-label={tr('chatsPage.markAsRead2')}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full wa-muted hover:bg-black/5">
              <CheckCheck className="h-4 w-4" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
