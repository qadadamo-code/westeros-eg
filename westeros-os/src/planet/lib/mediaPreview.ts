'use client'
// 🎬🖼️ **معاينات الوسائط كسلاك** — تُصنع في المتصفّح لحظة الإرسال، فلا خادم ولا تحويل:
//   • `videoPosterBlob` — لقطة من الثانية ~٠٫٥ (JPEG ٦٤٠px) تظهر غلافاً فورياً للفيديو في الدردشة
//     قبل أي تحميل، والفيديو نفسه `preload="metadata"` يبدأ بالبثّ عند الضغط (Range من التخزين).
//   • `imageDisplayBlob` — نسخة عرضٍ خفيفة (١٦٠٠px · JPEG ٠٫٨٥) للصورة الكبيرة تظهر فوراً في المحادثة،
//     والأصل يُفتح كاملاً بالضغط. صورةٌ صغيرة أصلاً لا تُنسخ.
// أي فشل (ترميزٌ لا يفكّه المتصفّح · ذاكرة) ⇒ `null` والإرسال يكمل بالأصل كما كان.

const loadVideo = (url: string) => new Promise<HTMLVideoElement>((resolve, reject) => {
  const v = document.createElement('video')
  v.preload = 'auto'; v.muted = true; v.playsInline = true; v.crossOrigin = 'anonymous'
  v.onloadeddata = () => resolve(v)
  v.onerror = () => reject(new Error('video_decode'))
  v.src = url
})

const toJpeg = (canvas: HTMLCanvasElement, q: number) => new Promise<Blob | null>(res => canvas.toBlob(b => res(b), 'image/jpeg', q))

export async function videoPosterBlob(file: Blob, width = 640): Promise<{ blob: Blob; durationSec: number; width?: number; height?: number } | null> {
  const url = URL.createObjectURL(file)
  try {
    const v = await Promise.race([loadVideo(url), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000))])
    const at = Math.min(0.5, (v.duration || 1) / 3)
    await new Promise<void>(res => { v.onseeked = () => res(); v.currentTime = at; setTimeout(res, 3000) })
    const w = Math.min(width, v.videoWidth || width)
    const h = Math.round(w * ((v.videoHeight || 9) / (v.videoWidth || 16)))
    const c = document.createElement('canvas'); c.width = w; c.height = h
    c.getContext('2d')?.drawImage(v, 0, 0, w, h)
    const blob = await toJpeg(c, 0.72)
    return blob ? { blob, durationSec: Math.round(v.duration || 0), ...(v.videoWidth && v.videoHeight ? { width: v.videoWidth, height: v.videoHeight } : {}) } : null
  } catch { return null } finally { URL.revokeObjectURL(url) }
}

export async function imageDisplayBlob(file: Blob, max = 1600, minBytes = 1.2 * 1024 * 1024): Promise<Blob | null> {
  if (file.size < minBytes || /gif|svg/i.test(file.type)) return null
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale)
    c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height)
    bmp.close?.()
    const blob = await toJpeg(c, 0.85)
    return blob && blob.size < file.size ? blob : null
  } catch { return null }
}

/** فيديو قديم بلا غلاف: `#t=0.1` يجعل المتصفّح يرسم أوّل لقطة بدل مربّعٍ أسود */
export const firstFrameSrc = (url: string) => (/#t=/.test(url) ? url : `${url}#t=0.1`)
