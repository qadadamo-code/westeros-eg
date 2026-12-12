'use client'
// 🫧 زرّ «حوّلها لبابل» في الهيدر — يظهر على **كل صفحة** في اللوحة (تعريفٌ صريح في `lib/bubbles/registry`
// أو البديل العامّ `p:/…`)، ما عدا `/` والمسارات المخفيّة، ولمن يملك صلاحيتها (نفس فحص المسار). ضغطةٌ
// تحوّل الصفحة الحالية إلى فقاعة عائمة (بمعاملات رابطها، فتفتح البطاقة حيث كان)، وضغطةٌ ثانية تزيلها.
// الفقاعة العامّة تلتقط اسمها وأيقونتها من القائمة الجانبية (`lib/bubbles/navHints`)، وإلا من عنوان
// الهيدر (`label`) أو عنوان المستند. خفيف: لا يستورد إلا المخزن الصغير والسجلّ الساكن.
import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import toast from 'react-hot-toast'
import { PictureInPicture2 } from 'lucide-react'
import { useStore } from '@planet/store/useStore'
import { useT } from '@planet/i18n/client'
import { ExpandItem } from '@planet/components/ui/expandable-tabs'
import { navLabel } from '@planet/i18n/nav'
import { herePath } from '@planet/lib/splitScreen'
import { bubbleForPath } from '@planet/lib/bubbles/registry'
import { resolveBubbleMeta } from '@planet/lib/bubbles/navHints'
import { SOFT_CAP } from '@planet/lib/bubbles/model'
import { closeBubble, createBubble, loadBubblesFor, useBubbles } from '@planet/lib/bubbles/store'
import { useBubbleAccess } from './useBubbleAccess'

export function BubblePopoutButton({ label: pageLabel }: { label?: string } = {}) {
  const { t, locale } = useT()
  const pathname = usePathname()
  const uid = useStore(s => s.currentUser?.id || '')
  const can = useBubbleAccess()
  const s = useBubbles()
  useEffect(() => { if (uid) loadBubblesFor(uid) }, [uid])
  const def = bubbleForPath(pathname)
  if (!def || !can(def.route)) return null
  const exists = s.items.some(i => i.id === def.id)
  const label = exists ? t('bubbles.unpop') : t('bubbles.popout')

  const toggle = () => {
    if (exists) { closeBubble(def.id); toast(t('bubbles.removed'), { icon: '🫧', id: 'bubble-toggle' }); return }
    const path = typeof window !== 'undefined' ? herePath() : def.route
    // الحافّة المقابلة للقائمة الجانبية (يمين العربية ⇒ الفقاعة يساراً) ما لم تكن فقاعاتٌ قبلها
    const side = s.items.length ? undefined : (document.documentElement.dir === 'rtl' ? 'left' : 'right')
    // فقاعةٌ عامّة: اسمها وأيقونتها لحظة الإنشاء (الصريحة لها عنوانها وأيقونتها في السجلّ)
    const meta = def.titleKey ? {} : resolveBubbleMeta(def.route, {
      label: pageLabel, docTitle: document.title, localize: (href, ar) => navLabel(locale, href, ar),
    })
    const r = createBubble(def.id, { path, side, ...meta })
    if (r.ok) toast.success(t('bubbles.created'), { id: 'bubble-toggle' })
    else if (r.reason === 'cap') toast(t('bubbles.cap', { n: SOFT_CAP }), { icon: '🫧', id: 'bubble-toggle' })
  }

  return (
    <ExpandItem label={label} active={exists}>
      <button type="button" onClick={toggle} data-tour="bubble-popout" aria-label={label} aria-pressed={exists} title={label}
        className={`relative rounded-lg p-2 ${exists
          ? 'text-violet-700 hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-slate-800'
          : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'}`}>
        <PictureInPicture2 className="h-5 w-5" aria-hidden />
      </button>
    </ExpandItem>
  )
}
