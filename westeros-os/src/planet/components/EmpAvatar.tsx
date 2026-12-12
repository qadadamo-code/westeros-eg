'use client'
// 👤 أفاتار موظف يجلب صورته تلقائياً — قابل للضغط ليفتح بروفايله.
// يُستخدم في الطلبات والمشكلات والصناديق وأي مكان يعرض شخصاً.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { getEmpFileCached, fetchEmpFile } from '@planet/lib/empData'
import { cn } from '@planet/utils/cn'
import { empHoverAttrs } from '@planet/components/emp/EmpHover'
import { tNow } from '@planet/i18n/client'
import { displayInitials, pageLocale, showNameNow } from '@planet/lib/nameDisplay'
import '@planet/i18n/parts/misc.ar.d/mxTail'
import { useMeetingOf } from '@planet/lib/meetingModeClient'
import { meetingBadgeText } from '@planet/lib/meetingModeText'

/**
 * `hoverActions` (افتراضياً نعم): المرور على الصورة يفتح بطاقة «راسله · نادِه ·
 * ملفه» — هنا وسمٌ فقط (`data-emp-hover`)، والمستمع الوحيد `EmpHoverHost` في
 * محرّكات الخلفية (لا يكلّف الصفحة شيئاً، ولا يوجد خارج لوحة الموظفين).
 * عطّلها بـ`hoverActions={false}` داخل البطاقة نفسها، وفي **بوابة العميل وواجهة
 * الضيوف** — العميل لا يرى أدوات الموظفين أبداً.
 */
export function EmpAvatar({ id, name, size = 36, className, link = true, hoverActions = true }: {
  id?: string; name?: string; size?: number; className?: string; link?: boolean; hoverActions?: boolean
}) {
  const hover = empHoverAttrs(id, name, hoverActions)
  const hovering = hoverActions && !!id
  const [photo, setPhoto] = useState<string | null>(id ? getEmpFileCached(id, 'photo') : null)
  useEffect(() => {
    // 🔴 بلاغ ٧/١٢: «شو جاب صورة باسل في محمد عنان؟» — المكوّن يُعاد استعماله لصفٍّ آخر (قوائم بمفتاح الترتيب)
    // فكانت الصورة السابقة تبقى حتى يعود الجلب، وجلبُ المعرّف القديم إن وصل متأخّراً يكتب صورته فوق الجديد.
    // الآن: تغيّر المعرّف يمحو الصورة فوراً (أو يضع المخزَّن له)، ونتيجة جلبٍ لمعرّفٍ سابق تُهمَل.
    let live = true
    setPhoto(id ? getEmpFileCached(id, 'photo') : null)
    if (!id) return () => { live = false }
    // `null` جوابٌ صريح («الخادم أكّد أن لا صورة») لا فشلَ قراءة — فيُعتمد
    fetchEmpFile(id, 'photo').then(v => { if (live) setPhoto(v) }).catch(() => {})
    return () => { live = false }
  }, [id])

  // 🔴 «باجتماع» (`lib/meetingMode`): حلقةٌ حمراء نابضة حول الصورة + تلميح «باجتماع لحد ١١:٣٠» —
  // مخزنٌ واحد على مستوى الوحدة، لا اشتراك ولا شبكة لكل أفاتار. الحلقة ظلٌّ لا يغيّر المقاس
  const meet = useMeetingOf(id)
  const meetTitle = meet ? meetingBadgeText(meet) : undefined
  const meetCls = meet ? 'meet-ring ring-2 ring-red-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900' : ''
  const box = { width: size, height: size }
  const inner = photo
    // 🖼️ رابطٌ ميت (ملفٌ حُذف من التخزين) كان يترك أيقونة صورةٍ مكسورة — أقبح
    // من الحرفين وأغمض: لا تقول شيئاً. السقوط للحرفين يجعل الشاشة متّسقة دائماً
    ? <img src={photo} alt={showNameNow(name) || ''} style={box} onError={() => setPhoto(null)} {...(link && id ? {} : hover)}
        title={meetTitle} data-meeting={meet ? 'on' : undefined}
        className={cn('rounded-full object-cover border-2 border-white shadow-sm flex-shrink-0', className, meetCls)} />
    : <div style={box} {...(link && id ? {} : hover)} title={meetTitle} data-meeting={meet ? 'on' : undefined} className={cn('rounded-full flex items-center justify-center font-black bg-indigo-100 text-indigo-700 flex-shrink-0', className, meetCls)}>
        {displayInitials(name, pageLocale())}
      </div>

  // 🏷️ مع البطاقة لا حاجة لتلميح المتصفّح (كان يظهر فوقها) — الاسم للقارئ الآلي
  if (link && id) return (
    <Link href={`/team/${id}`} onClick={e => e.stopPropagation()} {...hover}
      title={meetTitle || (hovering ? undefined : tNow('mxTail.profileOf', { name: showNameNow(name) || '' }))} aria-label={tNow('mxTail.profileOf', { name: showNameNow(name) || '' }) + (meetTitle ? ` — ${meetTitle}` : '')} className="flex-shrink-0">{inner}</Link>
  )
  return inner
}
