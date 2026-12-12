'use client'
// @ منشن — حقل كتابة بإكمال تلقائي: اكتب @ فتظهر قائمة (أشخاص + الجميع + الأقسام)،
// اختر منها فيُدرَج المنشن ويُسجَّل هدفه. تُستخدم في الرسائل والتعليقات والردود.
import { useState, useRef, useMemo, useEffect, useSyncExternalStore } from 'react'
import { cn } from '@planet/utils/cn'
import { dirProps } from '@planet/lib/textDir'
import { DEPT_LABELS_CORE } from '@planet/lib/deptGroups'
import { tNow } from '@planet/i18n/client'
import '@planet/i18n/parts/misc.ar.d/mxTail2'
import { showNameNow, displayName, pageLocale, subscribeDisplayNames, displayNamesVersion } from '@planet/lib/nameDisplay'
import { rankMentions } from '@planet/lib/mentionMatch'

export interface MentionPerson {
  id: string
  name: string
  department?: string
  /** 🔤 الاسم اللاتيني (`nameEn`/`name_en`) — للمطابقة والعرض بجانب العربي فقط؛ الإدراج يبقى بـ`name` */
  nameEn?: string
  /** أسماءٌ أخرى يُعرف بها (اسمه على Slack) — للمطابقة وحدها */
  aliases?: string[]
}
/** 🔤 الاسم اللاتيني للمطابقة والعرض الثانوي وحدهما (نقل الحروف يُحمَّل كسولاً عند فتح القائمة) */
const latinOf = (p: MentionPerson): string => displayName(p.name, p.nameEn, 'en') || ''
export interface MentionTarget { kind: 'user' | 'dept' | 'all'; id?: string; dept?: string; label: string }

// 🏷️ قاموس الأقسام الواحد — تعيد الإدارة تسميته من «الأقسام والمناصب»
const DEPT_LABELS = DEPT_LABELS_CORE
const norm = (s: string) => (s || '').toLowerCase().replace(/[^a-z؀-ۿ0-9]/g, '')

// يعرض النص مع إبراز المنشنات (@اسم / @الجميع / @قسم) كوسم ملوّن —
// ومنشن شخص قابل للضغط يفتح بروفايله (إن مُرّرت قائمة الأشخاص)
export function MentionText({ text, className, people }: { text: string; className?: string; people?: MentionPerson[] }) {
  // اتجاه الرسالة من لغتها — إنجليزية داخل واجهة عربية تُعرض LTR كما تُقرأ
  const auto = dirProps(text)
  const resolve = (raw: string) => {
    if (!people) return null
    const q = norm(raw)
    if (['الجميع', 'all', 'الكل'].includes(q)) return null
    return people.find(p => norm(p.name) === q || norm(p.name).includes(q) || q.includes(norm(p.name))) || null
  }
  const parts = text.split(/(@[^\s@]+(?:\s[^\s@]+)?)/g)
  return (
    <span dir={auto.dir} className={cn('block whitespace-pre-wrap break-words', auto.className, className)}>
      {parts.map((p, i) => {
        if (p.startsWith('@')) {
          const hit = resolve(p.slice(1))
          return hit
            ? <a key={i} href={`/team/${hit.id}`} className="text-blue-600 font-bold bg-blue-50 rounded px-1 hover:bg-blue-100 hover:underline">{p}</a>
            : <span key={i} className="text-blue-600 font-bold bg-blue-50 rounded px-1">{p}</span>
        }
        return p.split(/(https?:\/\/\S+)/g).map((seg, j) =>
          seg.startsWith('http')
            ? <a key={`${i}-${j}`} href={seg} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline break-all">{seg}</a>
            : <span key={`${i}-${j}`}>{seg}</span>)
      })}
    </span>
  )
}

