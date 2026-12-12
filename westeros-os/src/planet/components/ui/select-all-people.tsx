'use client'
// 👥✅ «دعوة الكل / اختيار الكل» — شريطٌ واحد فوق كل منتقي أشخاص في النظام.
//
// الكل · قسمي · في المكتب الآن · حسب القسم · حسب الدور · إلغاء الكل — وكل خيارٍ
// بعدده قبل الضغط، والعدّاد «محدّد N من M» تحته. المنطق كلّه في
// `lib/peopleSelect` (خالصٌ ومُختبَر)، وهذا الملف عرضٌ فقط.
//
// 🔒 **آمنٌ لواجهة الضيف**: لا يستورد قائمة الموظفين ولا المخزن — يعرض ما
// يُسلَّم له وحده (`people`)، فمنتقي الضيوف يعطيه الضيوف المسموحين وحدهم،
// و«الكل» هناك = كلّ المؤهَّلين في ذلك الجمهور لا غير.
import { useMemo } from 'react'
import { CheckCheck, X } from 'lucide-react'
import { cn } from '@planet/utils/cn'
import {
  eligiblePeople, quickGroups, groupState, toggleGroup, selectedIn, clearAll,
  needsBigConfirm, bigConfirmText, BIG_INVITE, type PickPerson,
} from '@planet/lib/peopleSelect'
import { tNow } from '@planet/i18n/client'
import { intlTag } from '@planet/lib/intlLocale'

export type { PickPerson } from '@planet/lib/peopleSelect'

export interface SelectAllPeopleProps {
  /** من يحقّ لك اختيارهم هنا — كما يقرّره المكان نفسه */
  people: readonly PickPerson[]
  selected: readonly string[]
  onChange: (ids: string[]) => void
  selfId?: string
  myDept?: string
  /** لا يُعرضون ولا يدخلون «الكل» (في الغرفة · مدعوٌّ سابقاً · محظور) */
  exclude?: Iterable<string>
  /** «دعوة الكل» أو «اختيار الكل» */
  allLabel?: string
  tone?: 'light' | 'dark'
  className?: string
}

export function SelectAllPeople({
  people, selected, onChange, selfId, myDept, exclude, allLabel = tNow('uiX.selectAll'), tone = 'light', className,
}: SelectAllPeopleProps) {
  const pool = useMemo(() => eligiblePeople(people, { selfId, exclude }), [people, selfId, exclude])
  // «قسمي» من صفّك في القائمة نفسها حين لا يُمرَّر — فلا يحتاج كلّ مكانٍ أن يعرفه
  const dept = myDept ?? people.find(p => p.id === selfId)?.dept
  const groups = useMemo(() => quickGroups(pool, { myDept: dept }), [pool, dept])
  if (!pool.length) return null

  const dark = tone === 'dark'
  const chip = (on: boolean, some = false) => cn(
    'inline-flex min-h-[32px] items-center gap-1 rounded-full border px-2.5 py-1 text-[0.6875rem] font-black transition-colors',
    dark
      ? on ? 'border-[#62D6C8] bg-[#62D6C8]/20 text-[#62D6C8]' : some ? 'border-[#62D6C8]/50 text-[#9BE6DD]' : 'border-white/15 text-[#C9D6E2] hover:border-white/30'
      : on ? 'border-indigo-600 bg-indigo-600 text-white' : some ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-400/50 dark:bg-indigo-500/10 dark:text-indigo-200'
        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
  )
  const fixed = groups.filter(g => g.kind === 'all' || g.kind === 'mine' || g.kind === 'office')
  const depts = groups.filter(g => g.kind === 'dept')
  const roles = groups.filter(g => g.kind === 'role')
  const count = selectedIn(selected, pool)
  const pickFrom = (list: typeof groups, key: string) => {
    const g = list.find(x => x.key === key)
    if (g) onChange(toggleGroup(selected, g.ids))
  }
  const selectCls = cn('min-h-[32px] max-w-[9.5rem] rounded-full border px-2 py-1 text-[0.6875rem] font-black outline-none',
    dark ? 'border-white/15 bg-[#1B2839] text-[#C9D6E2]' : 'border-slate-200 bg-white text-slate-700 dark:border-white/15 dark:bg-slate-800 dark:text-slate-200')

  return (
    <div data-tour="select-all-people" className={cn('space-y-1.5', className)}>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={tNow('uiX.quickPick')}>
        {fixed.map(g => {
          const st = groupState(selected, g.ids)
          return (
            <button key={g.key} type="button" aria-pressed={st === 'all'} onClick={() => onChange(toggleGroup(selected, g.ids))}
              className={chip(st === 'all', st === 'some')}>
              {g.kind === 'all' && <CheckCheck aria-hidden className="h-3.5 w-3.5" />}
              {g.kind === 'all' ? allLabel : g.label}
              <bdi className="opacity-80">({g.ids.length.toLocaleString(intlTag())})</bdi>
            </button>
          )
        })}
        {depts.length > 0 && (
          <select aria-label={tNow('uiX.pickDept')} value="" onChange={e => pickFrom(depts, e.target.value)} className={selectCls}>
            <option value="">{tNow('uiX.byDept')}</option>
            {depts.map(g => (
              <option key={g.key} value={g.key}>{groupState(selected, g.ids) === 'all' ? '✓ ' : ''}{g.label} ({g.ids.length})</option>
            ))}
          </select>
        )}
        {roles.length > 0 && (
          <select aria-label={tNow('uiX.pickRole')} value="" onChange={e => pickFrom(roles, e.target.value)} className={selectCls}>
            <option value="">{tNow('uiX.byRole')}</option>
            {roles.map(g => (
              <option key={g.key} value={g.key}>{groupState(selected, g.ids) === 'all' ? '✓ ' : ''}{g.label} ({g.ids.length})</option>
            ))}
          </select>
        )}
        {selected.length > 0 && (
          <button type="button" onClick={() => onChange(clearAll())}
            className={cn('inline-flex min-h-[32px] items-center gap-1 rounded-full px-2 py-1 text-[0.6875rem] font-black',
              dark ? 'text-rose-300 hover:bg-white/5' : 'text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/10')}>
            <X aria-hidden className="h-3.5 w-3.5" /> {tNow('uiX.clearAll')}
          </button>
        )}
      </div>
      <p aria-live="polite" className={cn('text-[0.625rem] font-bold', dark ? 'text-[#A6B6C7]' : 'text-slate-500 dark:text-slate-400')}>
        {tNow('uiX.selectedOf', { n: count.toLocaleString(tNow('uiX.intl')), total: pool.length.toLocaleString(tNow('uiX.intl')) })}
      </p>
    </div>
  )
}

/**
 * سؤالٌ قبل إرسالٍ كبير — «سيتم دعوة N شخصاً». أقلّ من الحدّ ⇒ `true` بلا سؤال.
 * (`window.confirm` كبقيّة تأكيدات هذه الشاشات: الاجتماعات · «كمّلها».)
 */
export function confirmBigInvite(n: number, verb = 'دعوة', threshold = BIG_INVITE): boolean {
  if (!needsBigConfirm(n, threshold) || typeof window === 'undefined') return true
  return window.confirm(bigConfirmText(n, verb))
}
