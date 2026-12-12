'use client'
import '@planet/i18n/parts/work.ar.common'
// 💬 المحادثة على نمط واتساب — **مكوّنٌ واحد** لصفحة الدردشات ونوافذ المرسى.
//
// بطلب المستخدم: «زي الواتساب بالضبط بنفس الميزات… ونفس ميزات ماسنجر في
// القائمة السفلية». فالنافذة الصغيرة أسفل الشاشة والصفحة الكاملة تعرضان
// **نفس الفقاعات ونفس الأفعال ونفس شريط الكتابة** — نسختان من المحادثة كانتا
// تفترقان مع كل ميزة (المرسى كان نصّاً وحده بلا مرفقات ولا تفاعلات ولا عضو آلي).
//
// قواعد البيانات (انظر `lib/waChat`):
//   • الإرسال **إلحاق** (`appendToSharedList`) لا كتابة القائمة كاملة — رسالتان
//     في اللحظة نفسها تعيشان معاً. وتظهر فوراً بساعة «جارٍ الإرسال» حتى يؤكّدها
//     الخادم، ثم ✓ — وإن فشلت ظهرت «!» تُعاد بضغطة.
//   • كل تعديلٍ على رسالةٍ قائمة (تفاعل · نجمة · تثبيت · تعديل · حذف ناعم ·
//     تصويت) **تعديلٌ بالعنصر** (`patchSharedList`) فلا يُدهس ما كتبه غيرك.
//   • لا حذف حقيقي أبداً: «لدى الجميع» حذفٌ ناعم يحفظ الأصل، و«لديّ» إخفاءٌ في
//     تفضيلاتي الخاصّة وحدها.
import { startSafe, type SafeGuard } from '@planet/lib/recorderSafe'
import { micAudio } from '@planet/lib/micDevice'
import { VoiceControls } from '@planet/components/ui/voice-controls'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import {
  Smile, Paperclip, Camera, Send, Mic, X, Trash2, Reply, Forward, Copy, Star, Pin, PinOff,
  Pencil, Info, ChevronDown, ChevronUp, FileText, Image as ImageIcon, ListChecks, UserRound,
  Sticker, Loader2, Bot, Plus, Search, Download, Check, Eye, Video, ArrowRightLeft, ListPlus,
  Languages,
} from 'lucide-react'
import { FileViewer } from '@planet/components/files/FileViewer'
import { downloadFile } from '@planet/lib/downloadFile'
import { isInlineViewable, isHtmlAttachment, downloadUrlFor } from '@planet/lib/fileView'
import { cn } from '@planet/utils/cn'
import { useStore } from '@planet/store/useStore'
import { useShallow } from 'zustand/react/shallow'
import { useSharedList, appendToSharedList, patchSharedList } from '@planet/hooks/useSharedList'
import { MentionInput, resolveMentionRecipients, type MentionPerson, type MentionTarget } from '@planet/components/MentionInput'
import { EmpAvatar } from '@planet/components/EmpAvatar'
import { EmpHoverWrap } from '@planet/components/emp/EmpHover'
import { StickerPicker, ReactionsModal, type StickerAsset } from '@planet/components/FeedParts'
import { CameraCaptureModal, type CameraShot } from '@planet/components/CameraCaptureModal'
import { MediaReview, uploadReviewItem, type ReviewItem } from '@planet/components/media/MediaReview'
import { uploadDataUrl, uploadBlob, uploadBlobWithProgress } from '@planet/lib/upload'
import { videoPosterBlob, imageDisplayBlob, firstFrameSrc } from '@planet/lib/mediaPreview'
import { DIRECT_UPLOAD_MAX_BYTES, DIRECT_UPLOAD_MAX_MB } from '@planet/lib/uploadLimits'
import { useAttachTray } from '@planet/hooks/useAttachTray'
import { AttachTrayStrip, AttachmentGallery, pickFilesFrom, trayStatusText } from '@planet/components/attach/AttachTray'
import { normalizeAttachments, packAttachments, attachmentsLabel, MAX_ATTACHMENTS } from '@planet/lib/attachments'
import { pushNotification } from '@planet/lib/notifications'
import { pingPeer } from '@planet/lib/chatPings.client'
import { chatNotifId, chatNotifLink, chatNotifBody, chatNotifTitle, chatRecipients } from '@planet/lib/chatNotify'
import {
  CHAT_AI_KEY, AI_MEMBER_ID, aiConfigFor, shouldAiReply, stripMention, personaOf, personaLabel,
  transcriptOf, type ChatAiConfig,
} from '@planet/lib/chatAi'
import {
  useChatPrefs, useChatReads, useChatIndex, useStarred, useTypingMap, useTypingNotifier,
  bumpChatIndex, markIndexRead, healChatIndex, dmKeyOf,
} from '@planet/hooks/useWaChat'
import { tsOf } from '@planet/lib/chatOrder'
import {
  QUICK_REACTIONS, GROUP_WINDOW_MS, ymdOf, dayLabel, clockOf, previewOf, visibleFor,
  softDelete, editMessage, canEdit, canKbConvert, canDeleteForAll, toggleStar, togglePin, toggleReaction,
  votePoll, replyRefOf, forwardCopy, receiptOf, nameColorOf, newMsgId, firstLink,
  type WaConv, type WaMessage, type WaFileKind, type Receipt, type WaSystemEvent,
} from '@planet/lib/waChat'
import { autoConvertKb, kbPreview } from '@planet/lib/kbLayout'
import {
  Ticks, VoiceNote, LinkPreview, ReadMoreText, EmojiPanel, DropMenu, ConvAvatar, type MenuItem,
} from './WaParts'
import { useOverlayKeys } from '@planet/hooks/useOverlayKeys'
import {
  lockAxis, swipeOffset, swipeArmed, swipeProgress, isDoubleTap, NO_REPLY_TAP_SELECTOR, NO_SWIPE_SELECTOR,
  TAP_MOVE_SLOP, type SwipeAxis, type Tap,
} from '@planet/lib/swipeReply'
import { stepIn, isChatImage } from '@planet/lib/overlayStack'
import { useT } from '@planet/i18n/client'
import { showNameNow, showPersonNow } from '@planet/lib/nameDisplay'
import { isFullAdmin } from '@planet/utils/permissions'
import {
  GENERAL_TOPIC_ID, generalTopic, topicOf, filterByTopic, isGeneral, isSystemMsg, unreadByTopic, lastAtByTopic, createTopic,
  setTopicStatus, reopenOnMessage, renameTopic, archiveTopic, systemMessage, moveMessage, topicFieldFor, canMoveMessage,
  type ChatTopic, type TopicStatus,
} from '@planet/lib/chatTopics'
import {
  useChatTopics, TopicsList, TopicBar, SystemLine, StatusModal, RenameModal, MoveModal, TopicsFab, TopicsSheet,
} from './ChatTopics'
import { LinkPickerModal, LinkPanel } from './ChatTopicLink'
import { setTopicLink, type TopicLink } from '@planet/lib/chatTopicLinks'
import { ChatTaskDialog } from './ChatTaskDialog'
import { chatFilesOf } from '@planet/lib/chatTopicWork'
import { usePerms } from '@planet/hooks/usePerms'

const fileKindOf = (file: File): WaFileKind =>
  file.type.startsWith('image') ? 'image' : file.type.startsWith('video') ? 'video' : file.type.startsWith('audio') ? 'audio' : 'file'

const isTouch = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches
const prefersReducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
/** 📳 اهتزازٌ خفيف حيث يدعمه الجهاز (أندرويد) — صامتٌ في غيره */
const buzz = (ms: number) => { try { navigator.vibrate?.(ms) } catch { /* لا اهتزاز */ } }

export interface ChatThreadProps {
  conv: WaConv
  /** أعضاء المحادثة — لإيصالات القراءة */
  participants: string[]
  /** من يصله إشعار الرسالة */
  notifyTargets: string[]
  people: MentionPerson[]
  management: boolean
  /** وجهات «إعادة التوجيه» */
  forwardTargets: WaConv[]
  targetsOf: (c: WaConv) => string[]
  /** نافذة المرسى: أصغر، بلا كاميرا ولا صور رمزية كبيرة */
  compact?: boolean
  /** مرئيّة الآن (غير مصغَّرة) — القراءة لا تُسجَّل لنافذةٍ مطويّة */
  active?: boolean
  /**
   * 👁️ **لا ✓✓ زرقاء بلا نظرٍ فعليّ.** نافذة المرسى تنفتح وحدها عند وصول
   * رسالة — فكانت تُعلِّمها «مقروءة» والموظف لم يرها («باسل ما قراش ووصله
   * صحّين زرق»). بهذه الراية لا تُعلَّم القراءة إلا بعد تفاعلٍ داخل المحادثة
   * (نقرة · كتابة · تمرير) والنافذة في المقدّمة.
   */
  requireEngagement?: boolean
  /** يُستدعى عند قراءة المحادثة — الأب يُطفئ إشعارها ونبضتها */
  onRead?: (key: string) => void
  /**
   * غير المقروء المنسوب لهذه المحادثة الآن (رسائل + مكالمات فائتة). تغيّرُه
   * يعيد القراءة والمحادثة مفتوحة أمامك — مكالمةٌ فائتة وصلت وأنت داخلها، أو
   * إشعاراتٌ حُمّلت بعد الفتح، كانت تبقى رقماً حتى تُغادر وتعود.
   */
  unreadHint?: number
  /** محتوى إضافي أعلى المحادثة (منشورات النقاش في الصفحة) */
  topSlot?: ReactNode
  searchOpen?: boolean
  onSearchClose?: () => void
  /** قفزٌ إلى رسالةٍ بعينها (من «المميّزة بنجمة» أو المعلومات) */
  jumpTo?: string | null
  onJumped?: () => void
  /**
   * 🗂️ مواضيع داخل المحادثة (`lib/chatTopics`) — صفحة الدردشات تفعّلها. بدونها (نافذة المرسى)
   * تُعرض كل الرسائل كما كانت والإرسال إلى «عام».
   */
  topics?: boolean
  /**
   * 🔗 فتح موضوعٍ بعينه (رابط `/chats?chat=…&topic=…` من «المحادثات» في صفحة السجلّ أو من لوحة الربط).
   * `nonce` يتغيّر مع كل طلب فيُعاد الفتح ولو كان المعرّف نفسه.
   */
  topicJump?: { id: string; nonce: number } | null
}

