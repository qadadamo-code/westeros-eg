// 🔗 أي رابطٍ داخل أي نصّ يصير قابلاً للضغط — قاعدةٌ واحدة للنظام كلّه.
//
// كانت هذه المعرفة موزّعة على ثلاث نسخ متباعدة: `splitLinks` في `lib/dayTasks`
// (لعناوين المهام)، و`Linkified` في `FeedParts` (للفيد والدردشات)، ولا شيء في
// بقية الشاشات — فرابط لينكدإن في كارت المتقدّم ورابط ريلز في بطاقة الفكرة
// يُعرضان **نصّاً خاماً يُنسَخ باليد**. المنطق هنا، والعرض في `AutoLink`.
//
// والوحدة **محايدة بلا `'use client'`** عمداً: منطقٌ خالص يُستورَد من الخادم
// والمتصفح معاً ويُختبَر مباشرةً — انظر «`'use client'` على منطقٍ خالص يكسر
// الخادم» في `CLAUDE.md`.

export type TextSegment = { type: 'text' | 'link'; value: string }

/**
 * ما يُعدّ رابطاً: `http(s)://…` و`www.…`.
 *
 * **ولا نلتقط النطاق العاري** (`example.com`): «الساعة 3.30» و«النسخة 2.5»
 * و«ملف.pdf» كلّها تطابق نمط النطاق، فيصير نصٌّ عاديّ رابطاً مكسوراً — وضررُ
 * ذلك أكبر من نفع التقاط رابطٍ كتبه أحدٌ بلا بادئة.
 */
