'use client'
// 📎 صينية المرفقات — اختيار عدّة ملفات دفعةً واحدة، ورفع كلٍّ منها بنسبة تقدّمه،
// ثم إرسالها **معاً** في رسالةٍ/تعليقٍ/منشورٍ واحد (انظر `lib/attachments`).
//
// هوكٌ واحد لكل شاشات الكتابة (دردشة النظام · دردشة البوابة · تعليقات الفيد ·
// المنشورات) فيتطابق السلوك بين النظام والبوابة. والصينية **مفهرسةٌ بمفتاح**
// (`key`) لأن الفيد فيه حقل كتابةٍ لكل منشور ولكل ردّ — والشاشة ذات الحقل
// الواحد تستعمل المفتاح الافتراضي `''`.
//
// الرفع ثنائيٌّ بالتقدّم (`uploadBlobWithProgress`) — والكبير يذهب مباشرةً إلى
// التخزين — فلا base64 ولا «رابط data: صامت» عند الفشل: الفاشل يبقى في الصينية
// بعلامة ⚠️ وزرّ «إعادة» ولا يُرسَل أبداً.
import { useCallback, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { uploadBlobWithProgress } from '@planet/lib/upload'
import { kindOfFile, MAX_ATTACHMENTS, type Attachment, type AttachKind } from '@planet/lib/attachments'

export interface TrayItem {
  id: string
  key: string
  name: string
  size?: number
  kind: AttachKind
  /** معاينةٌ محلية (blob:) للصور والفيديو قبل اكتمال الرفع */
  previewUrl?: string
  progress: number
  status: 'uploading' | 'done' | 'error'
  url?: string
  error?: string
  file?: Blob
}

export interface AttachTrayOptions {
  /** أقصى عدد مرفقات لكل حقل (افتراضياً ١٠) */
  max?: number
  /** أقصى حجم للملف الواحد بالبايت — نفس سقف الشاشة القديم */
  maxBytes?: number
  /** بادئة اسم الملف في التخزين (`chat` · `comment`…) */
  namePrefix?: string
}

export interface AttachTray {
  itemsOf: (key?: string) => TrayItem[]
  /** يضيف ملفاتٍ ويبدأ رفعها — يُرجع عدد ما أُضيف فعلاً */
  add: (files: File[] | FileList | null | undefined, key?: string) => number
  /** يضيف مرفقاً مرفوعاً مسبقاً (فويس · ستيكر · صورة بعد المعاينة) */
  addReady: (a: Attachment, key?: string) => void
  remove: (id: string) => void
  retry: (id: string) => void
  clear: (key?: string) => void
  /** هل ما زال شيءٌ يُرفع؟ */
  busy: (key?: string) => boolean
  /** المرفقات الجاهزة للإرسال بالترتيب */
  ready: (key?: string) => Attachment[]
  failed: (key?: string) => number
  /** عدد ما في الصينية (أيّاً كانت حالته) */
  count: (key?: string) => number
}

const newId = () => `at-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
const mb = (n: number) => Math.round(n / 1024 / 1024)

export function useAttachTray(opts: AttachTrayOptions = {}): AttachTray {
  const max = opts.max ?? MAX_ATTACHMENTS
  const maxBytes = opts.maxBytes ?? 25 * 1024 * 1024
  const prefix = opts.namePrefix || 'att'
  const [items, setItems] = useState<TrayItem[]>([])
  const itemsRef = useRef<TrayItem[]>([])
  itemsRef.current = items

  // 🧹 معاينات blob: تُحرَّر عند الإزالة وعند مغادرة الشاشة
  useEffect(() => () => {
    for (const it of itemsRef.current) if (it.previewUrl) URL.revokeObjectURL(it.previewUrl)
  }, [])

  const patch = useCallback((id: string, p: Partial<TrayItem>) => {
    setItems(list => list.map(it => it.id === id ? { ...it, ...p } : it))
  }, [])

  const upload = useCallback((it: TrayItem) => {
    if (!it.file) return
    const safe = it.name.replace(/[^\w.\-]+/g, '_').slice(-80) || 'file'
    uploadBlobWithProgress(it.file, `${prefix}-${Date.now()}-${safe}`, f => patch(it.id, { progress: Math.min(0.99, f) }))
      .then(url => {
        if (!url || url.startsWith('data:')) throw new Error('upload_failed')
        patch(it.id, { status: 'done', progress: 1, url, error: undefined })
      })
      .catch(e => patch(it.id, { status: 'error', error: e instanceof Error ? e.message : 'upload_failed' }))
  }, [patch, prefix])

  const add = useCallback((files: File[] | FileList | null | undefined, key = '') => {
    const list = Array.from(files || [])
    if (!list.length) return 0
    const have = itemsRef.current.filter(it => it.key === key).length
    const room = Math.max(0, max - have)
    if (!room) { toast.error(`الحد الأقصى ${max} مرفقات في المرة الواحدة`); return 0 }
    const tooBig = list.filter(f => f.size > maxBytes)
    if (tooBig.length) toast.error(`${tooBig.length === 1 ? `«${tooBig[0].name}»` : `${tooBig.length} ملفات`} أكبر من ${mb(maxBytes)}MB — للأكبر أرسل رابط Drive`)
    const ok = list.filter(f => f.size <= maxBytes)
    if (ok.length > room) toast.error(`أُضيف ${room} فقط — الحد الأقصى ${max} مرفقات`)
    const take = ok.slice(0, room)
    const fresh: TrayItem[] = take.map(f => {
      const kind = kindOfFile(f.type, f.name)
      return {
        id: newId(), key, name: f.name || 'ملف', size: f.size, kind,
        previewUrl: kind === 'image' || kind === 'video' ? URL.createObjectURL(f) : undefined,
        progress: 0, status: 'uploading', file: f,
      }
    })
    if (!fresh.length) return 0
    itemsRef.current = [...itemsRef.current, ...fresh]
    setItems(cur => [...cur, ...fresh])
    fresh.forEach(upload)
    return fresh.length
  }, [max, maxBytes, upload])

  const addReady = useCallback((a: Attachment, key = '') => {
    const have = itemsRef.current.filter(it => it.key === key).length
    if (have >= max) { toast.error(`الحد الأقصى ${max} مرفقات في المرة الواحدة`); return }
    const it: TrayItem = {
      id: newId(), key, name: a.name || 'ملف', size: a.size, kind: a.kind || kindOfFile('', a.name),
      progress: 1, status: 'done', url: a.url,
    }
    itemsRef.current = [...itemsRef.current, it]
    setItems(cur => [...cur, it])
  }, [max])

  const remove = useCallback((id: string) => {
    const it = itemsRef.current.find(x => x.id === id)
    if (it?.previewUrl) URL.revokeObjectURL(it.previewUrl)
    itemsRef.current = itemsRef.current.filter(x => x.id !== id)
    setItems(cur => cur.filter(x => x.id !== id))
  }, [])

  const retry = useCallback((id: string) => {
    const it = itemsRef.current.find(x => x.id === id)
    if (!it || !it.file) return
    patch(id, { status: 'uploading', progress: 0, error: undefined })
    upload(it)
  }, [patch, upload])

  const clear = useCallback((key = '') => {
    for (const it of itemsRef.current) if (it.key === key && it.previewUrl) URL.revokeObjectURL(it.previewUrl)
    itemsRef.current = itemsRef.current.filter(x => x.key !== key)
    setItems(cur => cur.filter(x => x.key !== key))
  }, [])

  const itemsOf = useCallback((key = '') => items.filter(it => it.key === key), [items])
  const busy = useCallback((key = '') => items.some(it => it.key === key && it.status === 'uploading'), [items])
  const failed = useCallback((key = '') => items.filter(it => it.key === key && it.status === 'error').length, [items])
  const count = useCallback((key = '') => items.filter(it => it.key === key).length, [items])
  const ready = useCallback((key = '') => items
    .filter(it => it.key === key && it.status === 'done' && it.url)
    .map(it => ({ url: it.url!, name: it.name, kind: it.kind, ...(it.size ? { size: it.size } : {}) })), [items])

  return { itemsOf, add, addReady, remove, retry, clear, busy, ready, failed, count }
}