export function ChatThread(props: ChatThreadProps) {
  const { t: tr } = useT()
  const {
    conv, participants, notifyTargets, people, management, forwardTargets, targetsOf,
    compact, active = true, onRead, topSlot, searchOpen, onSearchClose, jumpTo, onJumped,
    requireEngagement = false, unreadHint = 0, topics: topicsOn = false, topicJump = null,
  } = props
  // آخر `onRead` دائماً — المستمعون (focus/visibility) لا يحملون نسخةً قديمة
  // تعرف إشعاراتٍ أقلّ مما وصل فعلاً
  const onReadRef = useRef(onRead)
  onReadRef.current = onRead
  const engagedRef = useRef(!requireEngagement)
  const [engagedTick, setEngagedTick] = useState(0)
  const engage = () => { if (!engagedRef.current) { engagedRef.current = true; setEngagedTick(t => t + 1) } }
  const { currentUser } = useStore(useShallow(s => ({ currentUser: s.currentUser })))
  const me = currentUser?.id || ''
  const meName = currentUser?.name || ''
  const { list: messages, loaded } = useSharedList<WaMessage>(conv.key)
  const { prefs, setPref, loaded: prefsLoaded } = useChatPrefs()
  const pref = prefs[conv.key]
  const { reads, markRead } = useChatReads(conv.key)
  const { index } = useChatIndex()
  const starred = useStarred()
  const typingNames = (useTypingMap()[conv.key] || []).filter(n => n !== meName)
  const typing = useTypingNotifier(conv.key)
  const isGroup = conv.type !== 'dm'

  // ── ⏳ المرسَل الذي لم يؤكّده الخادم بعد · والتعديلات المتفائلة ──────────
  const [pending, setPending] = useState<WaMessage[]>([])
  const [failed, setFailed] = useState<Set<string>>(new Set())
  const [optimistic, setOptimistic] = useState<Record<string, WaMessage>>({})
  const pendingIds = useMemo(() => new Set(pending.map(m => m.id)), [pending])
  useEffect(() => {
    if (!pending.length) return
    const ids = new Set(messages.map(m => m.id))
    if (pending.some(p => ids.has(p.id))) setPending(p => p.filter(x => !ids.has(x.id)))
  }, [messages, pending])
  // تبديل المحادثة (نافذة المرسى نفسها لا تتبدّل، لكن الصفحة تفعل)
  useEffect(() => { setPending([]); setOptimistic({}); setReply(null); setEditing(null); setText('') }, [conv.key])

  const view = useMemo(() => {
    const base = messages
      .filter(m => m && m.id)
      .map(m => optimistic[m.id] || m)
      .filter(m => visibleFor(m, pref))
    const ids = new Set(base.map(m => m.id))
    return [...base, ...pending.filter(p => !ids.has(p.id))]
  }, [messages, optimistic, pref, pending])
  const byId = useMemo(() => new Map(view.map(m => [m.id, m])), [view])

  // ── 🗂️ المواضيع (`lib/chatTopics`) — بلا `topicsOn` تُعرض كل الرسائل كما كانت ─────────
  const topicAdmin = management || isFullAdmin(me)
  const tp = useChatTopics(conv.key, me, topicsOn)
  const [topicId, setTopicId] = useState(GENERAL_TOPIC_ID)
  const [topicSheet, setTopicSheet] = useState(false)
  const [statusFor, setStatusFor] = useState<ChatTopic | null>(null)
  const [renameFor, setRenameFor] = useState<ChatTopic | null>(null)
  const [moveFor, setMoveFor] = useState<WaMessage | null>(null)
  const [linkFor, setLinkFor] = useState<ChatTopic | null>(null)
  const [linkPanel, setLinkPanel] = useState<string | null>(null)
  /** ✅ «حوّلها لمهمة» — الرسالة المفتوحة نافذتها (`ChatTaskDialog`) */
  const [taskFor, setTaskFor] = useState<WaMessage | null>(null)
  const { canView: canViewPerm } = usePerms()
  const canAssignTasks = management || isFullAdmin(me) || canViewPerm('tasks_assign_others')
  useEffect(() => { setTopicId(GENERAL_TOPIC_ID); setTopicSheet(false); setStatusFor(null); setRenameFor(null); setMoveFor(null); setLinkFor(null); setLinkPanel(null); setTaskFor(null) }, [conv.key])
  // 🔗 رابطٌ عميق إلى موضوع — بعد تصفير المحادثة أعلاه (ترتيب التأثيرات)
  useEffect(() => {
    if (topicsOn && topicJump?.id) { setTopicId(topicJump.id); setTopicSheet(false) }
  }, [topicsOn, topicJump?.id, topicJump?.nonce, conv.key])
  const curTopic: ChatTopic = (!isGeneral(topicId) && tp.byId(topicId))
    || { id: topicId || GENERAL_TOPIC_ID, title: '', createdBy: '', createdByName: '', createdAt: '' }
  /** ما يُعرض الآن: رسائل الموضوع المفتوح وحده (والمرسى: الكل) */
  const shown = useMemo(() => (topicsOn ? filterByTopic(view, topicId) : view), [topicsOn, view, topicId])
  const settledView = useMemo(() => view.filter(m => !pendingIds.has(m.id)), [view, pendingIds])
  /** 🔴 غير المقروء لكل موضوع (لي) — «عام» بلا قراءة موضوعٍ يسقط لآخر قراءةٍ للمحادثة */
  const topicUnread = useMemo(() => (topicsOn ? unreadByTopic(settledView, me, tp.reads, pref?.lastRead || '') : {}),
    [topicsOn, settledView, me, tp.reads, pref?.lastRead])
  const topicLastAt = useMemo(() => (topicsOn ? lastAtByTopic(settledView) : {}), [topicsOn, settledView])
  const otherTopicsUnread = Object.entries(topicUnread).reduce((a, [k, n]) => (k === topicId ? a : a + n), 0)
  const topicMembers = useMemo(() => {
    const ids = participants.length ? participants : people.map(p => p.id)
    return ids.map(id => people.find(p => p.id === id)).filter((p): p is MentionPerson => !!p).map(p => ({ id: p.id, name: p.name }))
  }, [participants, people])
  const topicTitleOf = (id: string) => (isGeneral(id) ? generalTopic().title : tp.byId(id)?.title || '')

  const patchMsg = useCallback((next: WaMessage): Promise<boolean> => {
    setOptimistic(o => ({ ...o, [next.id]: next }))
    return patchSharedList<WaMessage>(conv.key, [{ id: next.id, item: next }]).then(ok => {
      if (!ok) toast.error(tr('waChat.couldnTSaveThe'))
      return ok
    }).finally(() => {
      setOptimistic(o => { if (o[next.id] !== next) return o; const n = { ...o }; delete n[next.id]; return n })
    })
  }, [conv.key])

  // ── 👁️ القراءة ───────────────────────────────────────────────────────────
  // 🧾 رسائل النظام لا تُحسب «آخر رسالة» (لا سطر معاينة ولا قراءة بها)
  const last = useMemo(() => { for (let i = view.length - 1; i >= 0; i--) if (!view[i].system) return view[i]; return undefined }, [view])
  // آخر قراءةٍ **قبل** فتح المحادثة — لفاصل «رسائل غير مقروءة» الثابت
  const firstUnreadRef = useRef<{ key: string; at: string | null }>({ key: '', at: null })
  if (firstUnreadRef.current.key !== conv.key && prefsLoaded) {
    firstUnreadRef.current = { key: conv.key, at: pref?.lastRead || '' }
  }
  useEffect(() => {
    if (!active || !me || (last && pending.some(p => p.id === last.id))) return
    const mark = () => {
      if (document.visibilityState !== 'visible') return
      // الصفحة في الخلفية (تبويبٌ آخر في المقدّمة) أو لا تفاعل بعد ⇒ لم يُقرأ
      if (!engagedRef.current || (typeof document.hasFocus === 'function' && !document.hasFocus())) return
      if (last) {
        markRead(me, last.createdAt)
        if ((pref?.lastRead || '') < last.createdAt || pref?.unread) setPref(conv.key, { lastRead: last.createdAt, unread: false })
        // 🗂️ «قرأتُ» على سطر الفهرس **ما دام هو آخر رسالة** — وإلا كان يُكتب سطرٌ
        // أقدم فوق رسالةٍ أحدث فتنزل المحادثة في القائمة. وسطرٌ متأخّرٌ عن المحادثة
        // (فشلت كتابته أو كتب أحدٌ من طريقٍ لا يحدّثه) يُصحَّح من آخر رسالةٍ هنا.
        const idx = index[conv.key]
        if (idx && idx.msgId === last.id) markIndexRead(idx, me)
        else if (tsOf(last.createdAt) > tsOf(idx?.at)) healChatIndex(conv.key, last, me)
      }
      // 📞 محادثةٌ بلا رسائل بعد (مكالمةٌ فائتة وحدها) تُقرأ بفتحها أيضاً
      onReadRef.current?.(conv.key)
    }
    mark()
    document.addEventListener('visibilitychange', mark)
    window.addEventListener('focus', mark)
    return () => { document.removeEventListener('visibilitychange', mark); window.removeEventListener('focus', mark) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, last?.id, me, conv.key, engagedTick, unreadHint])

  // 🗂️ قراءة الموضوع المفتوح — بنفس شروط قراءة المحادثة (ظاهرة · في المقدّمة · بعد تفاعل)
  const shownLast = useMemo(() => {
    for (let i = shown.length - 1; i >= 0; i--) if (!shown[i].system && !pendingIds.has(shown[i].id)) return shown[i]
    return undefined
  }, [shown, pendingIds])
  useEffect(() => {
    if (!topicsOn || !active || !me || !shownLast) return
    const mark = () => {
      if (document.visibilityState !== 'visible') return
      if (!engagedRef.current || (typeof document.hasFocus === 'function' && !document.hasFocus())) return
      tp.markTopicRead(topicId, shownLast.createdAt)
    }
    mark()
    document.addEventListener('visibilitychange', mark)
    window.addEventListener('focus', mark)
    return () => { document.removeEventListener('visibilitychange', mark); window.removeEventListener('focus', mark) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicsOn, active, me, topicId, shownLast?.id, engagedTick])

  // ── 📜 التمرير ────────────────────────────────────────────────────────────
  const scrollRef = useRef<HTMLDivElement>(null)
  const [atBottom, setAtBottom] = useState(true)
  const [newBelow, setNewBelow] = useState(0)
  const lastCount = useRef(0)
  const toBottom = useCallback((smooth = false) => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    setNewBelow(0)
  }, [])
  const initialScrolled = useRef('')
  const scrollKey = `${conv.key}|${topicsOn ? topicId : ''}`
  useEffect(() => {
    if (!shown.length) return
    // الفتح الأول (للمحادثة أو للموضوع): إلى أول غير مقروء إن وُجد، وإلا إلى الأسفل
    if (initialScrolled.current !== scrollKey) {
      initialScrolled.current = scrollKey
      lastCount.current = shown.length
      requestAnimationFrame(() => {
        const divider = scrollRef.current?.querySelector('[data-unread-divider]') as HTMLElement | null
        if (divider) divider.scrollIntoView({ block: 'start' })
        else toBottom()
      })
      return
    }
    const added = shown.length - lastCount.current
    lastCount.current = shown.length
    if (added <= 0) return
    const mineLast = shown[shown.length - 1]?.fromId === me
    if (atBottom || mineLast) requestAnimationFrame(() => toBottom(true))
    else setNewBelow(n => n + added)
  }, [shown.length, scrollKey, atBottom, me, toBottom, shown])
  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    setAtBottom(bottom)
    if (bottom) setNewBelow(0)
  }
  // لوحة المفاتيح تقضم نصف الشاشة على الجوال — نتبع آخر رسالة
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const follow = () => { if (atBottom) toBottom() }
    vv.addEventListener('resize', follow)
    return () => vv.removeEventListener('resize', follow)
  }, [atBottom, toBottom])

  const [flash, setFlash] = useState<string | null>(null)
  // 🗂️ رسالةٌ في موضوعٍ آخر (بحث · مثبَّت · «المميّزة») ⇒ يُفتح موضوعها ثم يُقفز إليها بعد العرض
  const [pendingJump, setPendingJump] = useState<string | null>(null)
  const jumpCtx = useRef({ byId, topicId, topicsOn })
  jumpCtx.current = { byId, topicId, topicsOn }
  const jump = useCallback((id: string) => {
    const el = scrollRef.current?.querySelector(`[data-msg="${CSS.escape(id)}"]`) as HTMLElement | null
    if (!el) {
      const c = jumpCtx.current
      const msg = c.byId.get(id)
      if (c.topicsOn && msg && topicOf(msg) !== c.topicId) { setTopicId(topicOf(msg)); setPendingJump(id); return }
      toast(tr('waChat.messageUnavailableItMay')); return
    }
    el.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    setFlash(id)
    setTimeout(() => setFlash(f => (f === id ? null : f)), 1600)
  }, [])
  useEffect(() => {
    if (!pendingJump || !shown.some(m => m.id === pendingJump)) return
    const id = pendingJump
    setPendingJump(null)
    const t = setTimeout(() => jump(id), 80)
    return () => clearTimeout(t)
  }, [pendingJump, shown, jump])
  useEffect(() => {
    if (!jumpTo || !view.length) return
    const t = setTimeout(() => { jump(jumpTo); onJumped?.() }, 250)
    return () => clearTimeout(t)
  }, [jumpTo, view.length, jump, onJumped])

  // ── 🔍 البحث داخل المحادثة ─────────────────────────────────────────────────
  const [q, setQ] = useState('')
  const [hit, setHit] = useState(0)
  useEffect(() => { if (!searchOpen) setQ('') }, [searchOpen])
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return [] as string[]
    return view.filter(m => !m.deletedAt && !m.system && ((m.content || '').toLowerCase().includes(t)
      || (m.fileName || '').toLowerCase().includes(t)
      || normalizeAttachments(m).some(a => (a.name || '').toLowerCase().includes(t)))).map(m => m.id)
  }, [q, view])
  useEffect(() => { setHit(matches.length ? matches.length - 1 : 0) }, [matches.length])
  useEffect(() => { if (matches[hit]) jump(matches[hit]) }, [hit, matches, jump])

  // ── 📌 الرسائل المثبّتة ────────────────────────────────────────────────────
  const pinned = useMemo(() => view.filter(m => m.pinned && !m.deletedAt)
    .sort((a, b) => (b.pinnedAt || '').localeCompare(a.pinnedAt || '')), [view])
  const [pinIdx, setPinIdx] = useState(0)

  // ── ✍️ الكتابة ────────────────────────────────────────────────────────────
  const [text, setText] = useState('')
  const [reply, setReply] = useState<WaMessage | null>(null)
  const [editing, setEditing] = useState<WaMessage | null>(null)
  const mentionsRef = useRef<MentionTarget[]>([])
  const inputEl = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null)
  const setInputRef = useCallback((el: HTMLTextAreaElement | HTMLInputElement | null) => { inputEl.current = el }, [])
  const focusInput = () => setTimeout(() => inputEl.current?.focus(), 30)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [attachOpen, setAttachOpen] = useState(false)
  const [stickerOpen, setStickerOpen] = useState(false)
  const [pollOpen, setPollOpen] = useState(false)
  const [contactOpen, setContactOpen] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [review, setReview] = useState<ReviewItem | null>(null)
  const [uploading, setUploading] = useState(false)
  /** 📶 نسبة رفع الملف الجاري (٠..١) — شريطٌ فوق خانة الكتابة */
  const [upPct, setUpPct] = useState<number | null>(null)
  const docRef = useRef<HTMLInputElement>(null)
  const mediaRef = useRef<HTMLInputElement>(null)
  // 📎 صينية المرفقات المتعدّدة — تُرسَل كلها في رسالةٍ واحدة (انظر `lib/attachments`)
  // 📦 حتى سقف الرفع المباشر (لا ٨MB) — الفيديوهات اليومية تمرّ كسلاك (`lib/uploadLimits`)
  const tray = useAttachTray({ maxBytes: DIRECT_UPLOAD_MAX_BYTES, namePrefix: 'chat' })
  const trayItems = tray.itemsOf()

  // 🤖 العضو الآليّ — يعمل من الصفحة ومن المرسى معاً
  const { list: aiMembers } = useSharedList<ChatAiConfig>(CHAT_AI_KEY)
  const aiCfg = conv.type === 'dm' ? null : aiConfigFor(aiMembers, conv.key)
  const [aiThinking, setAiThinking] = useState(false)
  const runAiReply = async (cfg: ChatAiConfig, question: string, history: WaMessage[], topic: string = GENERAL_TOPIC_ID) => {
    setAiThinking(true)
    try {
      const res = await fetch('/api/ai/chat-member', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelName: conv.title, question,
          transcript: transcriptOf(history.filter(m => !m.deletedAt)),
          persona: personaOf(cfg), roleLabel: personaLabel(cfg),
          aiName: cfg.name, provider: cfg.provider, clientName: cfg.clientName,
          askedBy: meName,
        }),
      })
      const d = await res.json().catch(() => ({}))
      // ⚠️ الفشل يُقال **داخل المحادثة** — من ناداه ينتظر ردّاً
      const body = d?.ok && d.text ? String(d.text) : `⚠️ تعذّر الردّ: ${d?.error || 'خطأ غير معروف'}` // i18n-keep
      const ai: WaMessage = { id: `gm-ai-${Date.now()}`, fromId: AI_MEMBER_ID, fromName: cfg.name, content: body, createdAt: new Date().toISOString(), ...topicFieldFor(topic) }
      await appendToSharedList<WaMessage>(conv.key, ai)
      bumpChatIndex(conv.key, ai)
    } catch {
      await appendToSharedList<WaMessage>(conv.key, {
        id: `gm-ai-${Date.now()}`, fromId: AI_MEMBER_ID, fromName: cfg.name,
        content: '⚠️ تعذّر الوصول للخادم — جرّب مناداتي من جديد.', createdAt: new Date().toISOString(), ...topicFieldFor(topic), // i18n-keep
      }).catch(() => {})
    } finally { setAiThinking(false) }
  }

  /** ما يلي الإرسال المؤكَّد: الفهرس · المنشن · النبضة · الإشعار · العضو الآلي */
  const afterSend = (msg: WaMessage, target: WaConv = conv, notifyTo: string[] = notifyTargets) => {
    if (!currentUser) return
    bumpChatIndex(target.key, msg)
    if (target.key === conv.key) markRead(me, msg.createdAt)
    const link = chatNotifLink(target.key)
    // 📣 المنشَّنون — **بمعرّفٍ من الرسالة نفسها** (`mention-<رسالة>-<مستقبِل>`):
    // إعادة الإرسال (`retry`) أو نداءٌ مزدوج لا يصنع منشناً ثانياً. ومن وصله
    // المنشن لا يصله عن **نفس الرسالة** إشعار «رسالة جديدة» أيضاً — كانا بطاقتين
    // لرسالةٍ واحدة.
    const mentioned = new Set<string>()
    if (msg.content && target.key === conv.key) {
      const { ids, all } = resolveMentionRecipients(mentionsRef.current, msg.content, people)
      mentionsRef.current = []
      const title = `📣 ${currentUser.name} منشنك في ${target.title}` // i18n-keep
      if (all) pushNotification({ id: `mention-${msg.id}-all`, to: 'all', title, body: msg.content.slice(0, 100), link, fromName: currentUser.name })
      else ids.forEach(id => {
        if (id === me) return
        mentioned.add(id)
        pushNotification({ id: `mention-${msg.id}-${id}`, to: id, title, body: msg.content.slice(0, 100), link, fromName: currentUser.name })
      })
    }
    // 📨 النبضة الفورية للفردية + 🔔 الإشعار بنافذة الثلاث دقائق (lib/chatNotify)
    if (target.type === 'dm' && target.dmWith) void pingPeer(target.dmWith, target.key, me, currentUser.name)
    const title = chatNotifTitle(currentUser.name, target.title, target.type === 'dm')
    const many = normalizeAttachments(msg)
    const body = msg.content ? chatNotifBody(msg.content) : many.length > 1 ? attachmentsLabel(many)
      : msg.fileKind ? chatNotifBody('', msg.fileKind) : previewOf(msg)
    // 🔔 الفردية تصل صاحبها **دائماً** — ولو عادت قائمة المستلمين فارغة لأيّ سبب
    const recipients = chatRecipients(
      target.type === 'dm' && target.dmWith ? [...notifyTo, target.dmWith] : notifyTo, me)
    for (const to of recipients) {
      if (mentioned.has(to)) continue
      const id = chatNotifId(target.key, to)
      if (!id) continue
      pushNotification({ id, to, title, body, link, kind: 'account', fromName: currentUser.name })
    }
  }

  const deliver = async (partial: Partial<WaMessage>, opts?: { keepReply?: boolean }) => {
    if (!currentUser) return
    const msg: WaMessage = {
      id: newMsgId(), fromId: me, fromName: currentUser.name, content: '',
      createdAt: new Date().toISOString(),
      // 🗂️ الإرسال إلى الموضوع المفتوح («عام» = بلا حقل، كما كانت كل الرسائل)
      ...(topicsOn ? topicFieldFor(topicId) : {}),
      ...partial,
      ...(reply && !opts?.keepReply ? { replyTo: replyRefOf(reply) } : {}),
    }
    setReply(null)
    setPending(p => [...p, msg])
    requestAnimationFrame(() => toBottom(true))
    const ok = await appendToSharedList<WaMessage>(conv.key, msg)
    if (!ok) {
      setFailed(f => new Set(f).add(msg.id))
      toast.error(tr('waChat.messageNotSentPress'))
      return
    }
    afterSend(msg)
    if (topicsOn) { reopenIfClosed(msg); refFilesToClient(msg) }
    // 🤖 مشغَّلٌ ومُنادىً معاً
    if (aiCfg && msg.content && shouldAiReply(aiCfg, msg.content)) {
      const question = stripMention(msg.content, aiCfg.name)
      void runAiReply(aiCfg, question || msg.content, [...shown.filter(x => !x.system), msg], topicOf(msg))
    }
  }
  const retry = async (m: WaMessage) => {
    setFailed(f => { const n = new Set(f); n.delete(m.id); return n })
    const ok = await appendToSharedList<WaMessage>(conv.key, m)
    if (!ok) { setFailed(f => new Set(f).add(m.id)); toast.error(tr('waChat.sendingStillFails')); return }
    afterSend(m)
    if (topicsOn) { reopenIfClosed(m); refFilesToClient(m) }
  }

  // ── 🗂️ أفعال المواضيع — كلها تعديلٌ بالعنصر + رسالة نظام (بلا إشعار ولا سطر معاينة) ──
  const postSystem = (ev: WaSystemEvent, topic: string) =>
    appendToSharedList<WaMessage>(conv.key, systemMessage(ev, { id: me, name: meName }, topic))
  /** رسالةٌ جديدة في موضوعٍ مغلق ⇒ يُعاد فتحه برسالة نظام */
  const reopenIfClosed = (msg: WaMessage) => {
    const next = reopenOnMessage(tp.byId(topicOf(msg)), msg)
    if (!next) return
    saveTopic(tp.byId(next.id), next)
    void postSystem({ kind: 'topic_status', topicId: next.id, topicTitle: next.title, status: 'open', reopened: true }, next.id)
  }
  /** 🔗 فهرس المواضيع المربوطة يُعاد بناؤه على الخادم **من الموضوع المخزَّن** — بعد اكتمال الكتابة */
  const syncLinkIndex = (topicIdToSync: string, saved: Promise<boolean>) => {
    void saved.then(ok => {
      if (!ok) return
      return fetch('/api/chat/topic-links', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ convKey: conv.key, topicId: topicIdToSync }),
      }).then(r => { if (!r.ok) throw new Error(String(r.status)) })
    }).catch(() => { /* الفهرس يُصحَّح مع التعديل التالي للموضوع */ })
  }
  /** ⏳ فهرس «مستني رد» (`/api/chat/topic-waits`) يُعاد بناؤه على الخادم من الموضوع المخزَّن — لـ«بانتظاري» */
  const syncWaitIndex = (topicIdToSync: string, saved: Promise<boolean>) => {
    void saved.then(ok => {
      if (!ok) return
      return fetch('/api/chat/topic-waits', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ convKey: conv.key, topicId: topicIdToSync }),
      }).then(r => { if (!r.ok) throw new Error(String(r.status)) })
    }).catch(() => { /* يُصحَّح مع التعديل التالي للموضوع */ })
  }
  /** يكتب الموضوع، ويعيد الفهرسين إن مسّهما التعديل: الربط (قبل/بعد) و«مستني رد» (قبل/بعد) */
  const saveTopic = (prev: ChatTopic | undefined, next: ChatTopic) => {
    const saved = tp.update(next.id, () => next)
    if (prev?.link || next.link) syncLinkIndex(next.id, saved)
    if (prev?.status === 'waiting' || next.status === 'waiting') syncWaitIndex(next.id, saved)
    return saved
  }
  /**
   * 📎 ملفات موضوعٍ مربوطٍ بعميل ⇒ مرجعٌ في ملف العميل (`/api/chat/client-files`) — الخادم يتحقّق من العضوية
   * والرسالة المخزَّنة وربط الموضوع المخزَّن، ويمنع التكرار بالرابط. هنا تلميحٌ لتفادي نداءٍ بلا داعٍ فقط.
   */
  const refFilesToClient = (msg: WaMessage) => {
    if (msg.fromId !== me || !chatFilesOf(msg).length) return
    if (tp.byId(topicOf(msg))?.link?.type !== 'client') return
    void fetch('/api/chat/client-files', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ convKey: conv.key, msgId: msg.id }),
    }).then(async r => {
      const d = await r.json().catch(() => ({}))
      if (r.ok && d?.added > 0) toast.success(tr('waTasks.fileSaved'))
    }).catch(() => { /* المرجع تحسينٌ لا شرط — الملف في المحادثة كما هو */ })
  }
  const createNewTopic = (title: string, link?: TopicLink | null) => {
    if (!currentUser) return
    const t0 = createTopic(title, { id: me, name: meName })
    if (!t0) return
    const linked = link ? setTopicLink(t0, link, { id: me, name: meName }) : null
    const t = linked ? linked.topic : t0
    saveTopic(undefined, t)
    void postSystem({ kind: 'topic_created', topicId: t.id, topicTitle: t.title }, t.id)
    if (linked) void postSystem(linked.event, t.id)
    setTopicId(t.id); setTopicSheet(false)
    toast.success(tr('waTopics.created'))
  }
  /** 🔗 ربط · تغيير · فكّ — أي عضو، وكل تغييرٍ رسالة نظام في الموضوع */
  const saveLink = (t: ChatTopic, link: TopicLink | null) => {
    const r = setTopicLink(t, link, { id: me, name: meName })
    if (!r) return
    const saved = saveTopic(t, r.topic)
    void postSystem(r.event, t.id)
    void saved.then(ok => { if (ok) toast.success(link ? tr('waLinks.linked') : tr('waLinks.unlinked')); else toast.error(tr('waLinks.linkFailed')) })
    if (!link) setLinkPanel(null)
  }
  const saveTopicStatus = (t: ChatTopic, status: TopicStatus, extra: { waitingOn?: { id: string; name: string }; resolution?: string }): boolean => {
    const r = setTopicStatus(t, { status, by: { id: me, name: meName }, waitingOn: extra.waitingOn, resolution: extra.resolution })
    if (!r.ok) {
      if (r.error === 'same') return true
      if (r.error === 'needs_resolution') toast.error(tr('waTopics.needsResolution'))
      else if (r.error === 'needs_member') toast.error(tr('waTopics.needsMember'))
      return false
    }
    saveTopic(t, r.topic)
    void postSystem({
      kind: 'topic_status', topicId: t.id, topicTitle: t.title, status,
      ...(status === 'closed' ? { resolution: r.topic.resolution } : {}),
      ...(status === 'waiting' ? { waitingOnName: r.topic.waitingOnName } : {}),
    }, t.id)
    toast.success(tr('waTopics.statusSaved'))
    return true
  }
  const doRename = (t: ChatTopic, title: string) => {
    const next = renameTopic(t, title)
    if (!next) return
    saveTopic(t, next)
    void postSystem({ kind: 'topic_renamed', topicId: t.id, from: t.title, to: next.title }, t.id)
    toast.success(tr('waTopics.renamed'))
  }
  const doArchive = (t: ChatTopic, on: boolean) => {
    const next = archiveTopic(t, me, on)
    if (!next) return
    saveTopic(t, next)
    void postSystem({ kind: on ? 'topic_archived' : 'topic_unarchived', topicId: t.id, topicTitle: t.title }, t.id)
    if (on && topicId === t.id) setTopicId(GENERAL_TOPIC_ID)
    toast.success(on ? tr('waTopics.archivedDone') : tr('waTopics.unarchivedDone'))
  }
  /** «انقل لموضوع…» — الرسالة نفسها تُرقَّع، ورسالة نظام في الموضوعين */
  const doMove = (m: WaMessage, to: string) => {
    const cur = byId.get(m.id) || m
    const next = moveMessage(cur, to, me)
    if (!next) return
    patchMsg(next)
    const from = topicOf(cur)
    const ev: WaSystemEvent = { kind: 'message_moved', msgId: m.id, fromTopic: from, toTopic: to, from: topicTitleOf(from), to: topicTitleOf(to) }
    void postSystem(ev, from)
    void postSystem(ev, to)
    toast.success(tr('waTopics.moved'))
  }

  const submit = () => {
    const t = text.trim()
    if (editing) {
      // التعديل على **أحدث** نسخة — لا على لقطة لحظة الضغط فتضيع تفاعلاتٌ وصلت بعدها
      const cur = byId.get(editing.id) || editing
      if (t && t !== cur.content) patchMsg(editMessage(cur, t))
      setEditing(null); setText(''); typing.stop()
      return
    }
    // 📎 صينيةٌ فيها مرفقات ⇒ رسالةٌ واحدة بها كلها (والنصّ تعليقٌ عليها)
    if (trayItems.length) {
      if (tray.busy()) { toast(tr('waChat.waitForTheAttachments')); return }
      if (tray.failed()) { toast.error(tr('waChat.someAttachmentsFailedTo')); return }
      const atts = tray.ready()
      if (!atts.length) return
      setText('')
      typing.stop()
      tray.clear()
      void deliver({ content: t, ...packAttachments(atts) })
      return
    }
    if (!t) return
    setText('')
    typing.stop()
    void deliver({ content: t })
  }

  // ── 📎 المرفقات ──────────────────────────────────────────────────────────
  const handleFile = async (file?: File | null, caption = '') => {
    if (!file) return
    if (file.size > DIRECT_UPLOAD_MAX_BYTES) { toast.error(tr('waChat.maxUpload', { mb: DIRECT_UPLOAD_MAX_MB })); return }
    const kind = fileKindOf(file)
    // 👁️ الصورة والفيديو يمرّان بالمعاينة قبل الإرسال — ما يُرسل لا يُسترجع
    if (kind === 'image' || kind === 'video') {
      setReview({ blob: file, previewUrl: URL.createObjectURL(file), name: file.name, kind })
      return
    }
    setUploading(true)
    try {
      setUpPct(0)
      const url = await uploadBlobWithProgress(file, `chat-${Date.now()}-${file.name}`, f => setUpPct(f))
      await deliver({ content: caption || text.trim(), fileUrl: url, fileName: file.name, fileKind: kind })
      setText('')
    } catch { toast.error(tr('waChat.couldnTUploadThe')) }
    finally { setUploading(false); setUpPct(null) }
  }
  /** ملفٌ واحد والصينية فارغة ⇒ المسار القديم كما هو (معاينة/إرسال فوري)؛ وأكثر ⇒ الصينية */
  const handleFiles = (files: File[]) => {
    if (!files.length) return
    if (files.length === 1 && !trayItems.length) { void handleFile(files[0]); return }
    tray.add(files)
  }
  const sendReviewed = async (item: ReviewItem, caption: string) => {
    setUploading(true)
    setUpPct(0)
    try {
      const stamp = Date.now()
      // 🎬🖼️ غلاف الفيديو ونسخة عرض الصورة الكبيرة — تظهر فوراً في المحادثة كسلاك (`lib/mediaPreview`)
      const extra: Partial<WaMessage> = {}
      if (item.blob && item.kind === 'video') {
        const p = await videoPosterBlob(item.blob)
        if (p) {
          const pu = await uploadBlob(p.blob, `chat-${stamp}-poster.jpg`).catch(() => '')
          if (pu && !pu.startsWith('data:')) extra.posterUrl = pu
          if (p.durationSec) extra.durationSec = p.durationSec
        }
      } else if (item.blob && item.kind === 'image') {
        const d = await imageDisplayBlob(item.blob)
        if (d) { const du = await uploadBlob(d, `chat-${stamp}-view.jpg`).catch(() => ''); if (du && !du.startsWith('data:')) extra.thumbUrl = du }
      }
      const name = `chat-${stamp}-${item.name}`
      const url = item.blob
        ? await uploadBlobWithProgress(item.blob, name, f => setUpPct(f)).catch(() => '')
        : await uploadReviewItem({ ...item, name }).catch(() => '')
      if (!url || url.startsWith('data:')) { toast.error(tr('waChat.couldnTUploadThe')); return }
      await deliver({ content: caption || text.trim(), fileUrl: url, fileName: item.name, fileKind: item.kind as WaFileKind, ...extra })
      setText('')
      setReview(null)
    } finally { setUploading(false); setUpPct(null) }
  }
  const onCamera = (shot: CameraShot) => {
    setCameraOpen(false)
    setReview({ blob: shot.blob, previewUrl: shot.previewUrl, name: shot.name, kind: shot.kind === 'video' ? 'video' : 'image', ratio: shot.ratio })
  }
  const sendSticker = (s: StickerAsset) => void deliver({ content: '', fileUrl: s.url, fileName: s.name || 'ستيكر', fileKind: 'image' }) // i18n-keep

  // ── 🎤 الرسالة الصوتية ────────────────────────────────────────────────────
  const [recording, setRecording] = useState(false)
  const [recSecs, setRecSecs] = useState(0)
  const recRef = useRef<MediaRecorder | null>(null)
  const recCancel = useRef(false)
  useEffect(() => {
    if (!recording) return
    setRecSecs(0)
    const t = setInterval(() => setRecSecs(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [recording])
  const startVoice = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: micAudio() })
      const mr = new MediaRecorder(stream)
      const chunks: Blob[] = []
      const startedAt = Date.now()
      recCancel.current = false
      let guard: SafeGuard | null = null
      mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
      mr.onstop = async () => {
        stream.getTracks().forEach(t => t.stop())
        if (recCancel.current) { void guard?.done(); return }
        const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' })
        if (blob.size < 1200) { void guard?.done(); toast(tr('waChat.recordingTooShort')); return }
        try {
          const dataUrl: string = await new Promise(res => {
            const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(blob)
          })
          const url = await uploadDataUrl(dataUrl, `voice-${Date.now()}.webm`)
          const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000))
          await deliver({ content: '', fileUrl: url, fileName: 'رسالة صوتية', fileKind: 'audio', durationSec })
          void guard?.done()
        } catch { toast.error(tr('waChat.couldnTUploadThe2')) }
      }
      recRef.current = mr
      // ⏱️ دفعاتٌ كل ثانية لا دفعةٌ واحدة عند الإيقاف — إيقافٌ مستعجل (إغلاق
      // النافذة · تبديل المحادثة) كان يضيّع ذيل التسجيل
      // 🛟 وكل دفعةٍ تُحفظ على الجهاز أيضاً (`recorderSafe`) — انطفأ الجهاز قبل الإرسال ⇒ تُسترجع عند الفتح التالي
      guard = startSafe(mr, { surface: 'chat', label: 'رسالة صوتية في المحادثة', slice: 1000 }) // i18n-keep
      setRecording(true)
    } catch { toast.error(tr('waChat.theBrowserDidnT')) }
  }
  const stopVoice = (cancel = false) => {
    recCancel.current = cancel
    recRef.current?.stop(); recRef.current = null
    setRecording(false)
  }

  // ── 🧭 أفعال الرسالة ─────────────────────────────────────────────────────
  const [menuFor, setMenuFor] = useState<string | null>(null)
  /** القائمة تنفتح للأعلى حين لا يتّسع ما تحت الرسالة — كواتساب ويب */
  const [menuUp, setMenuUp] = useState(false)
  const [sheetFor, setSheetFor] = useState<WaMessage | null>(null)
  const [reactFor, setReactFor] = useState<string | null>(null)
  const [reactPanelFor, setReactPanelFor] = useState<WaMessage | null>(null)
  const [forwardMsg, setForwardMsg] = useState<WaMessage | null>(null)
  const [infoMsg, setInfoMsg] = useState<WaMessage | null>(null)
  const [deleteMsg, setDeleteMsg] = useState<WaMessage | null>(null)
  const [rxView, setRxView] = useState<Record<string, string[]> | null>(null)
  const [lightbox, setLightbox] = useState<string | null>(null)
  // 🖼️ عارض الصور: Esc يُغلقه وحده، و→/← الصورة السابقة/التالية في المحادثة
  // (بالاتجاه العربي) — src/lib/overlayStack.ts
  const chatImages = useMemo(() => view.filter(isChatImage).map(m => m.fileUrl as string), [view])
  const lightboxStep = (dir: 1 | -1) => { const n = stepIn(chatImages, lightbox, dir); if (n) setLightbox(n) }
  useOverlayKeys(!!lightbox, { onClose: () => setLightbox(null), onPrev: () => lightboxStep(-1), onNext: () => lightboxStep(1) })
  const [showOriginal, setShowOriginal] = useState<Set<string>>(new Set())

  const react = (m: WaMessage, emoji: string) => { if (currentUser) patchMsg(toggleReaction(m, emoji, currentUser.name)) }
  const star = (m: WaMessage) => {
    const on = !(m.starredBy || []).includes(me)
    patchMsg(toggleStar(m, me))
    starred.toggle(conv.key, m, on)
    toast(on ? tr('waChat.starred') : tr('waChat.starRemoved'))
  }
  const pin = (m: WaMessage) => { patchMsg(togglePin(m, me)); toast(m.pinned ? tr('waChat.unpinned') : tr('waChat.messagePinned')) }
  const copy = (m: WaMessage) => {
    void navigator.clipboard?.writeText(m.content || m.fileUrl || '').then(() => toast.success(tr('waChat.copied')))
  }
  const startReply = (m: WaMessage) => { setEditing(null); setReply(m); focusInput() }
  const startEdit = (m: WaMessage) => { setReply(null); setEditing(m); setText(m.content); focusInput() }
  const deleteForMe = (m: WaMessage) => {
    setPref(conv.key, cur => ({ hidden: [...new Set([...(cur.hidden || []), m.id])] }))
    toast(tr('waChat.deletedForYou'))
  }
  const deleteForAll = (m: WaMessage) => {
    if (!currentUser) return
    const saved = patchMsg(softDelete(m, me, currentUser.name))
    if ((m.starredBy || []).includes(me)) starred.toggle(conv.key, m, false)
    // 📎 مرجعها في ملف العميل يبقى — يُوسم «حُذفت في المحادثة» (الخادم يتأكّد من الحذف المخزَّن)
    if (topicsOn && chatFilesOf(m).length && tp.byId(topicOf(m))?.link?.type === 'client') {
      void saved.then(ok => {
        if (!ok) return
        return fetch('/api/chat/client-files', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ convKey: conv.key, msgId: m.id, op: 'deleted' }),
        }).then(() => undefined)
      }).catch(() => { /* الوسم تحسين */ })
    }
  }

  const actionsFor = (m: WaMessage): MenuItem[] => {
    const mine = m.fromId === me
    const dead = !!m.deletedAt
    const isPending = pending.some(p => p.id === m.id)
    if (isPending) return []
    return [
      { label: tr('waChat.reply'), icon: <Reply className="h-4 w-4" />, onClick: () => startReply(m), hidden: dead },
      { label: tr('waChat.react'), icon: <Smile className="h-4 w-4" />, onClick: () => setReactPanelFor(m), hidden: dead },
      { label: tr('waChat.forward'), icon: <Forward className="h-4 w-4" />, onClick: () => setForwardMsg(m), hidden: dead || !!m.poll },
      { label: tr('waChat.copy'), icon: <Copy className="h-4 w-4" />, onClick: () => copy(m), hidden: dead || !(m.content || m.fileUrl) },
      { label: (m.starredBy || []).includes(me) ? tr('waChat.unstar') : tr('waChat.star'), icon: <Star className="h-4 w-4" />, onClick: () => star(m), hidden: dead },
      { label: m.pinned ? tr('waChat.unpin') : tr('waChat.pin'), icon: m.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />, onClick: () => pin(m), hidden: dead },
      { label: tr('waChat.edit'), icon: <Pencil className="h-4 w-4" />, onClick: () => startEdit(m), hidden: !canEdit(m, me) },
      // 🔤 «حوّل اللغة» (بلاغ ٧/١٢ «مش شغالة» على رسالةٍ مُرسلة): رسالتي ⇒ تُعدَّل بالنص المحوَّل (والنسخة القديمة تُحفظ
      // كأي تعديل) · رسالة غيري ⇒ يُنسخ النص المحوَّل — `lib/kbLayout`
      ...(() => {
        const conv = !dead && !m.poll && !m.system ? autoConvertKb(m.content || '') : null
        if (!conv) return []
        const preview = kbPreview(conv.text)
        const label = tr(conv.to === 'ar' ? 'ctxMenu.convertToAr' : 'ctxMenu.convertToEn', { preview })
        return canKbConvert(m, me)
          ? [{ label, icon: <Languages className="h-4 w-4" />, onClick: () => { const cur = byId.get(m.id) || m; void patchMsg(editMessage(cur, conv.text)) } }]
          : [{ label: `${label} — ${tr('ctxMenu.copyConverted')}`, icon: <Languages className="h-4 w-4" />, onClick: () => { void navigator.clipboard?.writeText(conv.text).then(() => toast.success(tr('ctxMenu.copied')), () => toast.error(tr('ctxMenu.copyFailed'))) } }]
      })(),
      { label: tr('waTopics.moveTo'), icon: <ArrowRightLeft className="h-4 w-4" />, onClick: () => setMoveFor(m), hidden: !topicsOn || !canMoveMessage(m, me, topicAdmin) },
      { label: tr('waTasks.menu'), icon: <ListPlus className="h-4 w-4" />, onClick: () => setTaskFor(m), hidden: !topicsOn || dead || !!m.system },
      { label: tr('waChat.messageInfo'), icon: <Info className="h-4 w-4" />, onClick: () => setInfoMsg(m), hidden: !mine || dead },
      { label: tr('waChat.delete'), icon: <Trash2 className="h-4 w-4" />, onClick: () => setDeleteMsg(m), danger: true },
    ]
  }
  const openActions = (m: WaMessage) => {
    if (pending.some(p => p.id === m.id) || m.system) return
    if (isTouch()) { setSheetFor(m); try { navigator.vibrate?.(15) } catch { /* لا اهتزاز */ } }
    else {
      const el = scrollRef.current?.querySelector(`[data-msg="${CSS.escape(m.id)}"]`) as HTMLElement | null
      const box = scrollRef.current?.getBoundingClientRect()
      const r = el?.getBoundingClientRect()
      setMenuUp(!!(r && box && box.bottom - r.top < 380))
      setMenuFor(m.id)
    }
  }

  // ── 🖱️ الإفلات واللصق ─────────────────────────────────────────────────────
  const [dragOver, setDragOver] = useState(false)
  const onPaste = (e: React.ClipboardEvent) => {
    const files = pickFilesFrom(e.clipboardData)
    if (files.length) { e.preventDefault(); handleFiles(files) }
  }

  const unreadAt = firstUnreadRef.current.key === conv.key ? firstUnreadRef.current.at : null
  const firstUnreadId = useMemo(() => {
    if (!unreadAt) return ''
    return shown.find(m => m.createdAt > unreadAt && m.fromId !== me && !m.system)?.id || ''
  }, [unreadAt, shown, me])
  const unreadCountAtOpen = useMemo(() => {
    if (!firstUnreadId) return 0
    const i = shown.findIndex(m => m.id === firstUnreadId)
    return shown.slice(i).filter(m => m.fromId !== me && !m.system).length
  }, [firstUnreadId, shown, me])

  if (!currentUser) return null

  const receiptFor = (m: WaMessage): Receipt =>
    failed.has(m.id) ? 'failed' : pending.some(p => p.id === m.id) ? 'pending' : receiptOf(m, participants, reads, me)

  const topicsList = (cls?: string) => (
    <TopicsList topics={tp.topics} current={topicId} unread={topicUnread} lastAt={topicLastAt} me={me} admin={topicAdmin}
      onPick={id => { setTopicId(id); setTopicSheet(false) }} onCreate={createNewTopic} onUnarchive={t => doArchive(t, false)} className={cls} />
  )

  const thread = (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col"
      onPointerDownCapture={engage} onKeyDownCapture={engage} onWheelCapture={engage} onTouchStartCapture={engage}
      onDragOver={e => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); setDragOver(true) } }}
      onDragLeave={() => setDragOver(false)}
      data-own-drop onDrop={e => { e.preventDefault(); setDragOver(false); handleFiles(pickFilesFrom(e.dataTransfer)) }}>
      {/* 🔍 البحث داخل المحادثة */}
      {searchOpen && (
        <div className="flex shrink-0 items-center gap-2 border-b wa-divider wa-panel px-3 py-2">
          <Search className="h-4 w-4 wa-muted" />
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={tr('waChat.searchInChat')}
            className="min-w-0 flex-1 bg-transparent text-[0.875rem] outline-none wa-text" />
          {q && <span className="shrink-0 text-[0.75rem] wa-muted tabular-nums">{matches.length ? tr('waChat.of', { v1: hit + 1, length: matches.length }) : tr('waChat.noResults')}</span>}
          <button onClick={() => setHit(h => Math.max(0, h - 1))} disabled={!matches.length} aria-label={tr('waChat.previous')} className="rounded-full p-1 wa-muted disabled:opacity-30"><ChevronUp className="h-5 w-5" /></button>
          <button onClick={() => setHit(h => Math.min(matches.length - 1, h + 1))} disabled={!matches.length} aria-label={tr('waChat.next')} className="rounded-full p-1 wa-muted disabled:opacity-30"><ChevronDown className="h-5 w-5" /></button>
          <button onClick={onSearchClose} aria-label={tr('waChat.closeSearch')} className="rounded-full p-1 wa-muted"><X className="h-5 w-5" /></button>
        </div>
      )}

      {/* 🗂️ الموضوع المفتوح: العنوان · الحالة · «شو انعمل» · أفعاله */}
      {topicsOn && (
        <TopicBar topic={curTopic} me={me} admin={topicAdmin}
          onStatus={() => setStatusFor(curTopic)} onRename={() => setRenameFor(curTopic)}
          onArchive={on => doArchive(curTopic, on)} onOpenList={() => { if (!window.matchMedia?.('(min-width: 1680px)').matches) setTopicSheet(true) }}
          onLink={() => setLinkFor(curTopic)} onOpenLink={() => setLinkPanel(curTopic.id)} />
      )}

      {/* 📌 شريط المثبّت */}
      {pinned.length > 0 && (
        <button onClick={() => { const m = pinned[pinIdx % pinned.length]; jump(m.id); setPinIdx(i => (i + 1) % pinned.length) }}
          className="flex shrink-0 items-center gap-2.5 border-b wa-divider wa-panel px-3 py-1.5 text-start">
          <span className="flex shrink-0 flex-col gap-0.5">
            {pinned.slice(0, 3).map((p, i) => <span key={p.id} className={cn('h-2 w-[3px] rounded-full', i === pinIdx % pinned.length ? 'bg-[#00a884]' : 'bg-slate-300')} />)}
          </span>
          <Pin className="h-4 w-4 shrink-0 rotate-45 wa-muted" />
          <span className="min-w-0 flex-1 truncate text-[0.8125rem] wa-text">{previewOf(pinned[pinIdx % pinned.length])}</span>
        </button>
      )}

      {/* 💬 الرسائل */}
      <div ref={scrollRef} onScroll={onScroll}
        className={cn('wa-chat-bg min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain', compact ? 'px-2 py-2' : 'px-3 py-3 sm:px-[6%] lg:px-[8%]')}
        onPointerDown={() => {
          const el = document.activeElement as HTMLElement | null
          if (isTouch() && el && /^(INPUT|TEXTAREA)$/.test(el.tagName)) el.blur()
        }}>
        {topSlot}
        {/* 🔒 شارة الخصوصية أعلى المحادثة كواتساب — تقول أين تعيش الرسائل */}
        {!compact && loaded && (
          <div className="mb-3 flex justify-center">
            <span className="max-w-md rounded-lg bg-[#ffeecd] px-3 py-1.5 text-center text-[0.75rem] leading-5 text-[#54656f] shadow-[0_1px_.5px_rgba(11,20,26,.13)] wa-notice">
              {tr('waChat.messagesAreKeptInside')}
            </span>
          </div>
        )}
        {!loaded && view.length === 0 && (
          <p className="py-8 text-center text-sm wa-muted"><Loader2 className="me-1 inline h-4 w-4 animate-spin" /> {tr('waChat.loading')}</p>
        )}
        {loaded && shown.length === 0 && (
          <div className="flex justify-center py-8">
            <span className="rounded-lg bg-white/95 px-4 py-2 text-[0.8125rem] wa-muted shadow-sm">
              {topicsOn && view.length > 0 ? tr('waTopics.emptyTopic') : tr('waChat.startTheConversationNo')}
            </span>
          </div>
        )}
        {shown.map((m, i) => {
          const prev = shown[i - 1]
          const next = shown[i + 1]
          const mine = m.fromId === me
          const newDay = !prev || ymdOf(prev.createdAt) !== ymdOf(m.createdAt)
          const same = (o?: WaMessage) => !!o && !o.system && !m.system && o.fromId === m.fromId && ymdOf(o.createdAt) === ymdOf(m.createdAt)
            && Math.abs(Date.parse(o.createdAt) - Date.parse(m.createdAt)) < GROUP_WINDOW_MS
          const first = newDay || !same(prev) || m.id === firstUnreadId
          const lastOfBlock = !same(next) || next?.id === firstUnreadId
          return (
            <div key={m.id} data-msg={m.id}>
              {newDay && (
                // فاصلٌ ثابت (لا sticky): الـsticky داخل غلاف الرسالة كان يطفو فوق نصّها، وبالزجاجي يشفّ فيتداخل الكلام
                <div className="flex justify-center py-2">
                  <span className="glass-solid rounded-lg bg-white px-3 py-1 text-[0.78125rem] wa-muted shadow-[0_1px_.5px_rgba(11,20,26,.13)] wa-date-chip">
                    {dayLabel(m.createdAt)}
                  </span>
                </div>
              )}
              {m.id === firstUnreadId && unreadCountAtOpen > 0 && (
                <div data-unread-divider className="my-2 flex justify-center bg-white/40 py-1 dark:bg-black/20">
                  <span className="glass-solid rounded-full bg-white px-3 py-0.5 text-[0.78125rem] font-bold wa-muted shadow-sm wa-date-chip">
                    {unreadCountAtOpen} {unreadCountAtOpen === 1 ? tr('waChat.unreadMessage') : tr('waChat.unreadMessages')}
                  </span>
                </div>
              )}
              {isSystemMsg(m) ? <SystemLine m={m} me={me} onJump={jump} /> : <Bubble
                m={m} mine={mine} first={first} lastOfBlock={lastOfBlock} isGroup={isGroup} compact={compact}
                me={me} people={people} receipt={mine ? receiptFor(m) : undefined}
                flash={flash === m.id} highlight={searchOpen ? q : ''}
                menuOpen={menuFor === m.id} menuUp={menuUp} onCloseMenu={() => setMenuFor(null)} menuItems={menuFor === m.id ? actionsFor(m) : []}
                reactOpen={reactFor === m.id} onReactOpen={() => setReactFor(reactFor === m.id ? null : m.id)}
                onReact={e => { react(m, e); setReactFor(null) }} onReactMore={() => { setReactFor(null); setReactPanelFor(m) }}
                onActions={() => openActions(m)} onReply={() => startReply(m)} pending={pendingIds.has(m.id)}
                onJump={jump} onRetry={() => retry(m)} onVote={opt => patchMsg(votePoll(m, opt, me))}
                onRx={() => setRxView(m.reactions || {})} onImage={setLightbox}
                showOriginal={showOriginal.has(m.id)} canSeeOriginal={management}
                onToggleOriginal={() => setShowOriginal(s => { const n = new Set(s); n.has(m.id) ? n.delete(m.id) : n.add(m.id); return n })}
              />}
            </div>
          )
        })}
        {/* ✍️ «يكتب…» — زملاء عبر البثّ، والعضو الآلي حين يفكّر */}
        {(typingNames.length > 0 || aiThinking) && (
          <div className="mt-1 flex items-end gap-1.5">
            <span className="wa-bubble-in inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[0.78125rem] shadow-[0_1px_.5px_rgba(11,20,26,.13)]">
              {aiThinking && aiCfg ? <Bot className="h-4 w-4 text-violet-500" /> : null}
              <span className="wa-muted">
                {aiThinking && aiCfg ? tr('waChat.isTyping', { name: aiCfg.name }) : isGroup ? tr('waChat.isTyping2', { v1: typingNames[0] }) : tr('waChat.typing')}
              </span>
              <span className="wa-typing-dots"><i /><i /><i /></span>
            </span>
          </div>
        )}
      </div>

      {/* ⬇️ إلى الأسفل */}
      {!atBottom && (
        <button onClick={() => toBottom(true)} aria-label={tr('waChat.toTheLatestMessage')}
          className="absolute end-4 z-10 grid h-10 w-10 place-items-center rounded-full bg-white shadow-lg wa-muted ring-1 ring-black/5"
          style={{ bottom: compact ? 64 : 84 }}>
          <ChevronDown className="h-6 w-6" />
          {newBelow > 0 && <span className="absolute -top-1.5 -start-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#25d366] px-1 text-[0.6875rem] font-bold text-white">{newBelow}</span>}
        </button>
      )}

      {/* 📱 المواضيع على الجوال: زرٌّ عائم يفتح ورقةً من الأسفل */}
      {topicsOn && <TopicsFab count={otherTopicsUnread} onClick={() => setTopicSheet(true)} bottom={compact ? 64 : 84} />}

      {dragOver && (
        <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-white/80 text-[0.9375rem] font-bold text-[#00a884] backdrop-blur-sm">
          {tr('waChat.dropFilesHereTo', { MAX_ATTACHMENTS })}
        </div>
      )}

      {/* ✍️ شريط الكتابة */}
      <div className="relative shrink-0 wa-composer" onPaste={onPaste}>
        <input ref={docRef} type="file" multiple className="hidden" onChange={e => { const fs = Array.from(e.target.files || []); e.target.value = ''; handleFiles(fs) }} />
        <input ref={mediaRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={e => { const fs = Array.from(e.target.files || []); e.target.value = ''; handleFiles(fs) }} />
        <CameraCaptureModal open={cameraOpen} onClose={() => setCameraOpen(false)} onCapture={onCamera} />
        {review && (
          <MediaReview item={review} mode="chat" byName={meName}
            onCancel={() => setReview(null)} onConfirm={r => sendReviewed(review, r.caption)} />
        )}

        {(reply || editing) && (
          <div className={cn('flex items-center gap-2 pt-2', compact ? 'px-2' : 'px-3')}>
            <div className="flex min-w-0 flex-1 overflow-hidden rounded-lg bg-black/5 wa-quote">
              <span className="w-1 shrink-0" style={{ background: editing ? '#00a884' : nameColorOf((reply || editing)!.fromId) }} />
              <div className="min-w-0 flex-1 px-2.5 py-1.5">
                <p className="text-[0.78125rem] font-bold" style={{ color: editing ? '#00a884' : nameColorOf(reply!.fromId) }}>
                  {editing ? tr('waChat.editMessage') : reply!.fromId === me ? tr('waChat.you') : reply!.fromName}
                </p>
                <p className="truncate text-[0.8125rem] wa-muted">{previewOf((reply || editing)!)}</p>
              </div>
              {reply && (reply.fileKind === 'image' && reply.fileUrl
                ? <img src={reply.fileUrl} alt="" className="h-12 w-12 shrink-0 object-cover" />
                : <QuoteKindTile kind={reply.fileKind} />)}
            </div>
            <button onClick={() => { setReply(null); if (editing) { setEditing(null); setText('') } }} aria-label={tr('waChat.cancel')}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full wa-muted hover:bg-black/5"><X className="h-5 w-5" /></button>
          </div>
        )}

        {emojiOpen && (
          <EmojiPanel className="bottom-full start-2 mb-2" onClose={() => setEmojiOpen(false)}
            onPick={e => setText(t => `${t}${e}`)} />
        )}
        {trayItems.length > 0 && !editing && (
          <div className={cn('pt-2.5', compact ? 'px-2' : 'px-3')}>
            <AttachTrayStrip items={trayItems} onRemove={tray.remove} onRetry={tray.retry} dense={compact} />
            <p className="mt-0.5 text-[0.6875rem] wa-muted">{trayStatusText(trayItems)} {tr('waChat.addACaptionOptional')}</p>
          </div>
        )}
        {stickerOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setStickerOpen(false)} />
            <div className="absolute bottom-full start-2 z-40 mb-2">
              <StickerPicker onPick={s => { sendSticker(s); setStickerOpen(false) }} onClose={() => setStickerOpen(false)} />
            </div>
          </>
        )}
        {attachOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setAttachOpen(false)} />
            <div className="absolute bottom-full start-2 z-40 mb-2 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white py-2 shadow-2xl animate-pop">
              {([
                { label: tr('waChat.document'), icon: <FileText className="h-5 w-5" />, color: '#7f66ff', run: () => docRef.current?.click() },
                { label: tr('waChat.photosVideos'), icon: <ImageIcon className="h-5 w-5" />, color: '#007bfc', run: () => mediaRef.current?.click() },
                { label: tr('waChat.camera'), icon: <Camera className="h-5 w-5" />, color: '#ff2e74', run: () => setCameraOpen(true) },
                { label: tr('waChat.sticker'), icon: <Sticker className="h-5 w-5" />, color: '#02a698', run: () => setStickerOpen(true) },
                { label: tr('waChat.poll'), icon: <ListChecks className="h-5 w-5" />, color: '#ffbc38', run: () => setPollOpen(true) },
                { label: tr('waChat.contact'), icon: <UserRound className="h-5 w-5" />, color: '#009de2', run: () => setContactOpen(true) },
              ]).map(a => (
                <button key={a.label} onClick={() => { setAttachOpen(false); a.run() }}
                  className="flex w-full items-center gap-3 px-4 py-2 text-start text-[0.875rem] text-slate-700 hover:bg-slate-100">
                  <span style={{ color: a.color }}>{a.icon}</span>{a.label}
                </button>
              ))}
            </div>
          </>
        )}

        {upPct !== null && (
          <div className={cn('flex items-center gap-2 text-[0.6875rem] font-bold wa-muted', compact ? 'px-2 pt-1' : 'px-3 pt-1.5')} role="progressbar" aria-valuenow={Math.round(upPct * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/10"><div className="h-full rounded-full bg-emerald-500 transition-[width]" style={{ width: `${Math.max(3, Math.round(upPct * 100))}%` }} /></div>
            <span className="tabular-nums">{tr('waChat.uploadingPct', { pct: Math.round(upPct * 100) })}</span>
          </div>
        )}
        <div data-chat-composer className={cn('flex items-end gap-1.5', compact ? 'px-1.5 py-1.5' : 'px-2 py-2 sm:px-3')}>
          {recording ? (
            /* 🔴 التسجيل: إلغاء · المؤقّت · إرسال — كواتساب */
            /* 🎙️ الشريط الموحّد (`ui/voice-controls`): إلغاء · مايك بمستوى حيّ واختيار الجهاز · المؤقّت — الإرسال يبقى الزرّ الأخضر */
            <div className="flex h-11 min-w-0 flex-1 items-center rounded-full bg-white px-1 shadow-[0_1px_.5px_rgba(11,20,26,.13)] wa-input-pill">
              <VoiceControls bare recording seconds={recSecs} stream={recRef.current?.stream} statusText={tr('waChat.recording')}
                onCancel={() => stopVoice(true)} onStop={() => stopVoice(false)} className="min-w-0 flex-1" />
            </div>
          ) : (
            <div className="flex min-w-0 flex-1 items-end gap-0.5 rounded-[24px] bg-white px-1 py-1 shadow-[0_1px_.5px_rgba(11,20,26,.13)] wa-input-pill">
              <button onClick={() => setEmojiOpen(v => !v)} title={tr('waChat.emoji')} aria-label={tr('waChat.emoji')}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full wa-muted hover:text-slate-700">
                <Smile className="h-[22px] w-[22px]" />
              </button>
              <MentionInput value={text} people={people} mentionsRef={mentionsRef} autoGrow maxRows={compact ? 4 : 6}
                onRef={setInputRef}
                onChange={v => { setText(v); if (v.trim()) typing.ping() }}
                onEnter={submit} onBlur={() => typing.stop()}
                className={cn('block w-full border-0 bg-transparent px-1 py-[7px] leading-[22px] outline-none ring-0 focus:outline-none focus:ring-0 placeholder:text-[#8696a0] wa-text',
                  compact ? 'text-[0.875rem]' : 'text-[0.9375rem]')}
                placeholder={editing ? tr('waChat.editTheMessage') : tr('waChat.typeAMessage')} />
              <button onClick={() => setAttachOpen(v => !v)} disabled={uploading} title={tr('waChat.attach')} aria-label={tr('waChat.attach')}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full wa-muted hover:text-slate-700 disabled:opacity-50">
                {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : compact ? <Plus className="h-[22px] w-[22px]" /> : <Paperclip className="h-[21px] w-[21px] -rotate-45" />}
              </button>
              {!compact && !text.trim() && !editing && (
                <button onClick={() => setCameraOpen(true)} disabled={uploading} title={tr('waChat.camera2')} aria-label={tr('waChat.camera2')}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full wa-muted hover:text-slate-700">
                  <Camera className="h-[21px] w-[21px]" />
                </button>
              )}
            </div>
          )}
          {/* زرٌّ واحد خارج الكبسولة: مايك حين الحقل فارغ، إرسال حين تكتب */}
          {text.trim() || editing || recording || trayItems.length ? (
            <button onClick={recording ? () => stopVoice(false) : submit} title={editing ? tr('waChat.saveEdit') : tr('waChat.send')} aria-label={tr('waChat.send')}
              disabled={!recording && !editing && tray.busy()}
              className={cn('grid shrink-0 place-items-center rounded-full bg-[#00a884] text-white shadow-md transition-transform hover:brightness-105 active:scale-95 disabled:opacity-60',
                compact ? 'h-10 w-10' : 'h-11 w-11')}>
              {editing ? <Check className="h-5 w-5" /> : <Send className="h-5 w-5 -scale-x-100" />}
            </button>
          ) : (
            <button onClick={startVoice} title={tr('waChat.voiceMessage')} aria-label={tr('waChat.voiceMessage')}
              className={cn('grid shrink-0 place-items-center rounded-full bg-[#00a884] text-white shadow-md transition-transform hover:brightness-105 active:scale-95',
                compact ? 'h-10 w-10' : 'h-11 w-11')}>
              <Mic className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {/* ── النوافذ ── */}
      {sheetFor && (
        <ActionSheet m={sheetFor} items={actionsFor(sheetFor)} onClose={() => setSheetFor(null)}
          onReact={e => { react(sheetFor, e); setSheetFor(null) }}
          onMore={() => { setReactPanelFor(sheetFor); setSheetFor(null) }} />
      )}
      {reactPanelFor && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center" onClick={() => setReactPanelFor(null)}>
          <div className="absolute inset-0 bg-black/30" />
          <div className="relative mb-24 sm:mb-0" onClick={e => e.stopPropagation()}>
            <EmojiPanel className="bottom-0 left-1/2 -translate-x-1/2" onClose={() => setReactPanelFor(null)}
              onPick={e => { react(reactPanelFor, e); setReactPanelFor(null) }} />
          </div>
        </div>
      )}
      {forwardMsg && (
        <ForwardModal msg={forwardMsg} targets={forwardTargets} onClose={() => setForwardMsg(null)}
          onSend={async keys => {
            let ok = 0
            for (const key of keys) {
              const target = forwardTargets.find(t => t.key === key)
              if (!target) continue
              const copyMsg = forwardCopy(forwardMsg, { id: me, name: meName })
              if (await appendToSharedList<WaMessage>(key, copyMsg)) {
                ok++
                afterSend(copyMsg, target, targetsOf(target))
              }
            }
            setForwardMsg(null)
            if (ok) toast.success(ok === 1 ? tr('waChat.messageForwarded') : tr('waChat.forwardedToChats', { ok }))
            else toast.error(tr('waChat.couldnTForward'))
          }} />
      )}
      {infoMsg && (
        <MessageInfo m={infoMsg} participants={participants} reads={reads} me={me} people={people} onClose={() => setInfoMsg(null)} />
      )}
      {deleteMsg && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" onClick={() => setDeleteMsg(null)}>
          <div className="absolute inset-0 bg-black/40" />
          <div className="relative w-full max-w-sm rounded-xl bg-white p-5 shadow-2xl" onClick={e => e.stopPropagation()}>
            <p className="mb-1 text-[1rem] font-bold text-slate-800">{tr('waChat.deleteMessage')}</p>
            <p className="mb-4 text-[0.8125rem] text-slate-500">{tr('waChat.nothingIsErasedFrom')}</p>
            <div className="flex flex-col items-stretch gap-2">
              {canDeleteForAll(deleteMsg, me, management) && (
                <button onClick={() => { deleteForAll(deleteMsg); setDeleteMsg(null) }}
                  className="rounded-full border border-slate-200 px-4 py-2 text-[0.875rem] font-bold text-[#00a884] hover:bg-slate-50">{tr('waChat.deleteForEveryone')}</button>
              )}
              <button onClick={() => { deleteForMe(deleteMsg); setDeleteMsg(null) }}
                className="rounded-full border border-slate-200 px-4 py-2 text-[0.875rem] font-bold text-[#00a884] hover:bg-slate-50">{tr('waChat.deleteForMe')}</button>
              <button onClick={() => setDeleteMsg(null)}
                className="rounded-full px-4 py-2 text-[0.875rem] font-bold text-slate-500 hover:bg-slate-50">{tr('waChat.cancel')}</button>
            </div>
          </div>
        </div>
      )}
      {rxView && (
        <ReactionsModal rx={rxView} onClose={() => setRxView(null)}
          avatar={({ name, cls }) => {
            const p = people.find(x => x.name === name)
            return p ? <EmpAvatar id={p.id} name={name} size={36} link={false} className={cls} />
              : <span className={cn('grid place-items-center bg-slate-200 font-black text-slate-600', cls)}>{name.trim().charAt(0) || tr('waChat.x')}</span>
          }} />
      )}
      {lightbox && (
        <div className="fixed inset-0 z-[95] flex flex-col bg-black/90" onClick={() => setLightbox(null)}>
          <div className="flex justify-end gap-2 p-3" onClick={e => e.stopPropagation()}>
            <button type="button" onClick={() => void downloadFile(lightbox, view.find(m => m.fileUrl === lightbox)?.fileName || '')} className="grid h-10 w-10 place-items-center rounded-full text-white hover:bg-white/10" title={tr('waChat.download')} aria-label={tr('waChat.download')}><Download className="h-5 w-5" /></button>
            <button onClick={() => setLightbox(null)} className="grid h-10 w-10 place-items-center rounded-full text-white hover:bg-white/10" aria-label={tr('waChat.close')}><X className="h-6 w-6" /></button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center p-4">
            <img src={lightbox} alt="" className="max-h-full max-w-full rounded object-contain" onClick={e => e.stopPropagation()} />
          </div>
        </div>
      )}
      {pollOpen && <PollComposer onClose={() => setPollOpen(false)} onSend={poll => { setPollOpen(false); void deliver({ content: '', poll }) }} />}
      {contactOpen && (
        <ContactPicker people={people.filter(p => p.id !== me)} onClose={() => setContactOpen(false)}
          onPick={p => { setContactOpen(false); void deliver({ content: '', contact: { id: p.id, name: p.name } }) }} />
      )}
      {topicsOn && topicSheet && <TopicsSheet onClose={() => setTopicSheet(false)}>{topicsList('min-h-0 flex-1')}</TopicsSheet>}
      {statusFor && (
        <StatusModal topic={tp.byId(statusFor.id) || statusFor} members={topicMembers}
          onSave={(st, extra) => saveTopicStatus(tp.byId(statusFor.id) || statusFor, st, extra)} onClose={() => setStatusFor(null)} />
      )}
      {renameFor && <RenameModal topic={renameFor} onSave={v => doRename(tp.byId(renameFor.id) || renameFor, v)} onClose={() => setRenameFor(null)} />}
      {moveFor && (
        <MoveModal topics={tp.topics} fromTopic={topicOf(moveFor)} preview={previewOf(moveFor)}
          onPick={to => doMove(moveFor, to)} onClose={() => setMoveFor(null)} />
      )}
      {taskFor && (
        <ChatTaskDialog msg={byId.get(taskFor.id) || taskFor} convKey={conv.key}
          topic={isGeneral(topicOf(taskFor)) ? null : tp.byId(topicOf(taskFor)) || null}
          me={me} meName={meName} canAssign={canAssignTasks}
          people={(topicMembers.length ? topicMembers : people.map(p => ({ id: p.id, name: p.name })))}
          onClose={() => setTaskFor(null)} />
      )}
      {linkFor && (
        <LinkPickerModal current={(tp.byId(linkFor.id) || linkFor).link || null}
          onSave={l => saveLink(tp.byId(linkFor.id) || linkFor, l)} onClose={() => setLinkFor(null)} />
      )}
      {linkPanel && tp.byId(linkPanel)?.link && (
        <LinkPanel convKey={conv.key} topicId={linkPanel} link={tp.byId(linkPanel)!.link!}
          canEdit={!tp.byId(linkPanel)!.archivedAt}
          onEdit={() => { const t = tp.byId(linkPanel); if (t) setLinkFor(t) }} onClose={() => setLinkPanel(null)} />
      )}
    </div>
  )

  if (!topicsOn) return thread
  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      {/* 🗂️ «المواضيع» — عمودٌ جانبي على الشاشات الواسعة، وزرٌّ عائم + ورقة على الجوال */}
      <aside className="hidden w-[232px] shrink-0 border-e wa-divider wa-panel min-[1680px]:flex min-[1680px]:flex-col" aria-label={tr('waTopics.topics')}>
        {topicsList('min-h-0 flex-1')}
      </aside>
      {thread}
    </div>
  )
}

