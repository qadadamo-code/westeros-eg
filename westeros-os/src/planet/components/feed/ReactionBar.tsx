'use client'
// 👍 زرّ الإعجاب على نمط فيسبوك — ضغطة سريعة تُعجب، وضغطة مطوّلة تفتح التفاعلات.
//
// لماذا لا نطبع الرموز السبعة دائماً: صفٌّ من الإيموجي تحت كل منشور يجعل الفيد
// ضجيجاً بصرياً، ويدفع الناس للضغط عشوائياً. فيسبوك حلّها بأن **الفعل الشائع
// (إعجاب) بضغطة، والنادر (اختيار تفاعل) بضغطة مطوّلة** — فتبقى الواجهة هادئة
// والخيارات كاملة.
//
// تفاصيل تصنع الفرق:
// • الضغط المطوّل ٣٥٠ms — أقصر منها يفتح اللوحة بالخطأ أثناء التمرير.
// • فتح اللوحة **يلغي** الضغطة، فلا تُسجَّل إعجاباً عند رفع الإصبع.
// • على اللابتوب: المرور بالفأرة يفتحها كفيسبوك تماماً.
import { useEffect, useRef, useState } from 'react'
import { cn } from '@planet/utils/cn'
import { useT, tNow } from '@planet/i18n/client'
import '@planet/i18n/parts/comms.ar.feed'

export interface FeedReaction { em: string; label: string; cls: string }

/** التفاعلات السبعة بترتيب فيسبوك — الإعجاب أولاً لأنه الافتراضي */
export const FEED_REACTIONS: FeedReaction[] = [
  { em: '👍', get label() { return tNow('cmReactionBar.like') }, cls: 'text-blue-600' },
  { em: '❤️', get label() { return tNow('cmReactionBar.love') }, cls: 'text-red-500' },
  { em: '🥰', get label() { return tNow('cmReactionBar.care') }, cls: 'text-amber-500' },
  { em: '😆', get label() { return tNow('cmReactionBar.haha') }, cls: 'text-amber-500' },
  { em: '😮', get label() { return tNow('cmReactionBar.wow') }, cls: 'text-amber-500' },
  { em: '😢', get label() { return tNow('cmReactionBar.sad') }, cls: 'text-amber-500' },
  { em: '😡', get label() { return tNow('cmReactionBar.angry') }, cls: 'text-orange-600' },
]

export const reactionOf = (em: string) => FEED_REACTIONS.find(r => r.em === em)

const HOLD_MS = 350

