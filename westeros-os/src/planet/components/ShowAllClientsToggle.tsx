'use client'
import '@planet/i18n/parts/shellx.ar'  // ⚡ نصوص الهيكل الخفيفة (build_shellx) — لا الجزء الكبير
// ⏸️ الزرّ الموحَّد بجانب كل منتقي عملاء — «إظهار كل العملاء (بما فيهم الموقوفين)».
// الحالة مشتركة بين كل المنتقيات ومحفوظة في المتصفح (`useShowAllClients`).
import { useShowAllClients } from '@planet/hooks/useVisibleClients'
import { cn } from '@planet/utils/cn'
import { useT } from '@planet/i18n/client'

export function ShowAllClientsToggle({ hiddenCount, className }: {
  /** كم عميلاً موقوفاً مخفيّاً الآن — يُقال بجانب الزرّ */
  hiddenCount?: number
  className?: string
}) {
  const [showAll, setShowAll] = useShowAllClients()
  const { t } = useT()
  return (
    <label className={cn('inline-flex cursor-pointer select-none items-center gap-1.5 text-[0.6875rem] font-medium text-slate-500', className)}>
      <input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)}
        className="h-3.5 w-3.5 accent-slate-600" />
      <span>
        {t('w5Clients.showAll')}
        {!showAll && hiddenCount ? <span className="text-slate-400"> · {t('w5Clients.hiddenN', { n: hiddenCount })}</span> : null}
      </span>
    </label>
  )
}