// ── 🫧 الفقاعة ───────────────────────────────────────────────────────────────
function Bubble(p: {
  m: WaMessage; mine: boolean; first: boolean; lastOfBlock: boolean; isGroup: boolean; compact?: boolean
  me: string; people: MentionPerson[]; receipt?: Receipt; flash: boolean; highlight: string
  menuOpen: boolean; menuUp: boolean; onCloseMenu: () => void; menuItems: MenuItem[]
  reactOpen: boolean; onReactOpen: () => void; onReact: (e: string) => void; onReactMore: () => void
  onActions: () => void; onReply: () => void; onJump: (id: string) => void; onRetry: () => void
  /** رسالةٌ لم تُحفظ بعد — لا ردّ عليها (كقائمتها) */
  pending?: boolean
  onVote: (optId: string) => void; onRx: () => void; onImage: (url: string) => void
  showOriginal: boolean; canSeeOriginal: boolean; onToggleOriginal: () => void
}) {
  const { t: tr } = useT()
  const { m, mine, first, isGroup, compact, me } = p
  const ai = m.fromId === AI_MEMBER_ID
  const dead = !!m.deletedAt
  const reactions = Object.entries(m.reactions || {}).filter(([, n]) => (n || []).length)
  const rxTotal = reactions.reduce((s, [, n]) => s + n.length, 0)
  // 📎 أكثر من مرفق ⇒ معرضٌ واحد؛ والمرفق الواحد (القديم والجديد) يُرسم كما كان حرفياً
  const many = dead ? [] : normalizeAttachments(m)
  const multi = many.length > 1
  const mediaOnly = !dead && !multi && !m.content && (m.fileKind === 'image' || m.fileKind === 'video') && !m.replyTo && !m.forwarded
  const showName = isGroup && !mine && first
  const starredByMe = (m.starredBy || []).includes(me)
  const press = useRef<ReturnType<typeof setTimeout> | null>(null)
  // ↩️ سحب الردّ كواتساب (`lib/swipeReply`): المحور يُحسم مرّةً، والفقاعة تتبع الإصبع
  const swipe = useRef<{ x: number; y: number; axis: SwipeAxis; off: number; armed: boolean; moved: boolean; pressed: boolean; noSwipe: boolean } | null>(null)
  const lastTap = useRef<Tap | null>(null)
  const lastTouchEnd = useRef(0)
  const [dx, setDx] = useState(0)
  const canReply = !dead && !p.pending
  const replyNow = (haptic: boolean) => {
    if (haptic) buzz(12)
    p.onReply()
  }

  const meta = (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap text-[0.6875rem] leading-none tabular-nums',
      mediaOnly ? 'text-white' : 'wa-meta')}>
      {starredByMe && <Star className="h-3 w-3 fill-current" />}
      {m.pinned && <Pin className="h-3 w-3 rotate-45" />}
      {m.editedAt && !dead && <span>{tr('waChat.edited')}</span>}
      {clockOf(m.createdAt)}
      {mine && p.receipt && (p.receipt === 'failed'
        ? <button onClick={p.onRetry} className="font-black text-red-500" title={tr('waChat.resend')}>!</button>
        : <Ticks status={p.receipt} className={mediaOnly && p.receipt !== 'read' ? 'text-white' : undefined} />)}
    </span>
  )

  const progress = swipeProgress(dx)
  const armed = swipeArmed(dx)

  return (
    <div className={cn('relative', first ? 'mt-2.5' : 'mt-0.5')}>
    {/* ↩️ أيقونة الردّ في الفراغ الذي تكشفه الفقاعة — خارج العنصر المُزاح فلا تتحرّك معه */}
    {dx !== 0 && (
      <span aria-hidden className={cn('pointer-events-none absolute top-1/2 z-0 grid h-8 w-8 place-items-center rounded-full',
        dx > 0 ? 'left-1' : 'right-1', armed ? 'bg-[#00a884] text-white' : 'bg-black/10 text-white wa-react-btn')}
        style={{ opacity: progress, transform: `translateY(-50%) scale(${0.5 + 0.5 * progress})` }}>
        <Reply className={cn('h-4 w-4', dx < 0 && '-scale-x-100')} />
      </span>
    )}
    <div className={cn('group/msg relative flex items-start gap-1.5', mine ? 'justify-end' : 'justify-start')}
      // التمرير الرأسيّ والتكبير بإصبعين للمتصفّح؛ الأفقيّ لنا (فلا نحتاج preventDefault)
      style={{
        touchAction: 'pan-y pinch-zoom',
        transform: dx ? `translateX(${dx}px)` : undefined,
        transition: dx || prefersReducedMotion() ? 'none' : 'transform .28s cubic-bezier(.2,.9,.3,1.25)',
      }}
      onTouchStart={e => {
        if (e.touches.length > 1) { swipe.current = null; if (press.current) { clearTimeout(press.current); press.current = null } return }
        const t = e.touches[0]
        const target = e.target as Element | null
        swipe.current = {
          x: t.clientX, y: t.clientY, axis: null, off: 0, armed: false, moved: false, pressed: false,
          noSwipe: !canReply || !!target?.closest?.(NO_SWIPE_SELECTOR),
        }
        press.current = setTimeout(() => {
          press.current = null
          if (swipe.current) swipe.current.pressed = true
          p.onActions()
        }, 500)
      }}
      onTouchMove={e => {
        const s = swipe.current, t = e.touches[0]
        if (!s || !t) return
        const mx = t.clientX - s.x, my = t.clientY - s.y
        if (Math.abs(mx) > TAP_MOVE_SLOP || Math.abs(my) > TAP_MOVE_SLOP) s.moved = true
        if (press.current && (Math.abs(mx) > 8 || Math.abs(my) > 8)) { clearTimeout(press.current); press.current = null }
        if (!s.axis) s.axis = lockAxis(mx, my)
        // رأسيٌّ = تمريرٌ عادي؛ لا نلمس الفقاعة حتى يُرفع الإصبع
        if (s.axis !== 'x' || s.noSwipe || s.pressed) return
        s.off = swipeOffset(mx)
        const nowArmed = swipeArmed(s.off)
        if (nowArmed && !s.armed) buzz(10) // 📳 نقرة الاهتزاز لحظة العبور كواتساب
        s.armed = nowArmed
        setDx(s.off)
      }}
      onTouchCancel={() => {
        if (press.current) { clearTimeout(press.current); press.current = null }
        swipe.current = null; setDx(0)
      }}
      onTouchEnd={e => {
        if (press.current) { clearTimeout(press.current); press.current = null }
        const s = swipe.current
        swipe.current = null
        setDx(0)
        lastTouchEnd.current = Date.now()
        if (!s) return
        if (s.axis === 'x' && s.armed) { lastTap.current = null; replyNow(false); return }
        // 👆👆 نقرتان على الفقاعة = ردّ (اللمس يُحسب يدوياً)
        if (s.moved || s.pressed || !canReply) { lastTap.current = null; return }
        const target = e.target as Element | null
        if (target?.closest?.(NO_REPLY_TAP_SELECTOR)) { lastTap.current = null; return }
        const tap: Tap = { t: Date.now(), x: s.x, y: s.y }
        if (isDoubleTap(lastTap.current, tap)) { lastTap.current = null; replyNow(true) }
        else lastTap.current = tap
      }}
      // 🖱️ نقرتان بالفأرة = ردّ (اللمس عولج أعلاه، فنتجاهل dblclick المحاكى بعده)
      onDoubleClick={e => {
        if (!canReply || Date.now() - lastTouchEnd.current < 800) return
        if ((e.target as Element | null)?.closest?.(NO_REPLY_TAP_SELECTOR)) return
        // النقرتان تحدّدان كلمةً عَرَضاً — نُلغيها (التحديد بالسحب يبقى كما هو)
        try { window.getSelection()?.removeAllRanges() } catch { /* لا تحديد */ }
        replyNow(false)
      }}
      onContextMenu={e => { e.preventDefault(); p.onActions() }}>
      {/* صورة المرسل في الجروب — أول الكتلة */}
      {isGroup && !mine && !compact && (
        <div className="w-8 shrink-0">
          {first && (ai
            ? <span className="grid h-8 w-8 place-items-center rounded-full bg-violet-100 text-violet-600"><Bot className="h-4 w-4" /></span>
            : <EmpAvatar id={m.fromId} name={m.fromName} size={32} />)}
        </div>
      )}
      {/* 😊 زر التفاعل خارج الفقاعة عند المرور — كواتساب ويب */}
      {mine && !dead && (
        <ReactHover open={p.reactOpen} onOpen={p.onReactOpen} onPick={p.onReact} onMore={p.onReactMore} side="left" />
      )}
      <div className={cn('flex min-w-0 flex-col', compact ? 'max-w-[85%]' : 'max-w-[min(78%,640px)]', mine ? 'items-end' : 'items-start', reactions.length && 'mb-3.5')}>
        <div className={cn('relative min-w-[84px] rounded-lg text-[0.8875rem] leading-[19px] shadow-[0_1px_.5px_rgba(11,20,26,.13)] transition-colors',
          mediaOnly ? 'p-1' : 'px-2 pb-1.5 pt-1.5',
          mine ? 'wa-bubble-out' : ai ? 'bg-violet-50 ring-1 ring-violet-100' : 'wa-bubble-in',
          first && (mine ? 'wa-tail-left rounded-se-none' : 'wa-tail-right rounded-ss-none'),
          p.flash && 'wa-flash')}>
          {/* ⌄ قائمة الرسالة عند المرور */}
          <button type="button" aria-label={tr('waChat.messageOptions')} onClick={e => { e.stopPropagation(); p.onActions() }}
            className={cn('absolute top-0.5 z-[1] hidden h-6 w-6 place-items-center rounded-full opacity-0 transition-opacity md:grid md:group-hover/msg:opacity-100',
              // اليسار دائماً: النصّ العربي يبدأ يميناً فكان السهم يغطّي أول حرف في الرسالة الواردة
              'end-0.5', mediaOnly ? 'bg-black/30 text-white' : 'wa-bubble-fade wa-muted', p.menuOpen && 'opacity-100')}>
            <ChevronDown className="h-5 w-5" />
          </button>
          {p.menuOpen && p.menuItems.length > 0 && (
            <DropMenu items={p.menuItems} onClose={p.onCloseMenu} className={cn(p.menuUp ? 'bottom-7' : 'top-7', mine ? 'end-0' : 'start-0')} />
          )}

          {m.forwarded && !dead && (
            <p className="mb-0.5 flex items-center gap-1 text-[0.75rem] italic wa-muted"><Forward className="h-3.5 w-3.5" /> {tr('waChat.forwarded')}</p>
          )}
          {showName && (ai
            ? <p className="mb-0.5 flex items-center gap-1 text-[0.78125rem] font-bold text-violet-600">{showNameNow(m.fromName)}<span className="rounded-full bg-violet-100 px-1.5 text-[0.5625rem] font-black text-violet-700">AI</span></p>
            : <EmpHoverWrap id={m.fromId} name={m.fromName}><Link href={`/team/${m.fromId}`} className="mb-0.5 block text-[0.8rem] font-bold hover:underline" style={{ color: nameColorOf(m.fromId || m.fromName) }}>{showNameNow(m.fromName)}</Link></EmpHoverWrap>)}

          {m.replyTo && !dead && (
            <button type="button" onClick={() => p.onJump(m.replyTo!.id)}
              className="mb-1 flex w-full min-w-0 overflow-hidden rounded-md bg-black/5 text-start wa-quote">
              <span className="w-1 shrink-0" style={{ background: nameColorOf(m.replyTo.fromId) }} />
              <span className="min-w-0 flex-1 px-2 py-1">
                <span className="block text-[0.78125rem] font-bold" style={{ color: nameColorOf(m.replyTo.fromId) }}>
                  {m.replyTo.fromId === me ? tr('waChat.you') : m.replyTo.fromName}
                </span>
                <span className="line-clamp-2 block text-[0.8rem] wa-muted">{m.replyTo.preview}</span>
              </span>
              {m.replyTo.fileUrl ? <img src={m.replyTo.fileUrl} alt="" className="h-14 w-14 shrink-0 object-cover" />
                : <QuoteKindTile kind={m.replyTo.fileKind} />}
            </button>
          )}

          {dead ? (
            <p className="flex items-center gap-1.5 pe-16 text-[0.84375rem] italic wa-muted">
              <span aria-hidden>🚫</span>
              {m.deletedBy && m.deletedBy !== m.fromId ? tr('waChat.deletedBy', { v1: m.deletedByName || tr('waChat.aModerator') }) : mine ? tr('waChat.youDeletedThisMessage') : tr('waChat.thisMessageWasDeleted')}
              {p.canSeeOriginal && m.deletedOriginal && (
                <button onClick={p.onToggleOriginal} className="not-italic text-[0.6875rem] font-bold text-[#027eb5] hover:underline">
                  {p.showOriginal ? tr('waChat.hide') : tr('waChat.showOriginal')}
                </button>
              )}
            </p>
          ) : null}
          {dead && p.showOriginal && m.deletedOriginal && (
            <p className="mt-1 whitespace-pre-wrap rounded bg-black/5 px-2 py-1 text-[0.78125rem] wa-muted">
              {m.deletedOriginal.content || m.deletedOriginal.fileName || tr('waChat.attachment')}
            </p>
          )}

          {!dead && multi && (
            <AttachmentGallery items={many} compact={compact} className="mb-1"
              renderAudio={a => <VoiceNote url={a.url} fromId={m.fromId} fromName={m.fromName} mine={mine} compact={compact} />} />
          )}
          {!dead && !multi && m.fileUrl && <Attachment m={m} mine={mine} compact={compact} onImage={p.onImage} />}
          {!dead && m.poll && <PollView poll={m.poll} me={me} onVote={p.onVote} />}
          {!dead && m.contact && <ContactCard contact={m.contact} me={me} />}
          {!dead && m.content && !m.fileUrl && firstLink(m.content) && <LinkPreview text={m.content} />}

          {!dead && m.content ? (
            <div className="relative">
              <ReadMoreText text={m.content} people={p.people} highlight={p.highlight}
                className="wa-text text-[0.8875rem] leading-[19px]" />
              {/* مسافةٌ تحجز مكان الوقت في آخر سطر ثم الوقت فوقها — كواتساب */}
              <span className="float-end -mb-1 ms-2 mt-1 translate-y-0.5">{meta}</span>
              <span className="clear-both block" />
            </div>
          ) : mediaOnly ? (
            <span className="absolute bottom-2 end-2 rounded-full bg-black/30 px-1.5 py-0.5">{meta}</span>
          ) : (
            <div className="-mb-0.5 mt-0.5 flex justify-end">{meta}</div>
          )}
        </div>
        {reactions.length > 0 && (
          <button type="button" onClick={p.onRx}
            className={cn('-mt-2.5 z-[1] flex items-center gap-0.5 rounded-full border border-white bg-white px-1.5 py-0.5 text-[0.8125rem] shadow-sm wa-rx', mine ? 'me-2' : 'ms-2')}>
            {reactions.slice(0, 3).map(([e]) => <span key={e}>{e}</span>)}
            {rxTotal > 1 && <span className="px-0.5 text-[0.6875rem] wa-muted">{rxTotal}</span>}
          </button>
        )}
      </div>
      {!mine && !dead && (
        <ReactHover open={p.reactOpen} onOpen={p.onReactOpen} onPick={p.onReact} onMore={p.onReactMore} side="right" />
      )}
    </div>
    </div>
  )
}