export function ReactionButton({ myReaction, onPick, className }: {
  /** الرمز الذي اخترتُه سابقاً — فارغ يعني لم أتفاعل */
  myReaction?: string
  onPick: (em: string) => void
  className?: string
}) {
  const { t: tr } = useT()
  const [open, setOpen] = useState(false)
  const holdRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const openedByHold = useRef(false)
  const boxRef = useRef<HTMLDivElement>(null)

  const clearHold = () => { if (holdRef.current) { clearTimeout(holdRef.current); holdRef.current = null } }

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false) }
    // التمرير يُغلق اللوحة — إبقاؤها معلّقة فوق منشور آخر أسوأ من إغلاقها
    const onScroll = () => setOpen(false)
    document.addEventListener('pointerdown', away)
    window.addEventListener('scroll', onScroll, true)
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('scroll', onScroll, true) }
  }, [open])

  useEffect(() => () => clearHold(), [])

  const mine = myReaction ? reactionOf(myReaction) : undefined

  return (
    <div ref={boxRef} className="relative flex-1"
      onMouseEnter={() => { if (window.matchMedia('(hover: hover)').matches) setOpen(true) }}
      onMouseLeave={() => { if (window.matchMedia('(hover: hover)').matches) setOpen(false) }}>

      {/* لوحة التفاعلات — تطفو فوق الزرّ كفيسبوك.
          🔴 `mb-2` (هامش) كانت تترك فجوة ٨px بين اللوحة والزرّ **خارج** صندوقَي
          العنصرين معاً — فأيّ حركة فأرة عبر تلك الفجوة (نحو اللوحة تحديداً، كما
          وصف المستخدم) تُخرج المؤشر من صندوق الحاوية (`boxRef`) قبل أن يدخل صندوق
          اللوحة، فيُطلَق `onMouseLeave` وتُغلَق اللوحة قبل أن تصل إليها. `pb-2`
          بدل `mb-2` يضع نفس الفجوة **داخل** صندوق هذا العنصر (padding لا margin) —
          فتبقى ضمن منطقة الاستماع للفأرة، بلا أي فرقٍ بصري */}
      {open && (
        <div className="absolute bottom-full right-1/2 z-30 translate-x-1/2 pb-2 animate-pop">
          <div className="flex items-center gap-0.5 rounded-full border border-slate-200 bg-white p-1.5 shadow-[0_6px_24px_rgba(15,23,42,.18)]">
            {FEED_REACTIONS.map(r => (
              <button key={r.em} title={r.label}
                onClick={e => { e.stopPropagation(); onPick(r.em); setOpen(false) }}
                className="group grid h-9 w-9 place-items-center rounded-full text-[1.625rem] leading-none transition-transform hover:-translate-y-1.5 hover:scale-125">
                <span>{r.em}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <button
        onPointerDown={() => {
          openedByHold.current = false
          clearHold()
          holdRef.current = setTimeout(() => { openedByHold.current = true; setOpen(true) }, HOLD_MS)
        }}
        onPointerUp={clearHold}
        onPointerLeave={clearHold}
        onPointerCancel={clearHold}
        onContextMenu={e => e.preventDefault()}
        onClick={() => {
          // فُتحت اللوحة بالضغط المطوّل ⇒ الرفع ليس إعجاباً
          if (openedByHold.current) { openedByHold.current = false; return }
          onPick(myReaction || '👍')
        }}
        // 🔴 بلا هذا كان المتصفح (خصوصاً iOS) يقرأ أي اهتزاز إصبعٍ طفيف أثناء
        // الضغط المطوّل بادئ تمرير/سحب فيُلغي تتابع اللمس (`pointercancel`) قبل
        // اكتمال ٣٥٠ms — فتُمسَح المؤقّت واللوحة لا تُفتَح أبداً، ويُقرأ اللمس
        // ضغطةً عادية فقط. `touch-action:none` يمنع المتصفح من انتزاع اللمس
        style={{ touchAction: 'none' }}
        className={cn('flex w-full select-none items-center justify-center gap-1.5 rounded-md py-2 text-[0.875rem] font-bold transition-colors hover:bg-slate-100',
          mine ? mine.cls : 'text-slate-500', className)}>
        {mine ? <span className="text-[1.0625rem] leading-none">{mine.em}</span> : <ThumbIcon />}
        {mine ? mine.label : tr('cmReactionBar.like')}
      </button>
    </div>
  )
}

function ThumbIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M7 22V11l5-9a2.5 2.5 0 0 1 2.5 3l-1 5H20a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 18.8 22H7z" />
      <rect x="2" y="11" width="5" height="11" rx="1" />
    </svg>
  )
}

/** ملخّص التفاعلات كفيسبوك: أعلى ثلاثة رموز متراكبة ثم العدد */
export function ReactionSummary({ reactions, onOpen }: {
  reactions: Record<string, string[]>
  onOpen: () => void
}) {
  const entries = Object.entries(reactions || {}).filter(([, names]) => (names || []).length > 0)
  const total = entries.reduce((s, [, names]) => s + names.length, 0)
  if (!total) return null
  const top = entries.sort((a, b) => b[1].length - a[1].length).slice(0, 3)
  return (
    <button onClick={onOpen} className="flex items-center gap-1 text-[0.8125rem] text-slate-500 hover:underline">
      <span className="flex -space-x-1.5">
        {top.map(([em]) => (
          <span key={em} className="grid h-[19px] w-[19px] place-items-center rounded-full bg-white text-[0.75rem] leading-none ring-2 ring-white">
            {em}
          </span>
        ))}
      </span>
      {total}
    </button>
  )
}
