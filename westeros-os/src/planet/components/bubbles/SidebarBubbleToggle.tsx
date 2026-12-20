'use client'
// 🫧 أيقونة «بابل» على صفّ القائمة الجانبية (المالك ١/١٢: «مش شرط افتح الصفحة — من القائمة الجانبية يكون فيها
// ايقونة بابل»). تظهر عند المرور على **كل صفٍّ له رابط** (كل الصفحات فقاعات — صريحةً أو عامّة `p:/…`)، وتبقى
// ظاهرةً ملوّنةً متى كانت الفقاعة موجودة. ضغطةٌ تُنشئ الفقاعة **بلا تنقّل** (تمنع الرابط الأمّ)، وثانيةٌ تزيلها.
// الفقاعة العامّة تحفظ اسم الصفّ (`label` — العربي الخام، يُترجم عند الرسم) وأيقونته (`icon`).
// الصلاحية: القائمة لا ترسم إلا ما يُرى (`canSee`)، والمخزن نفسه يحجب ما لا يُسمح به. خفيف: السجلّ
// الساكن والمخزن الصغير وحدهما.
import toast from 'react-hot-toast'
import { PictureInPicture2 } from 'lucide-react'
import { useT } from '@planet/i18n/client'
import { bubbleForPath } from '@planet/lib/bubbles/registry'
import { SOFT_CAP } from '@planet/lib/bubbles/model'
import { closeBubble, createBubble, useBubbles } from '@planet/lib/bubbles/store'

export function SidebarBubbleToggle({ href, label: rowLabel, icon }: { href: string; label?: string; icon?: string }) {
  const { t } = useT()
  const s = useBubbles()
  const def = bubbleForPath(href)
  if (!def) return null
  const exists = s.items.some(i => i.id === def.id)
  const label = exists ? t('bubbles.unpop') : t('bubbles.popout')
  const act = (e: React.SyntheticEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (exists) { closeBubble(def.id); toast(t('bubbles.removed'), { icon: '🫧', id: 'bubble-toggle' }); return }
    const side = s.items.length ? undefined : (document.documentElement.dir === 'rtl' ? 'left' : 'right')
    const meta = def.titleKey ? {} : { label: rowLabel, icon }
    const r = createBubble(def.id, { path: def.route, side, ...meta })
    if (r.ok) toast.success(t('bubbles.created'), { id: 'bubble-toggle' })
    else if (r.reason === 'cap') toast(t('bubbles.cap', { n: SOFT_CAP }), { icon: '🫧', id: 'bubble-toggle' })
  }
  return (
    <span role="button" tabIndex={0} aria-label={label} aria-pressed={exists} title={label} data-sidebar-bubble
      onClick={act} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') act(e) }}
      className={`grid h-6 shrink-0 place-items-center overflow-hidden rounded-md transition-[opacity,width] focus-visible:w-6 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${exists
        ? 'w-6 text-violet-600 opacity-100 dark:text-violet-300'
        : /* ما بياخدش مكان من اسم القائمة غير لما الماوس يقف على الصف؛ على التاتش مخفي (Saqr 2026-12-20) */ 'w-0 text-slate-400 opacity-0 hover:bg-slate-200 hover:text-violet-600 group-hover:w-6 group-hover:opacity-100 [@media(hover:none)]:hidden dark:hover:bg-slate-700 dark:hover:text-violet-300'}`}>
      <PictureInPicture2 className="h-3.5 w-3.5" aria-hidden />
    </span>
  )
}