/** مربّع نوع المرفق في الاقتباس حين لا صورة مصغّرة (فيديو · صوت · ملف) — كواتساب */
function QuoteKindTile({ kind }: { kind?: WaFileKind }) {
  if (!kind || kind === 'image') return null
  const Icon = kind === 'video' ? Video : kind === 'audio' ? Mic : FileText
  return (
    <span aria-hidden className="grid w-12 shrink-0 place-items-center bg-black/5 wa-muted">
      <Icon className="h-5 w-5" />
    </span>
  )
}

function ReactHover({ open, onOpen, onPick, onMore, side }: {
  open: boolean; onOpen: () => void; onPick: (e: string) => void; onMore: () => void; side: 'left' | 'right'
}) {
  const { t: tr } = useT()
  return (
    <div className={cn('relative hidden self-center md:block', !open && 'opacity-0 transition-opacity group-hover/msg:opacity-100')}>
      <button type="button" onClick={onOpen} aria-label={tr('waChat.react')}
        className="grid h-7 w-7 place-items-center rounded-full bg-black/10 text-white hover:bg-black/20 wa-react-btn">
        <Smile className="h-4 w-4" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={onOpen} />
          <div className={cn('absolute bottom-9 z-40 flex items-center gap-0.5 rounded-full bg-white p-1 shadow-xl ring-1 ring-black/5 animate-pop',
            side === 'left' ? 'end-0' : 'start-0')}>
            {QUICK_REACTIONS.map(e => (
              <button key={e} type="button" onClick={() => onPick(e)}
                className="grid h-9 w-9 place-items-center rounded-full text-[1.375rem] transition-transform hover:scale-125">{e}</button>
            ))}
            <button type="button" onClick={onMore} aria-label={tr('waChat.more')} className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-slate-500"><Plus className="h-4 w-4" /></button>
          </div>
        </>
      )}
    </div>
  )
}

