// Westeros: Planet's upload helpers, storing chat files in the restaurant's private bucket «ptt» (folder chat/).
// The link handed back is a long-lived signed link (the file itself stays private). Demo: the file as a data link.
import { whenPlanetEnv } from '@planet/lib/env'

const TEN_YEARS = 10 * 365 * 24 * 3600
const safeName = (n: string) => (n || 'file').replace(/[^\w.\-]+/g, '_').slice(-80)
const asDataUrl = (blob: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(blob) })

export async function uploadBlob(blob: Blob, name: string): Promise<string> {
  const e = await whenPlanetEnv()
  if (e.demo) return asDataUrl(blob)
  const d = new Date()
  const path = `${e.restaurantId}/chat/${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}/${crypto.randomUUID()}-${safeName(name)}`
  const b = e.client.storage.from('ptt')
  const up = await b.upload(path, blob, { contentType: blob.type || 'application/octet-stream', upsert: false })
  if (up.error) throw new Error(up.error.message || 'upload_failed')
  const s = await b.createSignedUrl(path, TEN_YEARS)
  if (s.error || !s.data?.signedUrl) throw new Error('upload_failed')
  return s.data.signedUrl
}

export async function uploadBlobWithProgress(blob: Blob, name: string, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<string> {
  if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' })
  onProgress?.(0.05)
  const url = await uploadBlob(blob, name)
  onProgress?.(1)
  return url
}

export async function uploadDataUrl(dataUrl: string, name: string, onError?: (msg: string) => void): Promise<string> {
  try {
    if (dataUrl?.startsWith('data:')) return await uploadBlob(await (await fetch(dataUrl)).blob(), name)
    return dataUrl
  } catch (e) { onError?.(e instanceof Error ? e.message : 'upload_failed'); return dataUrl }
}

export const isUploadAbort = (e: unknown): boolean => e instanceof Error && e.name === 'AbortError'
export async function uploadAnyFile(file: File | Blob, name?: string): Promise<string> { return uploadBlob(file, name || (file as File).name || 'file') }