const URL_SPLIT_RE = /((?:https?:\/\/|www\.)[^\s<>"']+)/gi
const IS_URL_RE = /^(?:https?:\/\/|www\.)/i

/**
 * علاماتٌ تلتصق بآخر الرابط في الكتابة الطبيعية فتُقصّ منه: نقطة أو فاصلة أو
 * قوس إغلاق («شوف https://x.com/a، وبعدين…»). والقوس يُقصّ **فقط** إن لم يكن
 * له فاتحٌ داخل الرابط — روابط ويكيبيديا تحمل أقواساً حقيقية في مسارها.
 */
function trimTrailing(url: string): { url: string; tail: string } {
  let end = url.length
  while (end > 0) {
    const ch = url[end - 1]
    if ('.,;:!؟?،'.includes(ch)) { end -= 1; continue }
    if (ch === ')' || ch === ']') {
      const open = ch === ')' ? '(' : '['
      const inside = url.slice(0, end)
      if (inside.split(open).length - 1 >= inside.split(ch).length - 1) break
      end -= 1
      continue
    }
    break
  }
  return { url: url.slice(0, end), tail: url.slice(end) }
}

/** يقسّم نصّاً إلى مقاطع نصٍّ وروابط — الترتيب محفوظ ولا يضيع حرف */
export function splitLinks(text: string): TextSegment[] {
  const out: TextSegment[] = []
  const push = (type: TextSegment['type'], value: string) => { if (value) out.push({ type, value }) }
  for (const piece of String(text || '').split(URL_SPLIT_RE)) {
    if (!piece) continue
    if (!IS_URL_RE.test(piece)) { push('text', piece); continue }
    const { url, tail } = trimTrailing(piece)
    // رابطٌ ذاب كلّه في علامات الترقيم لم يكن رابطاً أصلاً
    if (!url || !IS_URL_RE.test(url)) { push('text', piece); continue }
    push('link', url)
    push('text', tail)
  }
  return out
}

/** العنوان الفعلي للفتح — `www.x.com` بلا بروتوكول لا يُفتح كرابطٍ مطلق */
export const hrefOf = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`)

/** هل في النصّ رابطٌ واحد على الأقل؟ */
export const hasLink = (text: string): boolean => splitLinks(text).some(s => s.type === 'link')

/** كل الروابط في نصٍّ، بلا تكرار وبترتيب ورودها */
export function linksIn(text: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const seg of splitLinks(text)) {
    if (seg.type !== 'link') continue
    const href = hrefOf(seg.value)
    if (seen.has(href)) continue
    seen.add(href)
    out.push(href)
  }
  return out
}

/**
 * شكلٌ مختصرٌ يُقرأ في شريحة — المضيف + آخر جزءٍ من المسار.
 *
 * الرابط الكامل يفيض عن عرض الخليّة فيُقصّ من آخره، وآخرُه غالباً هو المعرّف
 * المميّز؛ فقصُّ الوسط يُبقي ما يُعرَف به الرابط.
 */
export function shortLink(url: string): string {
  try {
    const u = new URL(hrefOf(url))
    const host = u.hostname.replace(/^www\./, '')
    const parts = u.pathname.split('/').filter(Boolean)
    const tail = parts[parts.length - 1] || ''
    if (!tail) return host
    const short = tail.length > 18 ? `${tail.slice(0, 8)}…${tail.slice(-6)}` : tail
    return `${host}/${short}`
  } catch { return url }
}

/**
 * «🔗 النطاق» — اسم الموقع وحده لرابطٍ يُعرض **شريحةً** في مساحةٍ ضيّقة (أعمدة
 * الحائط الجانبية…): رابط خرائط جوجل أو تيك توك بمئات الأحرف بلا مسافات كان
 * يفيض فوق الصفحة كلّها. خرائط جوجل تُسمّى «خرائط جوجل» لأنها الأكثر هنا.
 */
export function linkDomain(url: string): string {
  try {
    const u = new URL(hrefOf(url))
    const host = u.hostname.replace(/^www\./, '').toLowerCase()
    const maps = host === 'maps.app.goo.gl' || /^maps\.google\./.test(host)
      || (/^google\.[a-z.]+$/.test(host) && u.pathname.startsWith('/maps'))
    if (maps) return 'خرائط جوجل'
    return host || url
  } catch { return url.length > 24 ? `${url.slice(0, 22)}…` : url }
}

/** نصٌّ تُستبدل روابطه بـ«🔗 النطاق» — حيث لا يصحّ رابطٌ داخل زرّ (عنوان بطاقةٍ قابلة للضغط) */
export function compactLinks(text: string): string {
  return splitLinks(text).map(p => (p.type === 'link' ? `🔗 ${linkDomain(p.value)}` : p.value)).join('')
}

/**
 * 🔗🔗 **خليّة «رابط» بعدّة روابط** — بلاغ المالك: «بقدر اضيف اكتر من لينك… بديش يكونوا جنب بعض».
 * المخزَّن **نصٌّ كما هو** (لا تُعاد كتابته): الجديد سطرٌ لكل رابط (Enter في الخليّة)، والقديم
 * روابطُ متلاصقةٌ بمسافة — فالقراءة تقسم على الأسطر **والمسافات** معاً فيظهر كلٌّ في سطره.
 * والكلام غير الرابط في الخليّة (نادر: «مرجع: …») يبقى عنصرَ نصٍّ في موضعه لا يضيع.
 */
export type LinkCellItem = { kind: 'link'; href: string; raw: string } | { kind: 'text'; text: string }

export function linkCellItems(value: string | null | undefined): LinkCellItem[] {
  const out: LinkCellItem[] = []
  for (const line of String(value ?? '').split(/\r?\n/)) {
    for (const seg of splitLinks(line)) {
      if (seg.type === 'link') out.push({ kind: 'link', href: hrefOf(seg.value), raw: seg.value })
      else if (seg.value.trim()) out.push({ kind: 'text', text: seg.value.trim() })
    }
  }
  return out
}

/**
 * 📋 نصُّ خليّة الرابط **للنسخ والتصدير** — رابطٌ في كل سطر. خليّةٌ روابطُها وحدها (ولو
 * متلاصقةً بمسافة من قبل) تُكتب سطراً لكلٍّ منها؛ وفيها كلامٌ غير الروابط ⇒ كما هي حرفياً
 * (لا نعيد ترتيب نصٍّ كتبه إنسان).
 */
export function linkCellText(value: string | null | undefined): string {
  const v = String(value ?? '').trim()
  const items = linkCellItems(v)
  if (!items.length || items.some(i => i.kind === 'text')) return v
  return items.map(i => (i.kind === 'link' ? i.raw : '')).join('\n')
}

/**
 * 🏷️ اسمٌ قصيرٌ يُقرأ لرابطٍ في قائمة الخليّة — النطاق + مسارٌ مختصر (`shortLink`)، وبحثُ جوجل
 * يُقرأ بكلماته («google.com · كلمات البحث»). الرابط الكامل في التلميح.
 */
export function linkCellLabel(url: string): string {
  try {
    const u = new URL(hrefOf(url))
    const q = u.searchParams.get('q')
    if (q && /(^|\.)google\./i.test(u.hostname) && u.pathname.startsWith('/search')) {
      const host = u.hostname.replace(/^www\./, '')
      return `${host} · ${q.length > 22 ? `${q.slice(0, 21)}…` : q}`
    }
    // 📏 خليّةٌ بعرض ٢٠٠px: النطاق ثم **آخر المعرّف** (هو ما يميّز رابطَي chatgpt.com/share/… عن بعض)
    const host = u.hostname.replace(/^www\./, '')
    const parts = u.pathname.split('/').filter(Boolean)
    // «…/d/<id>/edit» (مستندات جوجل) ⇒ المعرّف لا «edit»
    if (parts.length > 1 && /^(edit|view|preview|share|copy)$/i.test(parts[parts.length - 1])) parts.pop()
    const tail = parts[parts.length - 1] || ''
    if (!tail) return host
    return `${host}/${parts.length > 1 || tail.length > 12 ? '…' : ''}${tail.length > 12 ? tail.slice(-6) : tail}`
  } catch { /* يسقط للمختصر */ }
  return shortLink(url)
}