// ── 📎 المرفق ─────────────────────────────────────────────────────────────────
function Attachment({ m, mine, compact, onImage }: { m: WaMessage; mine: boolean; compact?: boolean; onImage: (u: string) => void }) {
  const url = m.fileUrl!
  const name = m.fileName || ''
  const kind = m.fileKind
    || (/^data:image|(\.(png|jpe?g|gif|webp|avif)(\?|$))/i.test(name || url) ? 'image' : '')
    || (/^data:video|(\.(mp4|mov|webm|m4v)(\?|$))/i.test(name || url) ? 'video' : '')
    || (/^data:audio|(\.(mp3|wav|m4a|ogg)(\?|$))/i.test(name || url) ? 'audio' : '')
    || 'file'
  if (kind === 'image') {
    return (
      <button type="button" onClick={() => onImage(url)} className="block overflow-hidden rounded-md">
        <img src={m.thumbUrl || url} alt="" loading="lazy" decoding="async" className={cn('block w-full object-cover', compact ? 'max-h-52 max-w-[230px]' : 'max-h-80 max-w-[330px]')} />
      </button>
    )
  }
  // 🎬 كسلاك: الغلاف يظهر فوراً، والفيديو يُبثّ عند الضغط (`preload="metadata"` + Range) — لا تنزيلٌ مسبق
  if (kind === 'video') return <video src={m.posterUrl ? url : firstFrameSrc(url)} poster={m.posterUrl} controls playsInline preload="metadata" className={cn('block rounded-md bg-black', compact ? 'max-h-52 max-w-[230px]' : 'max-h-80 max-w-[360px]')} />
  if (kind === 'audio') return <VoiceNote url={url} fromId={m.fromId} fromName={m.fromName} mine={mine} compact={compact} durationSec={m.durationSec} />
  return <DocAttachment url={url} name={name} />
}

