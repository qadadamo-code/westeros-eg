'use client'
import '@planet/i18n/parts/shellx.ar'  // ⚡ نصوص الهيكل الخفيفة (build_shellx) — لا الجزء الكبير
// 📸 كاميرا الستوري — واجهة كاملة الشاشة على نمط تطبيقات الستوري.
//
// 🪞 **قاعدة المرآة**: الكاميرا الأمامية تُعرض معكوسة أفقياً كالمرآة تماماً.
// البثّ الخام يُظهرك كما يراك الآخرون، فحين تحرّك رأسك يميناً يذهب يساراً على
// الشاشة — إحساس مقلوب يربك كل من يصوّر نفسه. والأهم: **المعاينة والناتج
// متطابقان** — نعكس الرسم على الـcanvas أيضاً (والفيديو يُعاد ترميزه معكوساً)،
// وإلا صوّر المستخدم شيئاً ونُشر غيره. النصوص تُرسم بعد إلغاء العكس فلا تنقلب.
import { useEffect, useRef, useState } from 'react'
import { Camera, Video, X, SwitchCamera, RotateCcw, Send, FlipHorizontal2, Loader2, Sparkles, Lock } from 'lucide-react'
import toast from 'react-hot-toast'
import { cn } from '@planet/utils/cn'
import { detectDir } from '@planet/lib/textDir'
import { useOverlayKeys } from '@planet/hooks/useOverlayKeys'
import { tNow } from '@planet/i18n/client'
import '@planet/i18n/parts/misc.ar.d/mxCamera'

export type CameraCaptureKind = 'image' | 'video'

interface Caption { id: string; text: string; color: string; pos: 'top' | 'middle' | 'bottom' }
const CAPTION_COLORS = ['#ffffff', '#fde047', '#fb7185', '#34d399', '#60a5fa', '#c084fc']
const STICKERS = ['🔥', '❤️', '😂', '👏', '✅', '⭐', '🎉', '💯']

/**
 * 🎞️ صيغة التسجيل — سببُ «المعاينة شاشة سوداء».
 *
 * `MediaRecorder` بلا تحديد يختار غالباً `video/webm`، **وسفاري على الآيفون لا
 * تشغّل webm إطلاقاً**. فالتسجيل ينجح والملف سليم، لكن عنصر الفيديو لا يعرف
 * فكّه فيعرض سواداً بلا خطأ ظاهر. نسأل المتصفح عمّا يدعمه فعلاً ونختار الأول.
 */
const RECORD_TYPES = [
  // 🎯 H.264 بأسماء RFC 6381 أولاً — كروم (١٢٦+) يعرفها بهذا الاسم لا بـ`h264`،
  // فكان يسقط إلى webm: ستوريٌ من أندرويد لا يشغّلها آيفونٌ أقدم من iOS 17.4
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1',
  'video/mp4;codecs=h264,aac',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
]
function pickRecordType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined
  return RECORD_TYPES.find(t => { try { return MediaRecorder.isTypeSupported(t) } catch { return false } })
}
const recorderOptions = (): MediaRecorderOptions => {
  const mimeType = pickRecordType()
  return mimeType ? { mimeType } : {}
}
/** امتداد الملف يتبع الصيغة الفعلية — الاسم الخاطئ يربك المشغّلات والتخزين */
const extOf = (mime: string) => (mime.includes('mp4') ? 'mp4' : 'webm')

/**
 * 📸 ما خرج من الكاميرا — **Blob لا نصّ**.
 *
 * كان كل مسار يحوّل الناتج إلى `data:` قبل تسليمه: على فيديو من الجوال يعني
 * ذلك ثوانيَ طويلة يتجمّد فيها الجهاز **قبل أن تظهر المعاينة أصلاً**، وحجماً
 * أكبر بالثلث، وذاكرةً تحمل الملف كنصّ كامل. والمعاينة نفسها لا تعمل: لا
 * متصفح يشغّل `<video src="data:video/…">`.
 * الآن يُسلَّم الـBlob كما هو — المعاينة فورية، والرفع ثنائيّ مباشر.
 */
export interface CameraShot {
  blob: Blob
  /** رابط blob للعرض — يُشغَّل ويُبحَث فيه كملفٍ حقيقي */
  previewUrl: string
  name: string
  kind: CameraCaptureKind
  /** عرض ÷ ارتفاع الناتج — ليُعرض بمقاسه لا بمقاس الإطار */
  ratio?: number
}

/** `canvas.toBlob` بوعد — أخفّ من `toDataURL` وأقرب لِما نحتاجه فعلاً */
function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((res, rej) =>
    canvas.toBlob(b => (b ? res(b) : rej(new Error('canvas_blob_failed'))), type, quality))
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

