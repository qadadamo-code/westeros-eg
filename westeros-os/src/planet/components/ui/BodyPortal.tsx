'use client'
// 🪟 **نافذةٌ تُرسَم في `<body>` — لا داخل الشجرة التي فُتحت منها.**
//
// 🔴 عطل «بعد التصدير التصميم بيخرب والقائمة بتطلع لفوق»: نافذة التصدير كانت
// تُرسَم داخل شريط أدوات الجدول، وهو `sticky` بـ`backdrop-filter` (الضبابية) —
// وأيّ أبٍ فيه `backdrop-filter`/`filter`/`transform` **يصير حاوية العناصر
// `fixed`**، فـ`fixed inset-0` لم تعد تغطّي الشاشة بل شريطاً ارتفاعه ١٠٣px،
// والنافذة (٥٥٨px) تفيض عنه فوق الجدول؛ طبقات الجدول تحجب أزرارها، والضغط فيها
// يمرّر حاويةً `overflow-hidden` في القشرة (`scrollTop = 28`) لا يستطيع المستخدم
// إرجاعها — فيصعد الجدول كلّه ويبقى مزاحاً بعد الإغلاق. أُعيد إنتاجه بـPlaywright.
//
// العلاج من الجذر: النافذة تُرسَم في `document.body` (`createPortal`)، خارج كل
// حاويةٍ مضبَّبة أو مُمرَّرة — فتغطّي الشاشة فعلاً ولا تلمس تخطيط الصفحة.
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function BodyPortal({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => { setHost(document.body) }, [])
  return host ? createPortal(children, host) : null
}