/**
 * 📄 مستند في الفقاعة. القابل للعرض (HTML · PDF · صورة بلا نوع) يُفتح بالضغط في
 * الكارد الكبير `FileViewer` — كان رابطاً لملف التخزين فيظهر HTML **كوداً خاماً**.
 * زرّ التنزيل منفصل ويُنزّل فعلاً (`?download=`) لا يفتح نصاً.
 */
function DocAttachment({ url, name }: { url: string; name: string }) {
  const { t: tr } = useT()
  const [view, setView] = useState(false)
  const ext = (name.split('.').pop() || '').slice(0, 4).toUpperCase()
  const viewable = isInlineViewable(url, name)
  const html = isHtmlAttachment(url, name)
  const body = (
    <>
      <span className="relative grid h-10 w-8 shrink-0 place-items-center rounded bg-[#e9edef] text-[0.5625rem] font-black text-[#54656f] wa-doc-icon">
        <FileText className="h-5 w-5 text-[#7f66ff] dark:text-[#a594ff]" />
      </span>
      <span className="min-w-0 flex-1 text-start">
        <span className="block truncate text-[0.84375rem] wa-text">{name || tr('waChat.document')}</span>
        <span className="block text-[0.6875rem] wa-muted">{ext || tr('waChat.file')}{html ? tr('waChat.tapToPreview') : ''}</span>
      </span>
    </>
  )
  return (
    <div className="mb-1 flex min-w-[220px] items-center gap-1 rounded-md bg-black/5 p-1.5 wa-quote">
      {viewable ? (
        <button type="button" onClick={() => setView(true)} title={tr('waChat.preview')}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded p-1 hover:bg-black/5">{body}</button>
      ) : (
        <a href={downloadUrlFor(url, name)} download={name} className="flex min-w-0 flex-1 items-center gap-2.5 rounded p-1 hover:bg-black/5">{body}</a>
      )}
      {viewable && (
        <button type="button" onClick={() => setView(true)} title={tr('waChat.preview')} aria-label={tr('waChat.preview')}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full wa-muted hover:bg-black/5"><Eye className="h-4 w-4" /></button>
      )}
      <a href={downloadUrlFor(url, name)} download={name} title={tr('waChat.download')} aria-label={tr('waChat.download')}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full wa-muted hover:bg-black/5"><Download className="h-5 w-5" /></a>
      {view && <FileViewer url={url} name={name || tr('waChat.file')} onClose={() => setView(false)} />}
    </div>
  )
}

