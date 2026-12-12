'use client'
// 🗂️ أيقوناتٌ تتمدّد لتكشف اسمها — مأخوذة من مكوّن «Expandable Tabs» ومُكيَّفة
// للهيدر: الأيقونات أزرارٌ لها وظائفها (بحث · دردشات · جرس…)، فلا «تبويب
// مختار» يُبدَّل هنا؛ الاسم ينزلق بنابض عند المرور أو التركيز، أو يبقى ظاهراً
// ما دام عنصره مفتوحاً (`active` — لوحة الإشعارات مثلاً). الضغط على الاسم
// يضغط زرّ عنصره نفسه، فلا يتغيّر ما يفعله أي زرّ.
import * as React from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { cn } from '@planet/utils/cn'

const transition = { delay: 0.05, type: 'spring', bounce: 0, duration: 0.5 } as const

export function ExpandableBar({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('flex items-center gap-0.5 rounded-2xl border border-slate-200 bg-white p-0.5 shadow-sm dark:border-slate-700 dark:bg-slate-900/60', className)}>
      {children}
    </div>
  )
}

export function ExpandSeparator() {
  return <div className="mx-0.5 h-6 w-px bg-slate-200 dark:bg-slate-700" aria-hidden />
}

export function ExpandItem({ label, active, className, children, tour, expand = true }: {
  label: string
  /**
   * 🔔 `false` ⇒ **لا يتمدّد أبداً** (لا اسم ينزلق ولا حشوة تتغيّر) — حجمه ثابت فأوّل ضغطة تقع على
   * الزرّ نفسه. للجرس بطلب المالك (٢٠٢٦-١٢-٠١): «أوّل ضغطة على الإشعارات ما بتلقط لأن القائمة
   * لسا بتفتح، فبضطر أضغط مرتين». الاسم يبقى تلميحاً (`title`)، والزرّ نفسه يحمل `aria-label`.
   */
  expand?: boolean
  /** مرساة الجولة التعريفية (`data-tour`) */
  tour?: string
  /** يبقى الاسم ظاهراً (والخلفية مظلَّلة) ما دام عنصره مفتوحاً */
  active?: boolean
  className?: string
  children: React.ReactNode
}) {
  const [hover, setHover] = React.useState(false)
  const ref = React.useRef<HTMLDivElement>(null)
  const open = expand && (hover || !!active)
  const clickInner = () => {
    const el = ref.current?.querySelector<HTMLElement>('button, a')
    el?.click()
  }
  if (!expand) {
    // ثابتٌ تماماً: لا `motion` ولا تتبّع مرور — تظليلٌ لونيّ فقط ما دام عنصره مفتوحاً
    return (
      <div ref={ref} data-tour={tour} data-expand="off" title={label}
        className={cn('relative flex shrink-0 items-center rounded-xl transition-colors duration-300',
          active ? 'bg-slate-100 text-blue-700 dark:bg-slate-800 dark:text-blue-300' : '', className)}>
        {children}
      </div>
    )
  }
  return (
    <motion.div ref={ref} data-tour={tour}
      className={cn('relative flex items-center rounded-xl transition-colors duration-300',
        open ? 'bg-slate-100 text-blue-700 dark:bg-slate-800 dark:text-blue-300' : '', className)}
      onHoverStart={() => setHover(true)} onHoverEnd={() => setHover(false)}
      onFocusCapture={() => setHover(true)} onBlurCapture={() => setHover(false)}
      animate={{ paddingInlineEnd: open ? '0.5rem' : '0rem' }} transition={transition}>
      {children}
      <AnimatePresence initial={false}>
        {open && (
          <motion.span key="label" onClick={clickInner}
            initial={{ width: 0, opacity: 0 }} animate={{ width: 'auto', opacity: 1 }} exit={{ width: 0, opacity: 0 }}
            transition={transition}
            className="hidden cursor-pointer overflow-hidden whitespace-nowrap text-xs font-bold sm:inline">
            {label}
          </motion.span>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