export function MentionInput({
  value, onChange, onEnter, enterSendsOnTouch, people, placeholder, className, textarea, mentionsRef, rows,
  autoGrow, maxRows = 6, onRef, onFocus, onBlur, noGroups, ariaLabel,
}: {
  value: string
  onChange: (v: string) => void
  onEnter?: () => void
  /** ⏎ Enter يُرسل حتى على اللمس (زُحل — المالك ٣٠/١١ «enter = إرسال»)؛ الافتراضي: سطرٌ جديد على اللمس */
  enterSendsOnTouch?: boolean
  people: MentionPerson[]
  placeholder?: string
  className?: string
  textarea?: boolean
  rows?: number
  mentionsRef?: React.MutableRefObject<MentionTarget[]>   // يُملأ بالأهداف المختارة
  /** 💬 حقل واتساب: سطرٌ يكبر مع الكتابة حتى `maxRows` ثم يمرّر، وEnter يرسل
   *  على الحاسوب (Shift+Enter سطرٌ جديد) وعلى اللمس سطرٌ جديد كواتساب الجوال */
  autoGrow?: boolean
  maxRows?: number
  /** مرجع الحقل — للتركيز عند «الرد» أو «التعديل» */
  onRef?: (el: HTMLTextAreaElement | HTMLInputElement | null) => void
  onFocus?: () => void
  onBlur?: () => void
  /** 👤 أشخاصٌ فقط — بلا «الجميع» ولا الأقسام (نقاش الطلبات: المنشن لمن في القائمة وحدها) */
  noGroups?: boolean
  ariaLabel?: string
}) {
  const [query, setQuery] = useState<string | null>(null)   // نص بعد @ (null = القائمة مغلقة)
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null)
  useEffect(() => { onRef?.(ref.current) }, [onRef])
  // ↕️ الارتفاع يتبع المحتوى — يُحسب بعد كل تغيير في النصّ
  useEffect(() => {
    const el = ref.current
    if (!autoGrow || !el) return
    el.style.height = 'auto'
    const line = parseFloat(getComputedStyle(el).lineHeight) || 20
    const pad = el.offsetHeight - el.clientHeight + parseFloat(getComputedStyle(el).paddingTop) + parseFloat(getComputedStyle(el).paddingBottom)
    el.style.height = `${Math.min(el.scrollHeight, line * maxRows + pad)}px`
    el.style.overflowY = el.scrollHeight > line * maxRows + pad ? 'auto' : 'hidden'
  }, [value, autoGrow, maxRows])

  const depts = useMemo(() => {
    const s = new Set(people.map(p => p.department).filter(Boolean) as string[])
    return [...s].map(d => ({ id: d, label: DEPT_LABELS[d] || d }))
  }, [people])

  // 🔤 نقل الحروف يصل كسولاً ⇒ يُعاد الحساب حين يصل
  const namesVer = useSyncExternalStore(subscribeDisplayNames, displayNamesVersion, () => 0)
  const suggestions = useMemo(() => {
    if (query === null) return []
    const en = pageLocale() === 'en'
    type Opt = { label: string; sub: string; pick: MentionTarget; names: string[]; alt?: string }
    const opts: Opt[] = noGroups ? people.map(p => {
      const latin = latinOf(p)
      const alt = latin && latin !== p.name ? (en ? p.name : latin) : ''
      return { label: p.name, sub: DEPT_LABELS[p.department || ''] || 'موظف', pick: { kind: 'user' as const, id: p.id, label: p.name }, names: [p.name, latin, p.nameEn || '', ...(p.aliases || [])], alt }
    }) : [
      { label: 'الجميع', sub: 'كل الفريق', pick: { kind: 'all', label: 'الجميع' }, names: ['الجميع', 'الكل', 'all', 'everyone'] },
      ...depts.map(d => { const label = tNow('mxTail2.dept', { l: d.label }); return { label, sub: tNow('mxTail2.wholeDept'), pick: { kind: 'dept' as const, dept: d.id, label: d.label }, names: [label, d.label, d.id] } }),
      ...people.map(p => {
        const latin = latinOf(p)
        // يُعرض الاسمان: «محمد قدادة · Mohamed Qadada» (الثاني هو غير الظاهر بلغة الواجهة)
        const alt = latin && latin !== p.name ? (en ? p.name : latin) : ''
        return { label: p.name, sub: DEPT_LABELS[p.department || ''] || 'موظف', pick: { kind: 'user' as const, id: p.id, label: p.name }, names: [p.name, latin, p.nameEn || '', ...(p.aliases || [])], alt }
      }),
    ]
    // 🔤 بالعربي **أو** بالإنجليزي (تطبيع الألف/التاء/الياء/التشكيل · بداية أي كلمة) — والإدراج يبقى بالمخزَّن (`opt.label`)
    return rankMentions(query, opts, o => o.names, 8)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, people, depts, namesVer, noGroups])

  const onType = (v: string) => {
    onChange(v)
    // آخر @ قبل المؤشر بلا مسافة بعده مباشرة → نفتح القائمة
    const caret = ref.current?.selectionStart ?? v.length
    const before = v.slice(0, caret)
    const m = before.match(/@([^\s@]*)$/)
    setQuery(m ? m[1] : null)
  }

  const pick = (opt: { label: string; pick: MentionTarget }) => {
    const el = ref.current
    const caret = el?.selectionStart ?? value.length
    const before = value.slice(0, caret).replace(/@([^\s@]*)$/, `@${opt.label} `)
    const next = before + value.slice(caret)
    onChange(next)
    if (mentionsRef) {
      // لا نكرر نفس الهدف
      const exists = mentionsRef.current.some(t => t.kind === opt.pick.kind && t.id === opt.pick.id && t.dept === opt.pick.dept)
      if (!exists) mentionsRef.current.push(opt.pick)
    }
    setQuery(null)
    setTimeout(() => el?.focus(), 0)
  }

  const common = {
    ref: ref as any,
    value,
    onChange: (e: any) => onType(e.target.value),
    onKeyDown: (e: any) => {
      if (query !== null && suggestions.length && e.key === 'Enter') { e.preventDefault(); pick(suggestions[0]); return }
      if (e.key === 'Enter' && !e.shiftKey && !textarea && !autoGrow && onEnter) { e.preventDefault(); onEnter() }
      if (autoGrow && e.key === 'Enter' && !e.shiftKey && onEnter && !e.nativeEvent?.isComposing) {
        const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
        if (!touch || enterSendsOnTouch) { e.preventDefault(); onEnter() }
      }
      // Esc يطوي الاقتراحات أولاً — مُستهلَكاً (preventDefault) فلا تُغلق النافذة معه
      if (e.key === 'Escape') { if (query !== null) e.preventDefault(); setQuery(null) }
    },
    placeholder,
    'aria-label': ariaLabel,
    className,
    onFocus,
    onBlur,
  }

  return (
    <div className="relative flex-1">
      {autoGrow ? <textarea {...common} rows={1} style={{ resize: 'none' }} />
        : textarea ? <textarea {...common} rows={rows || 3} /> : <input {...common} />}
      {query !== null && suggestions.length > 0 && (
        <div className="absolute z-50 bottom-full mb-1 start-0 w-64 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-60 overflow-y-auto">
          {suggestions.map((o, i) => (
            <button key={i} type="button" onClick={() => pick(o)}
              className="w-full text-start px-3 py-2 hover:bg-blue-50 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-700">
                {o.pick.kind === 'all' ? '🌍 ' : o.pick.kind === 'dept' ? '👥 ' : '👤 '}{o.pick.kind === 'user' ? showNameNow(o.label) : o.label}
                {o.alt && <span className="font-normal text-slate-400" dir="auto"> · {o.alt}</span>}
              </span>
              <span className="text-[0.625rem] text-slate-400">{o.sub}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// استخراج الأهداف من الأهداف المسجّلة + مطابقة أي @اسم مكتوب يدوياً بالنص
export function resolveMentionRecipients(targets: MentionTarget[], text: string, people: MentionPerson[]): { ids: Set<string>; all: boolean } {
  const ids = new Set<string>()
  let all = false
  const apply = (t: MentionTarget) => {
    if (t.kind === 'all') all = true
    else if (t.kind === 'user' && t.id) ids.add(t.id)
    else if (t.kind === 'dept' && t.dept) people.filter(p => p.department === t.dept).forEach(p => ids.add(p.id))
  }
  targets.forEach(apply)
  // مطابقة نصية إضافية لأي @اسم مكتوب دون اختيار من القائمة
  const tokens = text.match(/@([^\s@]+(?:\s[^\s@]+)?)/g) || []
  for (const tk of tokens) {
    const q = norm(tk.slice(1))
    if (['الجميع', 'all', 'الكل'].includes(q)) { all = true; continue }
    const hit = people.find(p => norm(p.name) === q || norm(p.name).includes(q))
    if (hit) ids.add(hit.id)
  }
  return { ids, all }
}
