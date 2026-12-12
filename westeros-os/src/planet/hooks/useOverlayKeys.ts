'use client'
// ⌨️ تسجيل نافذةٍ في مكدّس النوافذ — انظر `src/lib/overlayStack.ts` للقواعد.
//
//   useOverlayKeys(open, { onClose, onPrev, onNext, ref })
//
// • Esc يُغلق هذه النافذة **إن كانت العليا** وحدها، ولا يصل أيَّ مستمعٍ آخر.
// • ← → (بالاتجاه البصري RTL: → السابق، ← التالي) حين تُمرَّر onPrev/onNext.
// • ↑ ↓ حين تُمرَّر onUp/onDown.
// • عند الإغلاق يعود التركيز إلى العنصر الذي فتحها (إن بقي في الصفحة).
//
// المعالجات تُقرأ من مرجعٍ حيّ: تغيّرها في كل رسم لا يُعيد التسجيل — إعادة
// التسجيل كانت ستنقل النافذة إلى قمّة المكدّس فوق نافذةٍ فُتحت فوقها.
import { useEffect, useRef, type RefObject } from 'react'
import { overlayStack, installOverlayKeys, isTypingTarget, claimTopOverlay, type OverlayEntry } from '@planet/lib/overlayStack'

export interface UseOverlayKeysOptions {
  onClose: () => void
  onPrev?: () => void
  onNext?: () => void
  onUp?: () => void
  onDown?: () => void
  /** عنصر النافذة (الخلفية الخارجية) — لترتيب المتداخلة ونقل التركيز إليها */
  ref?: RefObject<HTMLElement | null>
  /** إرجاع التركيز لمن فتحها عند الإغلاق (افتراضاً نعم) */
  restoreFocus?: boolean
}

export function useOverlayKeys(open: boolean, opts: UseOverlayKeysOptions) {
  const live = useRef(opts)
  live.current = opts
  const hasPrev = !!opts.onPrev, hasNext = !!opts.onNext, hasUp = !!opts.onUp, hasDown = !!opts.onDown

  useEffect(() => {
    if (!open) return
    installOverlayKeys()
    const opener = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null
    // بلا ref ⇒ نستدلّ على عنصرها: أعلى طبقة ظاهرة غير منسوبة (انظر claimTopOverlay)
    const autoEl = live.current.ref ? null : claimTopOverlay()
    const entry: OverlayEntry = overlayStack.push({
      onClose: () => live.current.onClose(),
      onPrev: hasPrev ? () => live.current.onPrev?.() : undefined,
      onNext: hasNext ? () => live.current.onNext?.() : undefined,
      onUp: hasUp ? () => live.current.onUp?.() : undefined,
      onDown: hasDown ? () => live.current.onDown?.() : undefined,
      el: () => live.current.ref?.current ?? (autoEl && autoEl.isConnected ? autoEl : null),
    })
    return () => {
      overlayStack.remove(entry)
      if (live.current.restoreFocus === false || !opener || opener === document.body) return
      // بعد أن تُزال النافذة من الشجرة: إن ضاع التركيز (على body أو عنصرٍ زال)
      // نعيده لمن فتحها. ولا نُعيده لحقل كتابة على شاشة لمس — يفتح الكيبورد.
      requestAnimationFrame(() => {
        const a = document.activeElement as HTMLElement | null
        const lost = !a || a === document.body || !a.isConnected
        if (!lost) return
        // الفاتح أُعيد رسمه أثناء فتح النافذة (تحديثُ بيانات يستبدل العقدة)؟ نجد
        // بديله بالمعرّف أو بالعنوان نفسه
        const target = opener.isConnected ? opener : findTwin(opener)
        if (!target) return
        if (isTypingTarget(target) && window.matchMedia?.('(pointer: coarse)').matches) return
        try { target.focus({ preventScroll: true }) } catch { /* */ }
      })
    }
    // التسجيل يتبع الفتح وقدرات التنقّل فقط — لا المعالجات نفسها
  }, [open, hasPrev, hasNext, hasUp, hasDown])
}

/** عنصرٌ بنفس الهوية (id · title · aria-label) حلّ محلّ الفاتح بعد إعادة الرسم */
function findTwin(old: HTMLElement): HTMLElement | null {
  try {
    if (old.id) return document.getElementById(old.id)
    const tag = old.tagName.toLowerCase()
    for (const a of ['title', 'aria-label']) {
      const v = old.getAttribute(a)
      if (!v) continue
      const hits = document.querySelectorAll<HTMLElement>(`${tag}[${a}="${CSS.escape(v)}"]`)
      if (hits.length === 1) return hits[0]
    }
  } catch { /* */ }
  return null
}
