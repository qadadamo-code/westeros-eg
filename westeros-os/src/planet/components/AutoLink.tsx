'use client'
// 🔗 نصٌّ عاديّ تُحوَّل روابطه إلى `<a>` قابلة للضغط — **المكوّن الوحيد** لهذا
// في النظام. أي مكان يعرض نصّاً كتبه إنسان (ملاحظة · وصف فكرة · تعليق · بند)
// يمرّ به، فلا يبقى رابطٌ يُنسَخ باليد.
//
// وهو `<span>` لا `<p>` عمداً: يُركَّب داخل فقرةٍ قائمة بأنماطها كما هي بلا
// تعشيشٍ غير صالح، ولا يفرض تخطيطاً على مستدعيه.
//
// و`stopPropagation` على الرابط وحده: بطاقةٌ كاملة قد تكون هي نفسها قابلة
// للضغط (تفتح تفاصيل) — فالضغط على الرابط يفتح الرابط، وعلى بقيّة السطر يفتح
// البطاقة. نفس قاعدة «زرٌّ داخل عنصرٍ قابل للضغط» الموثَّقة.
import { splitLinks, hrefOf, linkDomain } from '@planet/lib/linkify'
import { cn } from '@planet/utils/cn'
import type { ReactNode } from 'react'

/**
 * ✂️ **نقاط كسرٍ ناعمة داخل الرابط** — بعد `/ . ? & = # _ -` — فيلتفّ الرابط
 * الطويل عند حدود أجزائه لا في منتصف كلمة. (`<wbr>` لا يُنسَخ ولا يغيّر النصّ.)
 */
const SOFT = new Set(['/', '.', '?', '&', '=', '#', '_', '-'])
function softBroken(url: string) {
  const out: ReactNode[] = []
  let buf = ''
  for (let i = 0; i < url.length; i++) {
    const ch = url[i]
    buf += ch
    if (SOFT.has(ch) && i < url.length - 1 && !SOFT.has(url[i + 1])) {
      out.push(buf, <wbr key={i} />)
      buf = ''
    }
  }
  if (buf) out.push(buf)
  return out
}

export function AutoLink({ text, className, linkClassName, chips, softBreaks }: {
  text: string | undefined | null
  className?: string
  linkClassName?: string
  /** الروابط شرائح «🔗 النطاق» (الرابط الكامل في التلميح) — للمساحات الضيّقة */
  chips?: boolean
  /** الرابط الطويل يلتفّ عند `/` و`.` وأخواتهما بدل أن يُكسَر حرفاً حرفاً */
  softBreaks?: boolean
}) {
  const parts = splitLinks(String(text ?? ''))
  return (
    <span className={className}>
      {parts.map((p, i) => p.type === 'link'
        ? chips ? (
          <a key={i} href={hrefOf(p.value)} target="_blank" rel="noopener noreferrer" title={p.value}
            onClick={e => e.stopPropagation()}
            className={cn('mx-0.5 inline-flex max-w-full items-center gap-0.5 rounded-full bg-blue-50 px-1.5 py-px align-middle text-blue-700 no-underline hover:bg-blue-100',
              linkClassName)}>
            <span aria-hidden>🔗</span><span className="min-w-0 truncate" dir="ltr">{linkDomain(p.value)}</span>
          </a>
        ) : (
          <a key={i} href={hrefOf(p.value)} target="_blank" rel="noopener noreferrer"
            onClick={e => e.stopPropagation()}
            // `break-all` لأن الرابط الطويل بلا مسافات يمدّ البطاقة خارج
            // الشاشة على الجوال ويكسر التخطيط كلّه
            className={cn('text-blue-600 underline decoration-blue-300 underline-offset-2 hover:text-blue-700 break-all',
              softBreaks && 'break-normal [overflow-wrap:anywhere]', linkClassName)}>
            {softBreaks ? softBroken(p.value) : p.value}
          </a>
        )
        : <span key={i}>{p.value}</span>)}
    </span>
  )
}
