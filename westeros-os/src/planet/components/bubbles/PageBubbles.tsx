'use client'
// 🫧 **طبقة فقاعات الصفحات** — تُركَّب في تخطيط اللوحة ثابتاً، فهي **صغيرة عمداً**: لا مكتبات، لا
// أيقونات، لا مكوّن صفحة. تحمّل قائمة المستخدم من جهازه وتطبّق الصلاحية، وما دامت القائمة فارغة لا
// ترسم شيئاً. أوّل فقاعة ⇒ تُحمَّل `BubbleDock` كسولاً (الفقاعات والسحب والبطاقة)، ومكوّن الصفحة
// نفسه لا يُحمَّل إلا عند أوّل لمسةٍ تفتح بطاقتها.
//
// لا تظهر: في الواجهة المبسّطة · داخل إطارٍ مضمَّن (الشاشة المقسومة أو بطاقة فقاعة — الأصل يرسمها
// فوق الشاشة كلّها، ولا فقاعات داخل فقاعة) · على البوابة والدخول والصفحات العامّة.
import { useEffect } from 'react'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { useStore } from '@planet/store/useStore'
import { bubbleAllowed, bubblesHiddenOn } from '@planet/lib/bubbles/registry'
import { loadBubblesFor, setBubblesAllowed, useBubbles, visibleBubbles } from '@planet/lib/bubbles/store'
import { useBubbleAccess } from './useBubbleAccess'

const BubbleDock = dynamic(() => import('./BubbleDock'), { ssr: false })

function Layer({ hidden }: { hidden: boolean }) {
  const uid = useStore(s => s.currentUser?.id || '')
  const pathname = usePathname()
  const can = useBubbleAccess()
  useEffect(() => { if (uid) loadBubblesFor(uid) }, [uid])
  useEffect(() => { setBubblesAllowed(id => bubbleAllowed(id, can)) }, [can])
  const s = useBubbles()
  if (hidden || bubblesHiddenOn(pathname) || !visibleBubbles(s).length) return null
  return <BubbleDock />
}

export function PageBubbles({ hidden = false, embedded = false }: { hidden?: boolean; embedded?: boolean }) {
  if (embedded) return null
  return <Layer hidden={hidden} />
}