export function CameraCaptureModal({
  open,
  onClose,
  onCapture,
}: {
  open: boolean
  onClose: () => void
  onCapture: (shot: CameraShot) => void | Promise<void>
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  /** بثّ فيديو بديل عند قلب الكاميرا أثناء التسجيل — بلا صوت، فالصوت الأصلي
   *  في `streamRef` يبقى متصلاً بالمسجّل طوال الوقت بلا انقطاع */
  const videoOnlyStreamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const [ready, setReady] = useState(false)
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState('')
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user')
  /** لحظة آخر نقرة على المعاينة — أساس كشف النقر المزدوج. `useRef` لا كائن
   *  عادي: الكائن يُعاد إنشاؤه كل رسمة فلا تُقاس المدّة بين نقرتين أبداً. */
  const lastTapRef = useRef(0)
  const [mode, setMode] = useState<CameraCaptureKind>('image')
  // 🔒 الضغط المستمر يسجّل والإفلات يوقف (كواتساب). القفل يحرّر الإصبع ويُبقيه مسجّلاً.
  const [locked, setLocked] = useState(false)
  const holdingRef = useRef(false)
  const cancelRef = useRef(false)
  /** لحظة بدء التسجيل — مرجع المدّة الحقيقي بدل عدّاد الثواني المتأخّر */
  const startedAtRef = useRef(0)
  // 🪞 المرآة افتراضياً للأمامية فقط — الخلفية تصوّر مشهداً أمامك لا وجهك
  const [mirrorOn, setMirrorOn] = useState(true)
  const mirrored = mirrorOn && facingMode === 'user'
  const mirroredRef = useRef(mirrored)
  mirroredRef.current = mirrored
  // النسبة وقت بدء التسجيل — الإطار قد يتغيّر بتدوير الجهاز أثناء التصوير
  const ratioRef = useRef(9 / 16)

  // 🔍 التقريب بالسحب أثناء التسجيل: أصبعك على زرّ التسجيل، تسحبه لأعلى فيقرب
  // ولأسفل فيبعد — كما في إنستغرام وتيك توك. نحاول أولاً تقريب **العدسة**
  // نفسها (أدقّ وبلا فقدان جودة)، وإن لم تدعمه الكاميرا (سفاري لا يدعمه
  // غالباً) نقرّب **رقمياً** بقصّ مركز الإطار — والمعاينة والناتج متطابقان.
  const MAX_ZOOM = 4
  const [zoom, setZoom] = useState(1)
  const zoomRef = useRef(1)
  zoomRef.current = zoom
  const dragStartY = useRef<number | null>(null)
  const dragStartZoom = useRef(1)
  const opticalRef = useRef<{ min: number; max: number } | null>(null)
  /** موضع زرّ القفل على الشاشة — يُقاس أثناء السحب لتفعيل «اسحب لتقفل» */
  const lockBtnRef = useRef<HTMLButtonElement>(null)
  // 🤏 القرصة بإصبعين على المعاينة — أشهر إيماءة تقريب وأقربها للبديهة، وتعمل
  // قبل التسجيل وأثناءه وفي وضع الصورة معاً. السحب على زرّ الغالق يبقى كما هو
  // لمن يصوّر بإصبع واحد.
  // 🛑 **فوق الخروج المشروط** (`if (!open) return null`) لا تحته — وإلا رأى
  // React عدد هوكاتٍ مختلفاً بين رسمتين ورمى. يُفحص آلياً في `scratchpad`.
  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null)
  const activePointers = useRef(new Map<number, { x: number; y: number }>())

  /** يقرأ قدرة العدسة على التقريب — يُستدعى بعد فتح البثّ */
  const readZoomCapability = (stream: MediaStream) => {
    try {
      const track = stream.getVideoTracks()[0]
      const caps = (track?.getCapabilities?.() || {}) as any
      opticalRef.current = caps.zoom ? { min: caps.zoom.min ?? 1, max: caps.zoom.max ?? 1 } : null
    } catch { opticalRef.current = null }
  }

  const applyZoom = (next: number) => {
    const z = Math.min(MAX_ZOOM, Math.max(1, next))
    setZoom(z)
    const optical = opticalRef.current
    const track = activeVideoTrack()
    if (!optical || !track) return   // رقميّ فقط — القصّ يتكفّل بالباقي
    // نُسقط ١..MAX على مدى العدسة الحقيقي
    const target = optical.min + ((z - 1) / (MAX_ZOOM - 1)) * (optical.max - optical.min)
    try { track.applyConstraints({ advanced: [{ zoom: target } as any] }) } catch { /* لا تدعمه */ }
  }

  // 🖼️ معاينة قبل النشر: يلتقط/يسجّل، ثم يراجع ويضيف نص/ستيكر، ولا يُرسل شيء إلا بالضغط على "نشر"
  // 🔴 القصّ والمرآة يُخبَزان في الملف وقت الالتقاط/التسجيل نفسه (انظر
  // `capturePhoto` و`startRecording`) — فلا حاجة لعلَم مرآة يُعاد تطبيقه هنا
  const [captured, setCaptured] = useState<{ url: string; kind: CameraCaptureKind; ratio: number } | null>(null)
  /** المعاينة تبدأ مكتومة (شرط التشغيل التلقائي) وتُفتح بضغطة — لا بلا صوت أبداً */
  const [previewMuted, setPreviewMuted] = useState(true)
  const [captions, setCaptions] = useState<Caption[]>([])
  const [captionDraft, setCaptionDraft] = useState('')
  const [captionColor, setCaptionColor] = useState(CAPTION_COLORS[0])
  const [publishing, setPublishing] = useState(false)
  // معاينة تعذّر فكّ ترميزها — نقولها صراحةً بدل شاشة سوداء بلا تفسير
  const [previewBroken, setPreviewBroken] = useState(false)
  const previewVideoRef = useRef<HTMLVideoElement>(null)
  // 📐 إطار المعاينة — نسبته هي ما أطّره المصوّر، وهي ما يجب أن يخرج
  const stageRef = useRef<HTMLDivElement>(null)

  const startStream = async (mode: 'user' | 'environment') => {
    setError('')
    setReady(false)
    try {
      streamRef.current?.getTracks().forEach(t => t.stop())
      videoOnlyStreamRef.current?.getTracks().forEach(t => t.stop())
      videoOnlyStreamRef.current = null
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: mode }, audio: true })
      streamRef.current = stream
      readZoomCapability(stream)
      setZoom(1)
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play().catch(() => {})
      }
      setReady(true)
    } catch {
      setError(tNow('mxCamera.denied'))
    }
  }

  /** أيّ مسار فيديو حيّ الآن — الأصلي أو البديل بعد قلبٍ أثناء التسجيل */
  const activeVideoTrack = () => (videoOnlyStreamRef.current || streamRef.current)?.getVideoTracks()[0]

  useEffect(() => {
    if (!open) return
    setCaptured(null); setCaptions([]); setCaptionDraft(''); setPublishing(false); setElapsed(0); setPreviewBroken(false); setPreviewMuted(true)
    startStream(facingMode)
    return () => {
      recorderRef.current?.stop()
      recorderRef.current = null
      streamRef.current?.getTracks().forEach(t => t.stop())
      streamRef.current = null
      videoOnlyStreamRef.current?.getTracks().forEach(t => t.stop())
      videoOnlyStreamRef.current = null
      setRecording(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // عدّاد التسجيل — يطمئن المصوّر أنه يسجّل فعلاً وكم مضى
  useEffect(() => {
    if (!recording) return
    setElapsed(0)
    const t = setInterval(() => setElapsed(e => e + 1), 1000)
    return () => clearInterval(t)
  }, [recording])

  useOverlayKeys(open, { onClose: () => onClose() })

  if (!open) return null

  /**
   * 🔄 قلب الكاميرا — حتى أثناء التسجيل، لا بعد إيقافه.
   *
   * المسجّل لا يسجّل من الكاميرا مباشرة بل من قناة تمرير (canvas) ترسم كل
   * إطار من `videoRef` الحيّ أياً كان مصدره الآن (انظر `startRecording`) —
   * فتبديل `srcObject` هنا ينعكس تلقائياً في التسجيل بلا لمس المسجّل نفسه.
   * الصوت لا يتبدّل أبداً: بثٌ منفصل بلا صوت للفيديو البديل وحده، فلا ينقطع
   * صوت المسجّل ولا يحتاج إعادة طلب إذن المايك.
   */
  const switchCamera = async () => {
    const next = facingMode === 'user' ? 'environment' : 'user'
    if (recording) {
      try {
        const newStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next } })
        if (videoRef.current) {
          videoRef.current.srcObject = newStream
          await videoRef.current.play().catch(() => {})
        }
        readZoomCapability(newStream)
        const old = videoOnlyStreamRef.current
        videoOnlyStreamRef.current = newStream
        setFacingMode(next)
        old?.getTracks().forEach(t => t.stop())
      } catch {
        toast.error(tNow('mxCamera.switchFailed'))
      }
      return
    }
    setFacingMode(next)
    startStream(next)
  }

  /**
   * 👆👆 نقرتان على المعاينة تبدّلان الكاميرا — كما في إنستغرام وسناب.
   *
   * زرّ التبديل وحده لا يكفي: أثناء الضغط المستمر على زرّ التصوير يكون الإبهام
   * مشغولاً، فالوصول إلى زرٍّ في الزاوية يعني ترك زرّ التصوير. والنقرتان على
   * الشاشة نفسها في متناول الإصبع الآخر.
   *
   * ⚠️ نميّزها عن النقرة المفردة بمهلة قصيرة، وإلا صار كل لمسٍ للمعاينة يبدّل
   * الكاميرا بلا قصد.
   */
  const onPreviewTap = () => {
    // 🤏 قرصةٌ بإصبعين ليست نقرتين على المعاينة — لا تقلب الكاميرا أثناء التقريب
    if (activePointers.current.size > 1 || pinchRef.current) { lastTapRef.current = 0; return }
    const now = Date.now()
    if (now - lastTapRef.current < 300) {
      lastTapRef.current = 0
      switchCamera()
    } else {
      lastTapRef.current = now
    }
  }

  /** يعكس الرسم أفقياً حين تكون المرآة فعّالة — ليطابق الناتجُ ما رآه المصوّر */
  const applyMirror = (ctx: CanvasRenderingContext2D, w: number, on: boolean) => {
    if (!on) return
    ctx.translate(w, 0)
    ctx.scale(-1, 1)
  }

  /**
   * 📐 القصّ المطابق للمعاينة.
   *
   * المعاينة تعرض البثّ بـ`object-cover` داخل إطار طولي، والكاميرا تعطي إطاراً
   * عرضياً (١٢٨٠×٧٢٠ على أغلب اللابتوبات). فمن يصوّر «بالطول» يرى مشهداً طولياً
   * ويخرج له ملف عرضيّ فيه ما لم يره أصلاً — وهذا ما شكا منه المستخدم.
   * نحسب هنا نفس القصّ الذي يفعله `object-cover` بصرياً: نأخذ من منتصف الإطار
   * مستطيلاً بنسبة الإطار المعروض، فيخرج الملف مطابقاً لما رآه تماماً.
   */
  const coverCrop = (vw: number, vh: number, targetRatio: number, zoomFactor = 1) => {
    const srcRatio = vw / vh
    let sw: number, sh: number
    if (srcRatio > targetRatio) { sh = vh; sw = Math.round(vh * targetRatio) }
    else { sw = vw; sh = Math.round(vw / targetRatio) }
    // 🔍 التقريب الرقمي: نافذة أصغر من منتصف الإطار تُمدَّد على كامل الناتج.
    // يُطبَّق فقط حين لا تدعم العدسة التقريب — وإلا حُسب التقريب مرتين.
    const z = opticalRef.current ? 1 : Math.min(MAX_ZOOM, Math.max(1, zoomFactor))
    sw = Math.round(sw / z)
    sh = Math.round(sh / z)
    return { sx: Math.round((vw - sw) / 2), sy: Math.round((vh - sh) / 2), sw, sh }
  }

  /** نسبة إطار المعاينة الآن (عرض ÷ ارتفاع) — وإن تعذّرت فنسبة الستوري المعتادة */
  const stageRatio = () => {
    const el = stageRef.current
    if (el && el.clientWidth > 0 && el.clientHeight > 0) return el.clientWidth / el.clientHeight
    return 9 / 16
  }

  const capturePhoto = () => {
    const video = videoRef.current
    if (!video) return
    const vw = video.videoWidth || 720
    const vh = video.videoHeight || 1280
    const { sx, sy, sw, sh } = coverCrop(vw, vh, stageRatio(), zoomRef.current)
    const canvas = document.createElement('canvas')
    canvas.width = sw
    canvas.height = sh
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    applyMirror(ctx, canvas.width, mirrored)
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    // الصورة صارت معكوسة ومقصوصة داخل الملف نفسه، فلا تُعالج مرة أخرى بالعرض
    //
    // 🐞 **ولا يجوز أن يفشل هذا صامتاً.** كان `void toBlob(...).then(...)` بلا
    // `catch`: فإن ردّ المتصفح بـ`null` (يحدث على بعض أجهزة iOS ومع ذاكرة
    // ضاغطة) لا يُضبَط `captured` أبداً — فتبقى الكاميرا الحيّة معروضة، ويرى
    // المصوّر **وجهه يتحرّك** بدل اللقطة ويظنّ أن المعاينة معطّلة.
    // الآن: بديلٌ فوري (`toDataURL`) عند الفشل، ورسالة صريحة إن سقط الاثنان.
    void canvasBlob(canvas, 'image/jpeg', 0.92)
      .then(b => setCaptured({ url: URL.createObjectURL(b), kind: 'image', ratio: sw / sh }))
      .catch(() => {
        try {
          const url = canvas.toDataURL('image/jpeg', 0.92)
          if (!url || url.length < 100) throw new Error('empty')
          setCaptured({ url, kind: 'image', ratio: sw / sh })
        } catch {
          toast.error(tNow('mxCamera.snapFailed'))
        }
      })
  }

  /**
   * 🎥 التسجيل من قناة تمرير (canvas) لا من الكاميرا مباشرة.
   *
   * لماذا: تسجيلٌ مباشر من بثّ الكاميرا يربط المسجّل بمسار (track) بعينه —
   * وقفه لقلب الكاميرا يقطع التسجيل. الرسم على canvas كل إطار من `videoRef`
   * الحيّ يفصل المصدر عن المسجّل: تبديل الكاميرا يبدّل ما يُرسم فحسب، والمسجّل
   * لا يعرف ولا يتأثر. وبهذا أيضاً القصّ والمرآة يُخبَزان وقت التسجيل نفسه —
   * لا حاجة لتمريرة إعادة ترميز كاملة بعد التسجيل إلا لإضافة تسميات فقط.
   */
  const startRecording = () => {
    const stream = streamRef.current
    const video = videoRef.current
    if (!stream || !video) return
    try {
      chunksRef.current = []
      startedAtRef.current = Date.now()
      ratioRef.current = stageRatio()

      const vw0 = video.videoWidth || 720
      const vh0 = video.videoHeight || 1280
      // حجم الخرج ثابتٌ طوال التسجيل (كما لو كان التقريب ١×) — تغييره كل إطار
      // مع تغيّر الزوم قد يُعطّل بعض المسجّلات؛ التقريب يُرسَم بالتمديد داخل
      // هذا الحجم الثابت بدل تصغيره
      const base = coverCrop(vw0, vh0, ratioRef.current, 1)
      const canvas = document.createElement('canvas')
      canvas.width = base.sw
      canvas.height = base.sh
      const ctx = canvas.getContext('2d')
      if (!ctx) { toast.error(tNow('mxCamera.recFailed')); return }

      const outStream = (canvas as unknown as { captureStream: (fps: number) => MediaStream }).captureStream(30)
      const audioTrack = stream.getAudioTracks()[0]
      if (audioTrack) outStream.addTrack(audioTrack)

      let raf = 0
      const draw = () => {
        const v = videoRef.current
        if (v && v.videoWidth) {
          const { sx, sy, sw, sh } = coverCrop(v.videoWidth, v.videoHeight, ratioRef.current, zoomRef.current)
          applyMirror(ctx, canvas.width, mirroredRef.current)
          ctx.drawImage(v, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
          ctx.setTransform(1, 0, 0, 1, 0, 0)
        }
        raf = requestAnimationFrame(draw)
      }
      draw()

      const mr = new MediaRecorder(outStream, recorderOptions())
      recorderRef.current = mr
      mr.ondataavailable = ev => { if (ev.data.size) chunksRef.current.push(ev.data) }
      mr.onstop = () => {
        cancelAnimationFrame(raf)
        // ضغطة خاطئة قصيرة: لا معاينة ولا ملف — نعود للكاميرا كما كنّا
        if (cancelRef.current) { cancelRef.current = false; chunksRef.current = []; return }
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'video/webm' })
        // 🛑 تسجيلٌ فارغ لا يُعرض معاينةً كاذبة ولا يعود للكاميرا صامتاً:
        // الصمت هنا هو ما جعل المصوّر يرى نفسه حيّاً ويظنّ المعاينة معطّلة.
        if (!blob.size) {
          toast.error(tNow('mxCamera.nothing'))
          return
        }
        // القصّ والمرآة مخبوزان فعلياً في الملف الآن — لا حاجة لعكسٍ إضافي بالعرض
        setCaptured({ url: URL.createObjectURL(blob), kind: 'video', ratio: canvas.width / canvas.height })
      }
      mr.start()
      setRecording(true)
    } catch {
      toast.error(tNow('mxCamera.recFailed'))
    }
  }
  const stopRecording = () => {
    recorderRef.current?.stop()
    recorderRef.current = null
    setRecording(false)
    setLocked(false)
    holdingRef.current = false
  }

  // ── 👇 سلوك زرّ الغالق: ضغطة للصورة، وضغط مستمر للفيديو ──────────────────
  //
  // 🔴 **السحب للتقريب يُسلَّح دائماً — في وضع الصورة كما الفيديو.** كان
  // `shutterDown` يخرج مبكراً عند `mode === 'image'` قبل أن يضبط نقطة السحب،
  // فلا يُسلَّح شيء ويخرج `shutterMove` فوراً: التقريب **ميّت تماماً في وضع
  // الصورة**. والتسجيل وحده هو ما يجب أن يقتصر على وضع الفيديو، لا التقريب.
  const shutterDown = (clientY: number) => {
    dragStartY.current = clientY
    dragStartZoom.current = zoomRef.current
    if (mode === 'image' || recording) return
    holdingRef.current = true
    startRecording()
  }

  /**
   * السحب لأعلى يقرّب ولأسفل يبعّد — و**السحب نحو زرّ القفل** يقفل التسجيل
   * فوراً بنفس الإصبع، بلا حاجة لرفعه وإعادة الضغط بإصبع ثانٍ.
   *
   * 🔴 المدى ٢٠٠px لكامل التقريب: كان ١٦٠ (سريعاً يقفز بأقلّ سحبة) فجُعل ٣٦٠
   * — وهو بعيدٌ جداً عن متناول الإبهام على الجوال، فبدا وكأن التقريب «بطل
   * يشتغل». ٢٠٠px سحبةُ إبهامٍ واحدة مريحة.
   */
  const shutterMove = (clientX: number, clientY: number) => {
    if (dragStartY.current === null) return
    const dy = dragStartY.current - clientY
    applyZoom(dragStartZoom.current + (dy / 200) * (MAX_ZOOM - 1))
    if (recording && !locked && lockBtnRef.current) {
      const r = lockBtnRef.current.getBoundingClientRect()
      if (clientX >= r.left - 12 && clientX <= r.right + 12 && clientY >= r.top - 12 && clientY <= r.bottom + 12) {
        setLocked(true)
      }
    }
  }

  const pinchDistance = () => {
    const pts = [...activePointers.current.values()]
    if (pts.length < 2) return 0
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
  }
  const stagePointerDown = (e: React.PointerEvent) => {
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (activePointers.current.size === 2) pinchRef.current = { dist: pinchDistance(), zoom: zoomRef.current }
  }
  const stagePointerMove = (e: React.PointerEvent) => {
    if (!activePointers.current.has(e.pointerId)) return
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const p = pinchRef.current
    if (!p || activePointers.current.size < 2 || !p.dist) return
    applyZoom(p.zoom * (pinchDistance() / p.dist))
  }
  const stagePointerUp = (e: React.PointerEvent) => {
    activePointers.current.delete(e.pointerId)
    if (activePointers.current.size < 2) pinchRef.current = null
  }
  const shutterUp = () => {
    dragStartY.current = null
    if (mode === 'image') { capturePhoto(); return }
    // الإفلات لا يوقف إن كان مقفولاً — القفل هو ما يفصل الإصبع عن التسجيل
    if (!holdingRef.current || locked) return
    holdingRef.current = false
    // ⏱️ المدّة تُقاس **بالساعة** لا بعدّاد الثواني: العدّاد حالةٌ تُحدَّث كل
    // ثانية، فتسجيلٌ من ١٫٩ ثانية كان يُقرأ «أقلّ من ثانية» ويُلغى بلا سبب
    // مفهوم — يترك المصوّر أمام كاميرا حيّة ظاناً أن المعاينة لا تعمل.
    const heldMs = startedAtRef.current ? Date.now() - startedAtRef.current : 0
    if (heldMs < 900) {
      cancelRef.current = true
      recorderRef.current?.stop()
      recorderRef.current = null
      chunksRef.current = []
      setRecording(false)
      toast(tNow('mxCamera.keepPressing'), { icon: '⏱️' })
      return
    }
    stopRecording()
  }

  const retake = () => {
    setCaptured(null); setCaptions([]); setCaptionDraft(''); setPreviewBroken(false); setPreviewMuted(true)
    startStream(facingMode)
  }

  const addCaption = (text: string) => {
    if (!text.trim()) return
    setCaptions(c => [...c, { id: `cap-${Date.now()}`, text: text.trim(), color: captionColor, pos: 'bottom' }])
    setCaptionDraft('')
  }
  const removeCaption = (id: string) => setCaptions(c => c.filter(x => x.id !== id))
  const cycleCaptionPos = (id: string) => setCaptions(c => c.map(x => x.id === id
    ? { ...x, pos: x.pos === 'top' ? 'middle' : x.pos === 'middle' ? 'bottom' : 'top' } : x))

  const drawCaptions = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const yOf = (pos: Caption['pos']) => pos === 'top' ? h * 0.12 : pos === 'middle' ? h * 0.5 : h * 0.85
    captions.forEach(cap => {
      const fontSize = Math.round(w * 0.07)
      ctx.font = `900 ${fontSize}px 'Segoe UI', Tahoma, Arial, sans-serif`
      ctx.textAlign = 'center'
      // 🔤 الكانفس هنا **منفصلٌ عن الصفحة** فاتجاهه الافتراضي `ltr` — نصٌّ
      // عربيّ فيه أرقام أو لاتيني يُعاد ترتيبه مقلوباً. الاتجاه من المحتوى
      ctx.direction = detectDir(cap.text)
      ctx.lineWidth = fontSize * 0.15
      ctx.strokeStyle = 'rgba(0,0,0,0.65)'
      ctx.fillStyle = cap.color
      const x = w / 2, y = yOf(cap.pos)
      ctx.strokeText(cap.text, x, y)
      ctx.fillText(cap.text, x, y)
    })
  }

  const publishPhoto = async () => {
    if (!captured) return
    setPublishing(true)
    try {
      const img = new Image()
      await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(); img.src = captured.url })
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth; canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0)
      drawCaptions(ctx, canvas.width, canvas.height)
      const blob = await canvasBlob(canvas, 'image/jpeg', 0.92)
      await onCapture({
        blob, previewUrl: URL.createObjectURL(blob),
        name: `camera-photo-${Date.now()}.jpg`, kind: 'image',
        ratio: canvas.width / canvas.height,
      })
      toast.success(tNow('tailUi.published'))
      onClose()
    } finally { setPublishing(false) }
  }

  /**
   * القصّ والمرآة صارا مخبوزَين وقت التسجيل نفسه (`startRecording`) — الملف
   * الخارج من الكاميرا مطابقٌ للمعاينة تماماً بلا أي معالجة إضافية. فالمسار
   * السريع هنا (بلا تسميات) يستعمل الملف كما هو، بلا إعادة ترميز إطلاقاً.
   * إعادة الترميز الوحيدة اللازمة الآن هي لحرق التسميات فقط عند وجودها.
   */
  const publishVideo = async () => {
    if (!captured) return
    setPublishing(true)
    try {
      if (!captions.length) {
        const blob = await (await fetch(captured.url)).blob()
        await onCapture({
          blob, previewUrl: URL.createObjectURL(blob),
          name: `camera-video-${Date.now()}.${extOf(blob.type || '')}`, kind: 'video', ratio: captured.ratio,
        })
        toast.success(tNow('tailUi.published')); onClose(); return
      }
      if (!previewVideoRef.current) return
      const srcVideo = previewVideoRef.current
      srcVideo.currentTime = 0
      await new Promise<void>(res => { srcVideo.onloadedmetadata = () => res(); if (srcVideo.readyState >= 1) res() })
      const vw = srcVideo.videoWidth || 720
      const vh = srcVideo.videoHeight || 1280
      const canvas = document.createElement('canvas')
      canvas.width = vw
      canvas.height = vh
      const ctx = canvas.getContext('2d')!
      const outStream = (canvas as unknown as { captureStream: (fps: number) => MediaStream }).captureStream(30)
      const mr = new MediaRecorder(outStream, recorderOptions())
      const outChunks: Blob[] = []
      mr.ondataavailable = ev => { if (ev.data.size) outChunks.push(ev.data) }
      // 🎬 الناتج **Blob** لا نصّ base64: التحويل كان يُجمّد الجوال ثوانيَ طويلة
      // قبل أن تظهر المعاينة أصلاً (والمستخدم يظنّها معطّلة)، ويضاعف الحجم الثلث.
      const done = new Promise<Blob>(res => {
        mr.onstop = () => res(new Blob(outChunks, { type: mr.mimeType || 'video/webm' }))
      })
      let raf = 0
      const draw = () => {
        ctx.drawImage(srcVideo, 0, 0, canvas.width, canvas.height)
        drawCaptions(ctx, canvas.width, canvas.height)
        if (!srcVideo.paused && !srcVideo.ended) raf = requestAnimationFrame(draw)
      }
      srcVideo.onended = () => { cancelAnimationFrame(raf); mr.stop() }
      mr.start()
      await srcVideo.play()
      draw()
      const outBlob = await done
      await onCapture({
        blob: outBlob, previewUrl: URL.createObjectURL(outBlob),
        name: `camera-video-${Date.now()}.${extOf(mr.mimeType || '')}`, kind: 'video',
        ratio: canvas.width / canvas.height,
      })
      toast.success(tNow('tailUi.published'))
      onClose()
    } catch {
      toast.error(tNow('mxCamera.prepFailed'))
    } finally { setPublishing(false) }
  }

  const flipCls = 'scale-x-[-1]'
  const glass = 'bg-white/10 hover:bg-white/20 active:scale-95 backdrop-blur-md text-white border border-white/15 transition-all'

  return (
    <div className="fixed inset-0 z-[100000] bg-slate-950/80 backdrop-blur-md flex items-center justify-center sm:p-4">
      <div className="relative w-full h-full sm:h-auto sm:max-w-[400px] sm:rounded-[2rem] overflow-hidden bg-black sm:shadow-[0_25px_80px_-15px_rgba(0,0,0,.8)] sm:ring-1 sm:ring-white/10">
        {/* 🎥 المسرح — الكاميرا تملأ الإطار والأدوات تطفو فوقها */}
        <div ref={stageRef}
          onPointerDown={captured ? undefined : stagePointerDown}
          onPointerMove={captured ? undefined : stagePointerMove}
          onPointerUp={captured ? undefined : stagePointerUp}
          onPointerCancel={captured ? undefined : stagePointerUp}
          onPointerLeave={captured ? undefined : stagePointerUp}
          className="relative w-full h-full sm:h-auto sm:aspect-[9/16] bg-slate-950 overflow-hidden flex items-center justify-center touch-none">
          {!captured ? (
            error ? (
              <div className="px-8 text-center space-y-3">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-white/10 grid place-items-center"><Camera className="w-7 h-7 text-white/70" /></div>
                <p className="text-sm text-white/80 leading-relaxed">{error}</p>
                <button onClick={() => startStream(facingMode)} className="px-4 py-2 rounded-xl bg-white text-slate-900 text-sm font-black">{tNow('tailUi.retry2')}</button>
              </div>
            ) : (
              <>
                <video ref={videoRef} muted playsInline autoPlay
                  onPointerUp={onPreviewTap}
                  style={opticalRef.current ? undefined : { transform: `scale(${zoom})${mirrored ? ' scaleX(-1)' : ''}` }}
                  className={cn('w-full h-full object-cover transition-transform duration-150',
                    mirrored && opticalRef.current && flipCls)} />
                {!ready && (
                  <div className="absolute inset-0 grid place-items-center bg-slate-950/60">
                    <Loader2 className="w-7 h-7 text-white/70 animate-spin" />
                  </div>
                )}
              </>
            )
          ) : captured.kind === 'image' ? (
            <img src={captured.url} alt="" className="w-full h-full object-contain" />
          ) : (
            <>
              {/* 🔊 معاينة **حقيقية**: تُشغَّل وتُسمَع وتُبحَث فيها.
                كانت مكتومةً بلا أزرار وتقصّ الأطراف (`object-cover`) — فلا يرى
                المصوّر ما صوّره فعلاً ولا يسمعه، والمعاينة التي لا تريك الملف
                كما هو ليست معاينة. `contain` يُظهر الإطار كاملاً. */}
              <video ref={previewVideoRef} src={captured.url} muted={previewMuted} playsInline autoPlay loop controls
                className="w-full h-full object-contain"
                onLoadedData={e => { setPreviewBroken(false); e.currentTarget.play().catch(() => {}) }}
                onError={() => setPreviewBroken(true)} />
              {previewMuted && !previewBroken && (
                <button onClick={() => { setPreviewMuted(false); previewVideoRef.current?.play().catch(() => {}) }}
                  className="absolute top-16 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-4 py-1.5 text-[0.75rem] font-black text-white backdrop-blur-sm">
                  🔇 اضغط لسماع الصوت
                </button>
              )}
              {previewBroken && (
                <div className="absolute inset-0 grid place-items-center bg-slate-950/80 px-8 text-center">
                  <div>
                    <p className="text-sm font-black text-white">{tNow('mxCamera.cantShow')}</p>
                    <p className="mt-1 text-xs leading-relaxed text-white/70">
                      متصفحك لا يفكّ ترميزه — وقد لا يعرضه غيرك أيضاً.
                      أعد التصوير، أو انشره وتحقّق من ظهوره قبل أن تعتمد عليه.
                    </p>
                    <button onClick={retake}
                      className="mt-3 rounded-full bg-white px-5 py-1.5 text-[0.75rem] font-black text-slate-900">
                      إعادة التصوير
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* تدرّجان علويّ وسفليّ ليقرأ العين الأزرارَ فوق أي مشهد */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/60 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

          {/* الشريط العلوي */}
          <div className="absolute top-0 inset-x-0 p-3 flex items-center justify-between gap-2">
            <button onClick={onClose} className={cn('p-2.5 rounded-full', glass)} aria-label={tNow('tailUi.close')}><X className="w-5 h-5" /></button>
            <div className="flex flex-col items-center gap-1">
              <p className="text-[0.6875rem] font-black text-white/90 drop-shadow">{captured ? tNow('mxCamera.previewBefore') : tNow('mxCamera.newStory')}</p>
              {recording && (
                <span className="flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-0.5 text-[0.6875rem] font-black text-white tabular-nums shadow-lg">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" /> {clock(elapsed)}
                </span>
              )}
            </div>
            {!captured && !error ? (
              <div className="flex gap-1.5">
                {facingMode === 'user' && (
                  <button onClick={() => setMirrorOn(v => !v)}
                    className={cn('p-2.5 rounded-full', mirrorOn ? 'bg-white text-slate-900 border border-white active:scale-95 transition-all' : glass)}
                    title={mirrorOn ? tNow('mxCamera.mirrorOn') : tNow('mxCamera.mirrorOff')}>
                    <FlipHorizontal2 className="w-5 h-5" />
                  </button>
                )}
                <button onClick={switchCamera} disabled={!ready} className={cn('p-2.5 rounded-full disabled:opacity-40', glass)}
                  title={tNow('mxCamera.flip')}>
                  <SwitchCamera className="w-5 h-5" />
                </button>
              </div>
            ) : <span className="w-11" />}
          </div>

          {/* معاينة التسميات فوق الصورة/الفيديو بنفس مواضعها النهائية */}
          {captured && captions.map(cap => (
            <button key={cap.id} onClick={() => cycleCaptionPos(cap.id)}
              className={cn('absolute inset-x-4 text-center font-black text-xl leading-tight',
                cap.pos === 'top' ? 'top-16' : cap.pos === 'middle' ? 'top-1/2 -translate-y-1/2' : 'bottom-40')}
              style={{ color: cap.color, textShadow: '0 2px 8px rgba(0,0,0,.85)' }} title={tNow('mxCamera.movePos')}>
              {cap.text}
            </button>
          ))}

          {/* ⬇️ لوحة التحكم السفلية */}
          <div className="absolute bottom-0 inset-x-0 p-4 pb-6 space-y-3">
            {!captured ? (
              <>
                {/* مبدّل الوضع — شريحة واحدة تنزلق، لا زرّان متنافسان */}
                <div className="mx-auto w-fit rounded-full bg-black/40 backdrop-blur-md border border-white/15 p-1 flex">
                  {([['image', tNow('mxCamera.photo'), Camera], ['video', tNow('mxCamera.video'), Video]] as const).map(([m, label, Icon]) => (
                    <button key={m} onClick={() => !recording && setMode(m)} disabled={recording}
                      className={cn('flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[0.75rem] font-black transition-all disabled:opacity-40',
                        mode === m ? 'bg-white text-slate-900 shadow' : 'text-white/70 hover:text-white')}>
                      <Icon className="w-3.5 h-3.5" /> {label}
                    </button>
                  ))}
                </div>
                {/* زرّ الغالق — ضغطة للصورة، وضغط مستمر للفيديو كما في واتساب */}
                <div className="flex items-center justify-center gap-4">
                  {/* قفل التسجيل: يظهر أثناء الضغط، واسحب نفس الإصبع إليه ليقفل */}
                  <button ref={lockBtnRef} onClick={() => setLocked(true)}
                    className={cn('flex flex-col items-center gap-0.5 rounded-2xl px-3 py-2 text-[0.625rem] font-black transition-all',
                      recording && !locked ? 'opacity-100 bg-white/15 backdrop-blur-md text-white border border-white/20' : 'opacity-0 pointer-events-none')}>
                    <Lock className="w-4 h-4" /> قفل
                  </button>

                  <button
                    // 🔴 بلا التقاط المؤشّر، سحبة التقريب لأعلى تُخرج الإصبع من حدود
                    // الزرّ الدائري (٧٨px) فيطلق `pointerleave` فيوقف التسجيل قبل
                    // أن يصل المستخدم زرّ القفل أصلاً — وهذا ما جعله «لا يعمل».
                    onPointerDown={e => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); shutterDown(e.clientY) }}
                    onPointerMove={e => shutterMove(e.clientX, e.clientY)}
                    onPointerUp={e => { e.preventDefault(); try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId) } catch {}; shutterUp() }}
                    onPointerLeave={() => { if (recording && !locked) shutterUp() }}
                    onPointerCancel={() => { if (recording && !locked) shutterUp() }}
                    onContextMenu={e => e.preventDefault()}
                    onClick={() => { if (mode === 'video' && locked) stopRecording() }}
                    disabled={!ready || !!error}
                    aria-label={mode === 'image' ? tNow('mxCamera.takePhoto') : recording ? tNow('mxCamera.stopRec') : tNow('mxCamera.holdRec')}
                    className="relative w-[78px] h-[78px] rounded-full grid place-items-center disabled:opacity-40 touch-none select-none active:scale-95 transition-transform">
                    <span className={cn('absolute inset-0 rounded-full border-[3px] transition-colors',
                      recording ? 'border-red-500' : 'border-white/90')} />
                    <span className={cn('transition-all duration-200 grid place-items-center',
                      mode === 'video'
                        ? recording
                          ? locked ? 'w-7 h-7 rounded-md bg-red-500' : 'w-9 h-9 rounded-xl bg-red-500'
                          : 'w-[60px] h-[60px] rounded-full bg-red-500'
                        : 'w-[60px] h-[60px] rounded-full bg-white')} />
                    {recording && <span className="absolute inset-0 rounded-full border-[3px] border-red-500 animate-ping" />}
                  </button>

                  {/* موازن بصري ليبقى الغالق في منتصف الشاشة تماماً */}
                  <span className="w-[52px]" />
                </div>
                {/* التقريب يعمل في الوضعين الآن — فمؤشّره لا يقتصر على التسجيل،
                    وضغطُه يعيده ١× بدل سحبةٍ عكسية طويلة */}
                {zoom > 1.02 && (
                  <button onClick={() => applyZoom(1)}
                    className="mx-auto block rounded-full bg-white/15 px-3 py-1 text-[0.6875rem] font-black text-white tabular-nums backdrop-blur-md">
                    🔍 {zoom.toFixed(1)}× · اضغط للإلغاء
                  </button>
                )}
                <p className="text-center text-[0.625rem] text-white/60 font-bold">
                  {mode === 'image'
                    ? tNow('mxCamera.hintPhoto')
                    : recording
                      ? locked ? tNow('mxCamera.hintLocked') : tNow('mxCamera.hintHolding')
                      : tNow('mxCamera.hintVideo')}
                  {mirrored && tNow('mxCamera.mirror')}
                </p>
              </>
            ) : (
              <div className="space-y-2.5">
                {/* ستيكرات سريعة */}
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                  {STICKERS.map(s => (
                    <button key={s} onClick={() => addCaption(s)}
                      className="shrink-0 text-lg w-10 h-10 grid place-items-center rounded-full bg-white/10 backdrop-blur-md border border-white/15 hover:bg-white/20 active:scale-90 transition-all">{s}</button>
                  ))}
                </div>
                {/* نص + ألوانه */}
                <div className="rounded-2xl bg-black/45 backdrop-blur-md border border-white/15 p-2 space-y-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-white/50 shrink-0" />
                    <input value={captionDraft} onChange={e => setCaptionDraft(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && addCaption(captionDraft)}
                      placeholder={tNow('mxCamera.textPh')}
                      className="flex-1 min-w-0 bg-transparent text-sm text-white placeholder:text-white/40 outline-none" />
                    <button onClick={() => addCaption(captionDraft)} disabled={!captionDraft.trim()}
                      className="shrink-0 rounded-full bg-white text-slate-900 px-3 py-1 text-[0.6875rem] font-black disabled:opacity-30">{tNow('mxCamera.add')}</button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {CAPTION_COLORS.map(c => (
                      <button key={c} onClick={() => setCaptionColor(c)}
                        className={cn('w-6 h-6 rounded-full transition-transform', captionColor === c ? 'ring-2 ring-white ring-offset-2 ring-offset-black/50 scale-110' : 'opacity-70')}
                        style={{ background: c }} aria-label={tNow('mxCamera.color', { c })} />
                    ))}
                    {captions.length > 0 && (
                      <div className="flex-1 flex flex-wrap gap-1 justify-end">
                        {captions.map(cap => (
                          <span key={cap.id} className="text-[0.625rem] font-bold bg-white/15 text-white rounded-full px-2 py-0.5 flex items-center gap-1">
                            {cap.text.slice(0, 12)}
                            <button onClick={() => removeCaption(cap.id)} className="text-white/50 hover:text-red-400">✕</button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                {/* إعادة / نشر */}
                <div className="flex items-center gap-2">
                  <button onClick={retake} disabled={publishing}
                    className={cn('flex items-center gap-1.5 rounded-full px-4 py-3 text-sm font-black disabled:opacity-50', glass)}>
                    <RotateCcw className="w-4 h-4" /> إعادة
                  </button>
                  <button onClick={captured.kind === 'image' ? publishPhoto : publishVideo} disabled={publishing}
                    className="flex-1 flex items-center justify-center gap-2 rounded-full bg-gradient-to-l from-amber-400 via-rose-500 to-fuchsia-600 text-white px-4 py-3 text-sm font-black shadow-lg shadow-rose-500/25 disabled:opacity-60 active:scale-[.98] transition-transform">
                    {publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    {publishing ? tNow('mxCamera.preparing') : tNow('mxCamera.publish')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