// ── 📊 الاستطلاع ─────────────────────────────────────────────────────────────
function PollView({ poll, me, onVote }: { poll: NonNullable<WaMessage['poll']>; me: string; onVote: (id: string) => void }) {
  const { t: tr } = useT()
  const total = new Set(poll.options.flatMap(o => o.votes)).size
  const max = Math.max(1, ...poll.options.map(o => o.votes.length))
  return (
    <div className="min-w-[240px] pb-1">
      <p className="mb-0.5 text-[0.90625rem] font-bold wa-text">{poll.question}</p>
      <p className="mb-2 text-[0.75rem] wa-muted">{poll.multi ? tr('waChat.chooseOneOrMore') : tr('waChat.chooseOneOption')}</p>
      <div className="space-y-2">
        {poll.options.map(o => {
          const mine = o.votes.includes(me)
          return (
            <button key={o.id} type="button" onClick={() => onVote(o.id)} className="block w-full text-start">
              <span className="flex items-center gap-2">
                <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-full border-2', mine ? 'border-[#00a884] bg-[#00a884] text-white' : 'border-slate-400')}>
                  {mine && <Check className="h-3 w-3" />}
                </span>
                <span className="min-w-0 flex-1 text-[0.875rem] wa-text">{o.text}</span>
                <span className="text-[0.75rem] wa-muted">{o.votes.length}</span>
              </span>
              <span className="ms-7 mt-1 block h-1.5 overflow-hidden rounded-full bg-black/10">
                <span className="block h-full rounded-full bg-[#00a884] transition-all" style={{ width: `${(o.votes.length / max) * 100}%` }} />
              </span>
            </button>
          )
        })}
      </div>
      <p className="mt-2 border-t border-black/10 pt-1.5 text-center text-[0.75rem] wa-muted">{total} {total === 1 ? tr('waChat.voter') : tr('waChat.voters')}</p>
    </div>
  )
}

function PollComposer({ onClose, onSend }: { onClose: () => void; onSend: (p: NonNullable<WaMessage['poll']>) => void }) {
  const { t: tr } = useT()
  const [question, setQuestion] = useState('')
  const [opts, setOpts] = useState<string[]>(['', ''])
  const [multi, setMulti] = useState(false)
  const clean = opts.map(o => o.trim()).filter(Boolean)
  const ok = question.trim() && clean.length >= 2
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40" />
      <div className="relative w-full max-w-md rounded-xl bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
          <button onClick={onClose} aria-label={tr('waChat.close')} className="text-slate-500"><X className="h-5 w-5" /></button>
          <p className="text-[1rem] font-bold text-slate-800">{tr('waChat.createPoll')}</p>
        </div>
        <div className="max-h-[60vh] space-y-3 overflow-y-auto p-4">
          <label className="block text-[0.8125rem] font-bold text-[#00a884]">{tr('waChat.question')}</label>
          <input autoFocus value={question} onChange={e => setQuestion(e.target.value)} placeholder={tr('waChat.askAQuestion')}
            className="w-full border-b-2 border-[#00a884] bg-transparent py-1.5 text-[0.9375rem] outline-none" />
          <label className="block pt-2 text-[0.8125rem] font-bold text-[#00a884]">{tr('waChat.options')}</label>
          {opts.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <input value={o} placeholder={tr('waChat.addOption')}
                onChange={e => {
                  const next = [...opts]; next[i] = e.target.value
                  if (i === opts.length - 1 && e.target.value && opts.length < 12) next.push('')
                  setOpts(next)
                }}
                className="min-w-0 flex-1 border-b border-slate-200 bg-transparent py-1.5 text-[0.875rem] outline-none focus:border-[#00a884]" />
              {opts.length > 2 && o && (
                <button onClick={() => setOpts(opts.filter((_, j) => j !== i))} aria-label={tr('waChat.remove')} className="text-slate-400"><X className="h-4 w-4" /></button>
              )}
            </div>
          ))}
          <label className="flex items-center justify-between pt-2 text-[0.875rem] text-slate-700">
            {tr('waChat.allowMultipleAnswers')}
            <input type="checkbox" checked={multi} onChange={e => setMulti(e.target.checked)} className="h-4 w-4 accent-[#00a884]" />
          </label>
        </div>
        <div className="flex justify-end border-t border-slate-100 p-3">
          <button disabled={!ok} onClick={() => onSend({
            question: question.trim(), multi,
            options: clean.map((text, i) => ({ id: `o${i + 1}`, text, votes: [] })),
          })} className="grid h-12 w-12 place-items-center rounded-full bg-[#00a884] text-white shadow-md disabled:opacity-40" aria-label={tr('waChat.send')}>
            <Send className="h-5 w-5 -scale-x-100" />
          </button>
        </div>
      </div>
    </div>
  )
}

