'use client'
// 📤 طابور الإرسال دون اتصال — شبكةٌ ضعيفة أو مقطوعة لا تُضيّع رسالة: تُحفظ في
// IndexedDB (على هذا الجهاز وحده) وتُرسَل حين يعود الاتصال، بتراجعٍ أُسّي. المنطق
// (متى · ماذا يُسقط · أيّ خطأٍ يُعاد) خالصٌ في `model` ومُختبَر؛ هنا التخزين وحده.
// لا يُحفظ شيءٌ على الخادم قبل وصوله — والرفض النهائي (صلاحية · نوع · حجم) لا يُعاد.
import { outboxDue, outboxFail, type OutboxItem } from './model'

export interface StoredOutbox extends OutboxItem {
  /** الاستعلام بعد `?` (ch · ms · peaks…) */
  query: string
  contentType: string
  headers?: Record<string, string>
  body: Blob | string
  /** للعرض في السجلّ حتى يُرسَل */
  preview?: { ms?: number; text?: string; type: string }
}

const DB = 'ptt-outbox', STORE = 'items'
function open(): Promise<IDBDatabase | null> {
  return new Promise(res => {
    try {
      const r = indexedDB.open(DB, 1)
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'id' }) }
      r.onsuccess = () => res(r.result)
      r.onerror = () => res(null)
    } catch { res(null) }
  })
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | null> {
  const db = await open()
  if (!db) return null
  return new Promise(res => {
    try {
      const t = db.transaction(STORE, mode)
      const req = fn(t.objectStore(STORE))
      t.oncomplete = () => { res(req ? (req.result as T) : null); db.close() }
      t.onerror = () => { res(null); db.close() }
    } catch { res(null) }
  })
}
export const outboxAll = async (): Promise<StoredOutbox[]> => ((await tx<StoredOutbox[]>('readonly', s => s.getAll())) || [])
export const outboxPut = (i: StoredOutbox) => tx('readwrite', s => s.put(i))
export const outboxDel = (id: string) => tx('readwrite', s => s.delete(id))

let flushing = false
/** يرسل ما حان وقته — يعيد ما أُرسل (لإضافته للسجلّ) */
export async function outboxFlush(onSent: (i: StoredOutbox, clip: unknown) => void): Promise<number> {
  if (flushing || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 0
  flushing = true
  let n = 0
  try {
    const items = await outboxAll()
    const now = Date.now()
    const { send, drop } = outboxDue(items, now)
    for (const d of drop) await outboxDel(d.id)
    for (const it of send) {
      let status = 0, err = ''
      try {
        const r = await fetch(`${it.api}?${it.query}`, { method: 'POST', headers: { 'content-type': it.contentType, ...(it.headers || {}) }, body: it.body })
        status = r.status
        const j = await r.json().catch(() => ({}))
        if (r.ok && j?.ok) { await outboxDel(it.id); onSent(it, j.clip); n++; continue }
        err = String(j?.error || '')
      } catch { status = 0 }
      const next = outboxFail(it, status, Date.now(), err)
      if (next) await outboxPut({ ...it, ...next })
      else await outboxDel(it.id)
      if (status === 0) break // الشبكة مقطوعة: البقيّة لاحقاً
    }
  } finally { flushing = false }
  return n
}