// ── 👤 جهة الاتصال ───────────────────────────────────────────────────────────
function ContactCard({ contact, me }: { contact: { id: string; name: string }; me: string }) {
  const { t: tr } = useT()
  return (
    <div className="mb-1 min-w-[220px] overflow-hidden rounded-md">
      <div className="flex items-center gap-2.5 py-1.5">
        <EmpAvatar id={contact.id} name={contact.name} size={44} link={false} />
        <span className="min-w-0 flex-1 truncate text-[0.9375rem] font-bold wa-text">{contact.name}</span>
      </div>
      <div className="flex border-t border-black/10 text-[0.84375rem] font-bold text-[#027eb5]">
        {contact.id !== me && (
          <Link href={`/chats?chat=${encodeURIComponent(dmKeyOf(me, contact.id))}`} className="flex-1 py-2 text-center hover:bg-black/5">{tr('waChat.message')}</Link>
        )}
        <Link href={`/team/${contact.id}`} className="flex-1 py-2 text-center hover:bg-black/5">{tr('waChat.viewProfile')}</Link>
      </div>
    </div>
  )
}

function ContactPicker({ people, onPick, onClose }: { people: MentionPerson[]; onPick: (p: MentionPerson) => void; onClose: () => void }) {
  const { t: tr } = useT()
  const [q, setQ] = useState('')
  const list = people.filter(p => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40" />
      <div className="relative flex max-h-[80vh] w-full max-w-md flex-col rounded-xl bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
          <button onClick={onClose} aria-label={tr('waChat.close')} className="text-slate-500"><X className="h-5 w-5" /></button>
          <p className="text-[1rem] font-bold text-slate-800">{tr('waChat.shareContact')}</p>
        </div>
        <div className="p-3"><input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={tr('waChat.searchForAColleague')} className="w-full rounded-lg bg-slate-100 px-3 py-2 text-[0.875rem] outline-none" /></div>
        <div className="min-h-0 flex-1 overflow-y-auto pb-2">
          {list.map(p => (
            <button key={p.id} onClick={() => onPick(p)} className="flex w-full items-center gap-3 px-4 py-2 text-start hover:bg-slate-100">
              <EmpAvatar id={p.id} name={p.name} size={40} link={false} hoverActions={false} />
              <span className="text-[0.9375rem] text-slate-800">{showPersonNow(p)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// ── ↪️ إعادة التوجيه ─────────────────────────────────────────────────────────
function ForwardModal({ msg, targets, onSend, onClose }: {
  msg: WaMessage; targets: WaConv[]; onSend: (keys: string[]) => void | Promise<void>; onClose: () => void
}) {
  const { t: tr } = useT()
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const list = targets.filter(t => !q.trim() || t.title.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 80)
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40" />
      <div className="relative flex max-h-[85vh] w-full max-w-md flex-col rounded-xl bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 bg-[#00a884] px-4 py-3 text-white">
          <button onClick={onClose} aria-label={tr('waChat.close')}><X className="h-5 w-5" /></button>
          <p className="text-[1rem] font-bold">{tr('waChat.forwardMessageTo')}</p>
        </div>
        <div className="border-b border-slate-100 p-3">
          <p className="mb-2 truncate rounded bg-slate-50 px-2 py-1 text-[0.75rem] text-slate-500">{previewOf(msg)}</p>
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={tr('waChat.search')} className="w-full rounded-lg bg-slate-100 px-3 py-2 text-[0.875rem] outline-none" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto py-1">
          {list.map(t => {
            const on = picked.includes(t.key)
            return (
              <button key={t.key} onClick={() => setPicked(on ? picked.filter(k => k !== t.key) : picked.length >= 5 ? picked : [...picked, t.key])}
                className="flex w-full items-center gap-3 px-4 py-2 text-start hover:bg-slate-50">
                <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded border-2', on ? 'border-[#00a884] bg-[#00a884] text-white' : 'border-slate-300')}>
                  {on && <Check className="h-3.5 w-3.5" />}
                </span>
                <ConvAvatar conv={t} size={40} />
                <span className="min-w-0 flex-1 truncate text-[0.9375rem] text-slate-800">{t.title}</span>
              </button>
            )
          })}
        </div>
        {picked.length > 0 && (
          <div className="flex items-center gap-3 border-t border-slate-100 bg-slate-50 px-4 py-2.5">
            <span className="min-w-0 flex-1 truncate text-[0.8125rem] text-slate-600">
              {picked.map(k => targets.find(t => t.key === k)?.title).filter(Boolean).join(tr('waChat.x2'))}
            </span>
            <button disabled={busy} onClick={async () => { setBusy(true); await onSend(picked); setBusy(false) }}
              className="grid h-11 w-11 place-items-center rounded-full bg-[#00a884] text-white shadow-md disabled:opacity-50" aria-label={tr('waChat.send')}>
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5 -scale-x-100" />}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// ── ℹ️ معلومات الرسالة ───────────────────────────────────────────────────────
function MessageInfo({ m, participants, reads, me, people, onClose }: {
  m: WaMessage; participants: string[]; reads: Record<string, string>; me: string; people: MentionPerson[]; onClose: () => void
}) {
  const { t: tr } = useT()
  const nameOf = (id: string) => people.find(p => p.id === id)?.name || id
  const readers = Object.entries(reads).filter(([u, at]) => u !== me && at >= m.createdAt)
    .sort((a, b) => a[1].localeCompare(b[1]))
  const readerSet = new Set(readers.map(([u]) => u))
  const waiting = participants.filter(u => u !== me && !readerSet.has(u))
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40" />
      <div className="relative flex max-h-[80vh] w-full max-w-md flex-col rounded-xl bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
          <button onClick={onClose} aria-label={tr('waChat.close')} className="text-slate-500"><X className="h-5 w-5" /></button>
          <p className="text-[1rem] font-bold text-slate-800">{tr('waChat.messageInfo')}</p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <p className="mb-4 rounded-lg bg-[#d9fdd3] px-3 py-2 text-[0.875rem] text-slate-800">{previewOf(m)}</p>
          <p className="mb-2 flex items-center gap-2 text-[0.8125rem] font-bold text-slate-600"><Ticks status="read" /> {tr('waChat.readBy', { length: readers.length })}</p>
          {readers.map(([u, at]) => (
            <div key={u} className="flex items-center gap-3 py-1.5">
              <EmpAvatar id={u} name={nameOf(u)} size={36} link={false} />
              <span className="min-w-0 flex-1 truncate text-[0.875rem] text-slate-800">{showNameNow(nameOf(u))}</span>
              <span className="text-[0.75rem] text-slate-400">{dayLabel(at)} {clockOf(at)}</span>
            </div>
          ))}
          {!readers.length && <p className="py-2 text-[0.8125rem] text-slate-400">{tr('waChat.noOneHasRead')}</p>}
          {waiting.length > 0 && (
            <>
              <p className="mb-2 mt-4 flex items-center gap-2 text-[0.8125rem] font-bold text-slate-600"><Ticks status="sent" /> {tr('waChat.notReadYet', { length: waiting.length })}</p>
              {waiting.slice(0, 60).map(u => (
                <div key={u} className="flex items-center gap-3 py-1.5">
                  <EmpAvatar id={u} name={nameOf(u)} size={36} link={false} />
                  <span className="min-w-0 flex-1 truncate text-[0.875rem] text-slate-600">{showNameNow(nameOf(u))}</span>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// ── 📱 قائمة الأفعال على الجوال (ضغطة مطوّلة) ───────────────────────────────
function ActionSheet({ m, items, onClose, onReact, onMore }: {
  m: WaMessage; items: MenuItem[]; onClose: () => void; onReact: (e: string) => void; onMore: () => void
}) {
  const { t: tr } = useT()
  return (
    <div className="fixed inset-0 z-[90] flex flex-col justify-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40" />
      <div className="relative px-3 pb-[max(env(safe-area-inset-bottom),12px)]" onClick={e => e.stopPropagation()}>
        {!m.deletedAt && (
          <div className="mx-auto mb-2 flex w-fit items-center gap-1 rounded-full bg-white p-1.5 shadow-xl animate-pop">
            {QUICK_REACTIONS.map(e => (
              <button key={e} onClick={() => onReact(e)} className="grid h-10 w-10 place-items-center rounded-full text-[1.625rem] active:scale-90">{e}</button>
            ))}
            <button onClick={onMore} aria-label={tr('waChat.more')} className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-slate-500"><Plus className="h-5 w-5" /></button>
          </div>
        )}
        <div className="overflow-hidden rounded-2xl bg-white shadow-2xl">
          <p className="truncate border-b border-slate-100 px-4 py-2.5 text-[0.8125rem] text-slate-500">{previewOf(m)}</p>
          {items.filter(i => !i.hidden).map(i => (
            <button key={i.label} onClick={() => { onClose(); i.onClick() }}
              className={cn('flex w-full items-center gap-4 px-5 py-3 text-start text-[0.9375rem] active:bg-slate-100', i.danger ? 'text-red-600' : 'text-slate-800')}>
              <span className="opacity-70">{i.icon}</span>{i.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
