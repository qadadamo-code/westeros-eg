'use client'
// 👁️ معاينة قبل النشر — لا شيء يُنشر قبل أن تراه بالضبط كما سيظهر.
//
// ما كان يحدث: اختيار صورة من المعرض أو إنهاء التصوير كان **ينشر فوراً**.
// لا فرصة لترى الفيديو قبل أن يراه الفريق، ولا لتلغي لقطة خرجت مهزوزة،
// ولا لتعرف أن الملف الذي اخترته هو الملف الذي قصدته.
//
// شاشة واحدة تخدم كل المسارات (ستوري · منشور · مرفق محادثة) لأن السؤال
// واحد في الثلاثة: «هل هذا ما تريد إرساله؟». وما يزيد في الستوري (نصوص
// وملصقات وموسيقى) يُعرض في وضع الستوري وحده.
import { useEffect, useMemo, useRef, useState } from 'react'
import { X, Type, Smile, Music2, Music, Trash2, Loader2, Check, Upload, Play, Pause } from 'lucide-react'
import toast from 'react-hot-toast'
import { cn } from '@planet/utils/cn'
import { uploadDataUrl, uploadBlob } from '@planet/lib/upload'
import { useSharedList } from '@planet/hooks/useSharedList'
import {
  type StoryOverlay, type StoryAudio, STICKER_SETS, TEXT_COLORS, TEXT_BGS,
  newTextOverlay, newStickerOverlay, clampOverlay, overlayStyle,
} from '@planet/lib/storyStudio'
import {
  type StoryTrack, STORY_TRACKS_KEY, MAX_TRACK_MB, AUDIO_ACCEPT,
  isAudioFile, readAudioDuration, fmtDuration,
} from '@planet/lib/storyTracks'
import { isHevcRisk } from '@planet/lib/postMedia'
import { looksUndecodable, HEVC_MESSAGE } from '@planet/lib/videoPlayback'
import { confirmDelete } from '@planet/lib/confirmDelete'
import { useOverlayKeys } from '@planet/hooks/useOverlayKeys'
import { useT, tNow } from '@planet/i18n/client'
import '@planet/i18n/parts/design.ar.media'

export interface ReviewItem {
  /**
   * 📦 **مصدر الحقيقة**: الملف نفسه كما خرج من الكاميرا أو المعرض.
   * يُرفع ثنائياً بلا أي تحويل، ومنه تُشتقّ المعاينة. تمريره يعني أن المعاينة
   * تظهر **فوراً** — لا انتظار لتحويلٍ إلى نصّ يجمّد الجهاز ثوانيَ أولاً.
   */
  blob?: Blob
  /** مسار قديم: `data:` — يبقى مدعوماً للمصادر التي لا تملك Blob */
  dataUrl?: string
  /**
   * ⚠️ رابط **blob** للمعاينة. `<video src="data:video/...">` لا يعمل في
   * المتصفحات — لا على الماك ولا على الآيفون: الفيديو يحتاج مجرىً قابلاً
   * للبحث و`data:` ليس كذلك، فتظهر شاشة فارغة **بلا أي حدث خطأ** فلا يُكتشف
   * العطل. الصورة تعمل لأن `<img>` يقبل `data:` وحجمها صغير.
   */
  previewUrl?: string
  name: string
  kind: 'image' | 'video'
  ratio?: number
}

/** ما يُعرض في المعاينة: الـblob أولاً دائماً، والـ`data:` آخر الحلول */
export const reviewSrc = (item: ReviewItem): string => item.previewUrl || item.dataUrl || ''

/**
 * يرفع عنصر المعاينة إلى التخزين — **ثنائياً كلّما أمكن**.
 * كان كل مسار يحوّل الملف إلى base64 ثم يعيد تحويله إلى Blob قبل الرفع:
 * رحلةٌ كاملة بلا فائدة، تكبّر الحمولة الثلث وتجمّد الجوال.
 */
export async function uploadReviewItem(item: ReviewItem): Promise<string> {
  if (item.blob) return uploadBlob(item.blob, item.name)
  if (item.dataUrl) return uploadDataUrl(item.dataUrl, item.name)
  throw new Error('no_media')
}

export interface ReviewResult {
  caption: string
  fit: 'cover' | 'contain'
  overlays: StoryOverlay[]
  audio?: StoryAudio
}

export type ReviewMode = 'story' | 'post' | 'chat'

const MODE_CTA: Record<ReviewMode, string> = {
  get story() { return tNow('dsMediaReview.postStory') },
  get post() { return tNow('dsMediaReview.addToPost') },
  get chat() { return tNow('dsMediaReview.send') },
}

export function MediaReview({ item, mode, byName, canManageTracks, onConfirm, onCancel }: {
  item: ReviewItem
  mode: ReviewMode
  byName: string
  /** رفع مقطع جديد للمكتبة المشتركة — للإدارة */
  canManageTracks?: boolean
  onConfirm: (result: ReviewResult) => Promise<void> | void
  onCancel: () => void
}) {
  const { t } = useT()
  const isStory = mode === 'story'
  const [caption, setCaption] = useState('')
  const [fit, setFit] = useState<'cover' | 'contain'>('contain')
  const [overlays, setOverlays] = useState<StoryOverlay[]>([])
  const [audio, setAudio] = useState<StoryAudio | undefined>()
  const [sheet, setSheet] = useState<null | 'text' | 'sticker' | 'music'>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [broken, setBroken] = useState<boolean | 'codec'>(false)

  const frameRef = useRef<HTMLDivElement>(null)
  const [frameH, setFrameH] = useState(560)
  useEffect(() => {
    const measure = () => setFrameH(frameRef.current?.clientHeight || 560)
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  // إغلاق بمفتاح Escape — الخروج من شاشة ملء الشاشة يجب أن يكون بديهياً
  useOverlayKeys(true, { onClose: () => { if (sheet) setSheet(null); else onCancel() } })

  const setOverlay = (id: string, patch: Partial<StoryOverlay>) =>
    setOverlays(list => list.map(o => (o.id === id ? clampOverlay({ ...o, ...patch }) : o)))
  const removeOverlay = (id: string) => {
    setOverlays(list => list.filter(o => o.id !== id))
    setEditingId(null)
  }

  // سحب الطبقة بالإصبع — الإحداثيات نسبةٌ من الإطار لا بكسلات
  const dragId = useRef<string | null>(null)
  const onPointerDown = (id: string) => (e: React.PointerEvent) => {
    e.stopPropagation()
    dragId.current = id
    setEditingId(id)
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragId.current || !frameRef.current) return
    const r = frameRef.current.getBoundingClientRect()
    setOverlay(dragId.current, {
      x: ((e.clientX - r.left) / r.width) * 100,
      y: ((e.clientY - r.top) / r.height) * 100,
    })
  }
  const endDrag = () => { dragId.current = null }

  const editing = overlays.find(o => o.id === editingId) || null

  const confirm = async () => {
    setSending(true)
    try {
      await onConfirm({
        caption: caption.trim(),
        fit,
        overlays: overlays.filter(o => o.text.trim()).map(clampOverlay),
        audio,
      })
    } finally { setSending(false) }
  }

  return (
    <div className="fixed inset-0 z-[10050] flex flex-col bg-slate-950">
      {/* ── الرأس ── */}
      <header className="flex flex-shrink-0 items-center gap-2 px-3 py-2.5">
        <button onClick={onCancel} aria-label={t('dsMediaReview.cancel')}
          className="grid h-10 w-10 place-items-center rounded-full text-white transition-colors hover:bg-white/10">
          <X className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-black text-white">{t('dsMediaReview.previewBeforePosting')}</p>
          <p className="truncate text-[0.6875rem] text-white/50" dir="ltr">{item.name}</p>
        </div>
        {isStory && (
          <button onClick={() => setFit(f => (f === 'cover' ? 'contain' : 'cover'))}
            className="rounded-full border border-white/20 px-3 py-1.5 text-[0.6875rem] font-bold text-white/80 hover:bg-white/10">
            {fit === 'cover' ? t('dsMediaReview.fillTheFrame') : t('dsMediaReview.originalSize')}
          </button>
        )}
      </header>

      {/* ── المعاينة ── */}
      <div className="flex min-h-0 flex-1 items-center justify-center px-3">
        <div ref={frameRef}
          onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerLeave={endDrag}
          onClick={() => setEditingId(null)}
          style={item.ratio ? { aspectRatio: String(item.ratio) } : undefined}
          className={cn('relative overflow-hidden rounded-2xl bg-black',
            item.ratio ? 'max-h-full max-w-full' : 'h-full w-full max-w-[520px]')}>

          {broken ? (
            <div className="grid h-full w-full place-items-center p-6 text-center">
              <div>
                <p className="text-sm font-black text-white">{t('dsMediaReview.couldntDisplayThisFile')}</p>
                <p className="mt-1 text-xs leading-relaxed text-white/60">
                  {item.kind === 'video' && (broken === 'codec' || isHevcRisk(item.name, item.blob?.type || ''))
                    ? t('dsMediaReview.andIfYouPost', { HEVC_MESSAGE: String(HEVC_MESSAGE) })
                    : t('dsMediaReview.theBrowserDoesntSupport')}
                </p>
              </div>
            </div>
          ) : item.kind === 'video' ? (
            // فيديو **بمشغّل حقيقي**: المعاينة التي لا تُشغَّل ليست معاينة
            // 🔇 يبدأ **مكتوماً** — التشغيل التلقائي بالصوت يرفضه الآيفون فكانت المعاينة
            // إطاراً أسود ثابتاً؛ والصوت بلمسة من أزرار المشغّل. 🎬 وHEVC في كروم:
            // الصوت يعمل والصورة أبعادها صفر — يُكشف فيُقال بدل شاشة سوداء.
            <video src={reviewSrc(item)} controls playsInline autoPlay loop muted
              onLoadedMetadata={e => { const v = e.currentTarget; window.setTimeout(() => { if (looksUndecodable(v)) setBroken('codec') }, 700) }}
              onError={() => setBroken(true)}
              className={cn('h-full w-full', fit === 'cover' ? 'object-cover' : 'object-contain')} />
          ) : (
            <img src={reviewSrc(item)} alt="" onError={() => setBroken(true)}
              className={cn('h-full w-full', fit === 'cover' ? 'object-cover' : 'object-contain')} />
          )}

          {/* الطبقات */}
          {overlays.map(o => (
            <div key={o.id} onPointerDown={onPointerDown(o.id)}
              onClick={e => { e.stopPropagation(); setEditingId(o.id) }}
              style={{ ...overlayStyle(o, frameH), pointerEvents: 'auto', cursor: 'move' }}
              className={cn(editingId === o.id && 'outline outline-2 outline-dashed outline-white/70')}>
              {o.text}
            </div>
          ))}

          {/* شارة المقطع الصوتي — كما تظهر في إنستغرام */}
          {audio && (
            <div className="absolute bottom-3 start-3 flex max-w-[75%] items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[0.6875rem] font-bold text-white backdrop-blur-sm">
              <Music2 className="h-3 w-3 flex-shrink-0" />
              <span className="truncate">{audio.title}</span>
              <button onClick={() => setAudio(undefined)} className="flex-shrink-0 text-white/60 hover:text-white">✕</button>
            </div>
          )}
        </div>
      </div>

      {/* ── محرر الطبقة المختارة ── */}
      {isStory && editing && (
        <div className="flex-shrink-0 space-y-2 border-t border-white/10 bg-black/40 px-3 py-2.5">
          {editing.kind === 'text' && (
            <>
              <input autoFocus value={editing.text} onChange={e => setOverlay(editing.id, { text: e.target.value })}
                className="w-full rounded-xl bg-white/10 px-3 py-2 text-sm font-bold text-white outline-none placeholder:text-white/40"
                placeholder={t('dsMediaReview.typeTheText')} />
              <div className="flex flex-wrap items-center gap-1.5">
                {TEXT_COLORS.map(col => (
                  <button key={col} onClick={() => setOverlay(editing.id, { color: col })}
                    style={{ background: col }}
                    className={cn('h-6 w-6 rounded-full border', editing.color === col ? 'border-white ring-2 ring-white/60' : 'border-white/30')} />
                ))}
                {TEXT_BGS.map((bg, i) => (
                  <button key={i} onClick={() => setOverlay(editing.id, { bg })}
                    className={cn('rounded-lg border px-2 py-1 text-[0.625rem] font-bold text-white',
                      editing.bg === bg ? 'border-white bg-white/20' : 'border-white/25')}>
                    {i === 0 ? t('dsMediaReview.noBackground') : i === 1 ? t('dsMediaReview.dark') : t('dsMediaReview.light')}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="flex items-center gap-2">
            <span className="text-[0.625rem] font-bold text-white/60">{t('dsMediaReview.size')}</span>
            <input type="range" min={2.5} max={22} step={0.5} value={editing.size}
              onChange={e => setOverlay(editing.id, { size: Number(e.target.value) })} className="flex-1" />
            <span className="text-[0.625rem] font-bold text-white/60">{t('dsMediaReview.tilt')}</span>
            <input type="range" min={-45} max={45} step={1} value={editing.rotate || 0}
              onChange={e => setOverlay(editing.id, { rotate: Number(e.target.value) })} className="flex-1" />
            <button onClick={() => removeOverlay(editing.id)} aria-label={t('dsMediaReview.deleteLayer')}
              className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-lg text-red-400 hover:bg-red-500/15">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* ── الأدوات والتأكيد ── */}
      <footer className="flex-shrink-0 space-y-2.5 border-t border-white/10 bg-black/50 p-3">
        {isStory && (
          <div className="flex items-center gap-2">
            <ToolButton icon={Type} label={t('dsMediaReview.text')} onClick={() => {
              const o = newTextOverlay('')
              setOverlays(l => [...l, o]); setEditingId(o.id)
            }} />
            <ToolButton icon={Smile} label={t('dsMediaReview.sticker')} onClick={() => setSheet('sticker')} />
            <ToolButton icon={Music2} label={audio ? t('dsMediaReview.changeSound') : t('dsMediaReview.music')} active={!!audio} onClick={() => setSheet('music')} />
          </div>
        )}

        <div className="flex items-center gap-2">
          <input value={caption} onChange={e => setCaption(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !sending) confirm() }}
            className="min-w-0 flex-1 rounded-full bg-white/10 px-4 py-2.5 text-sm text-white outline-none placeholder:text-white/40"
            placeholder={isStory ? t('dsMediaReview.writeACommentOn') : t('dsMediaReview.writeACommentOptional')} />
          <button onClick={confirm} disabled={sending || !!broken}
            className="flex flex-shrink-0 items-center gap-1.5 rounded-full bg-white px-4 py-2.5 text-sm font-black text-slate-900 transition-opacity hover:opacity-90 disabled:opacity-50">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {sending ? t('dsMediaReview.posting') : MODE_CTA[mode]}
          </button>
        </div>
      </footer>

      {sheet === 'sticker' && (
        <BottomSheet title={t('dsMediaReview.stickers')} onClose={() => setSheet(null)}>
          {STICKER_SETS.map(set => (
            <div key={set.label} className="mb-3">
              <p className="mb-1.5 text-[0.6875rem] font-black text-white/50">{set.label}</p>
              <div className="flex flex-wrap gap-1.5">
                {set.items.map(em => (
                  <button key={em} onClick={() => {
                    setOverlays(l => [...l, newStickerOverlay(em)]); setSheet(null)
                  }} className="grid h-11 w-11 place-items-center rounded-xl bg-white/10 text-2xl hover:bg-white/20">
                    {em}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </BottomSheet>
      )}

      {sheet === 'music' && (
        <BottomSheet title={t('dsMediaReview.addSound')} onClose={() => setSheet(null)}>
          <MusicPicker byName={byName} canUpload={!!canManageTracks} current={audio}
            onPick={a => { setAudio(a); setSheet(null) }} />
        </BottomSheet>
      )}
    </div>
  )
}

function ToolButton({ icon: Icon, label, onClick, active }: {
  icon: typeof Type; label: string; onClick: () => void; active?: boolean
}) {
  return (
    <button onClick={onClick}
      className={cn('flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[0.6875rem] font-bold transition-colors',
        active ? 'border-white bg-white text-slate-900' : 'border-white/25 text-white hover:bg-white/10')}>
      <Icon className="h-3.5 w-3.5" /> {label}
    </button>
  )
}

function BottomSheet({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="absolute inset-0 z-10 flex flex-col justify-end bg-black/60" onClick={onClose}>
      <div onClick={e => e.stopPropagation()}
        className="max-h-[70%] overflow-y-auto rounded-t-3xl border-t border-white/10 bg-slate-900 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-black text-white">{title}</h3>
          <button onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full text-white/60 hover:bg-white/10">
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/**
 * منتقي الصوت من **مكتبة الشركة**.
 * لا كتالوج عالمي هنا: ذاك ترخيصٌ مع مزوّد لا ملفٌ يُضاف، ورفعُ أغنية تجارية
 * ونشرها للفريق نشرٌ غير مرخّص. المكتبة تحتوي ما تملك الشركة حقّ استخدامه.
 */
function MusicPicker({ byName, canUpload, current, onPick }: {
  byName: string
  canUpload: boolean
  current?: StoryAudio
  onPick: (a: StoryAudio) => void
}) {
  const { t: tr } = useT()
  const { list: tracks, setList: setTracks } = useSharedList<StoryTrack>(STORY_TRACKS_KEY)
  const [q, setQ] = useState('')
  const [uploading, setUploading] = useState(false)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [selected, setSelected] = useState<StoryTrack | null>(null)
  const [startAt, setStartAt] = useState(current?.startAt || 0)
  const fileRef = useRef<HTMLInputElement>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => () => { audioRef.current?.pause() }, [])

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return tracks.filter(t => !needle
      || t.title.toLowerCase().includes(needle)
      || (t.artist || '').toLowerCase().includes(needle))
  }, [tracks, q])

  const preview = (t: StoryTrack, from = 0) => {
    audioRef.current?.pause()
    if (previewId === t.id && from === 0) { setPreviewId(null); return }
    const a = new Audio(t.url)
    a.currentTime = from
    a.volume = 0.9
    a.play().catch(() => toast.error(tr('dsMediaReview.couldntPlayTheTrack')))
    a.onended = () => setPreviewId(null)
    audioRef.current = a
    setPreviewId(t.id)
  }

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    if (!isAudioFile(f)) { toast.error(tr('dsMediaReview.theFileIsntAudio')); return }
    if (f.size > MAX_TRACK_MB * 1024 * 1024) { toast.error(tr('dsMediaReview.maxMb', { MAX_TRACK_MB: String(MAX_TRACK_MB) })); return }
    setUploading(true)
    try {
      const dataUrl: string = await new Promise(res => {
        const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(f)
      })
      const duration = await readAudioDuration(dataUrl)
      const url = await uploadDataUrl(dataUrl, `track-${Date.now()}-${f.name}`)
      if (!url) { toast.error(tr('dsMediaReview.uploadFailed')); return }
      const title = f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() || 'مقطع' // i18n-keep
      setTracks([...tracks, {
        id: `trk-${Date.now()}`, title, url, duration,
        addedBy: byName, createdAt: new Date().toISOString(),
      }])
      toast.success(tr('dsMediaReview.addedToTheLibrary'))
    } finally { setUploading(false) }
  }

  const removeTrack = async (t: StoryTrack) => {
    if (!await confirmDelete(tr('dsMediaReview.deleteFromTheTeam', { title: String(t.title) }))) return
    setTracks(tracks.filter(x => x.id !== t.id))
  }

  // اختيار لحظة البداية — المقطع المطلوب نادراً ما يكون أول الأغنية
  if (selected) {
    const max = Math.max(0, (selected.duration || 30) - 3)
    return (
      <div className="space-y-3">
        <button onClick={() => { audioRef.current?.pause(); setSelected(null) }}
          className="text-[0.6875rem] font-bold text-white/60 hover:text-white">{tr('dsMediaReview.allTracks')}</button>
        <div>
          <p className="text-sm font-black text-white">{selected.title}</p>
          {selected.artist && <p className="text-[0.6875rem] text-white/50">{selected.artist}</p>}
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between text-[0.6875rem] font-bold text-white/60">
            <span>{tr('dsMediaReview.startAt')}</span>
            <span className="tabular-nums">{fmtDuration(startAt) || '0:00'}</span>
          </div>
          <input type="range" min={0} max={max} step={1} value={Math.min(startAt, max)}
            onChange={e => setStartAt(Number(e.target.value))} className="w-full" />
        </div>
        <div className="flex gap-2">
          <button onClick={() => preview(selected, startAt)}
            className="flex items-center gap-1.5 rounded-full border border-white/25 px-3 py-2 text-xs font-bold text-white hover:bg-white/10">
            {previewId === selected.id ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {tr('dsMediaReview.listen')}
          </button>
          <button onClick={() => {
            audioRef.current?.pause()
            onPick({ trackId: selected.id, title: selected.title, artist: selected.artist, url: selected.url, startAt, volume: 0.9 })
          }} className="flex-1 rounded-full bg-white py-2 text-xs font-black text-slate-900">
            {tr('dsMediaReview.useThisSound')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <input value={q} onChange={e => setQ(e.target.value)}
        className="w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white outline-none placeholder:text-white/40"
        placeholder={tr('dsMediaReview.searchTheTeamLibrary')} />

      {tracks.length === 0 && (
        <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-center">
          <p className="text-xs font-bold text-white">{tr('dsMediaReview.theLibraryIsEmpty')}</p>
          <p className="mt-1 text-[0.6875rem] leading-relaxed text-white/50">
            {tr('dsMediaReview.thisIsThe')} <b>{tr('dsMediaReview.companys')}</b>{tr('dsMediaReview.libraryTracksWeHave')}
          </p>
        </div>
      )}

      {filtered.map(t => (
        <div key={t.id} className="flex items-center gap-2 rounded-xl bg-white/5 p-2">
          <button onClick={() => preview(t)} aria-label={tr('dsMediaReview.listen2')}
            className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20">
            {previewId === t.id ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button onClick={() => { setSelected(t); setStartAt(0) }} className="min-w-0 flex-1 text-start">
            <p className="truncate text-xs font-black text-white">{t.title}</p>
            <p className="truncate text-[0.625rem] text-white/45">
              {[t.artist, fmtDuration(t.duration), tr('dsMediaReview.addedBy', { addedBy: String(t.addedBy) })].filter(Boolean).join(' · ')}
            </p>
          </button>
          {canUpload && (
            <button onClick={() => removeTrack(t)} aria-label={tr('dsMediaReview.delete')}
              className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-lg text-red-400 hover:bg-red-500/15">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ))}
      {filtered.length === 0 && tracks.length > 0 && (
        <p className="py-4 text-center text-xs text-white/40">{tr('dsMediaReview.noResults')}</p>
      )}

      {/* 🎼 مكتبة Pixabay المرخّصة — بحث ثم إضافة للمكتبة بضغطة */}
      {canUpload && <PixabayPicker byName={byName} onAdded={t => setTracks([...tracks, t])} existing={tracks} />}

      {canUpload && (
        <>
          <button onClick={() => fileRef.current?.click()} disabled={uploading}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/25 py-3 text-xs font-bold text-white/70 hover:bg-white/5 disabled:opacity-50">
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {uploading ? tr('dsMediaReview.uploading') : tr('dsMediaReview.addATrackTo', { MAX_TRACK_MB: String(MAX_TRACK_MB) })}
          </button>
          <input ref={fileRef} type="file" accept={AUDIO_ACCEPT} className="hidden" onChange={upload} />
          <p className="text-center text-[0.625rem] leading-relaxed text-white/35">
            {tr('dsMediaReview.uploadOnlyWhatThe')}
          </p>
        </>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════
// 🎼 بحث Pixabay — موسيقى مرخّصة للاستخدام التجاري
// ═══════════════════════════════════════════════════════════════════════════
// لماذا نضيفها إلى مكتبتنا بدل تشغيلها من رابط Pixabay مباشرة؟ لأن الرابط
// الخارجي قد يتغيّر أو يُحذف، فتفقد ستوري منشورةٌ صوتَها بعد شهر بلا سبب ظاهر.
// النسخة عندنا تجعل المقطع ثابتاً ما دام مستعملاً — والرخصة تسمح بذلك صراحةً.
function PixabayPicker({ byName, onAdded, existing }: {
  byName: string
  onAdded: (t: StoryTrack) => void
  existing: StoryTrack[]
}) {
  const { t: tr } = useT()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<any[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [adding, setAdding] = useState('')
  const [playing, setPlaying] = useState('')
  const aRef = useRef<HTMLAudioElement | null>(null)
  useEffect(() => () => { aRef.current?.pause() }, [])

  const search = async () => {
    setBusy(true); setErr('')
    try {
      const r = await fetch(`/api/music/pixabay?q=${encodeURIComponent(q.trim())}`)
      const d = await r.json().catch(() => ({}))
      if (!d?.ok) { setErr(d?.hint || tr('dsMediaReview.searchFailed')); setRows([]); return }
      setRows(d.tracks || [])
      if (!d.tracks?.length) setErr(tr('dsMediaReview.noResultsTryAnother'))
    } catch { setErr(tr('dsMediaReview.couldntReachTheServer')) } finally { setBusy(false) }
  }

  const play = (t: any) => {
    aRef.current?.pause()
    if (playing === t.id) { setPlaying(''); return }
    const a = new Audio(t.url)
    a.volume = 0.9
    a.play().catch(() => toast.error(tr('dsMediaReview.couldntPlay')))
    a.onended = () => setPlaying('')
    aRef.current = a
    setPlaying(t.id)
  }

  const add = async (t: any) => {
    if (existing.some(x => x.id === t.id)) { toast(tr('dsMediaReview.alreadyInTheLibrary'), { icon: '✅' }); return }
    setAdding(t.id)
    try {
      // ننسخه إلى تخزيننا: الرابط الخارجي قد يُحذف فتصمت ستوري منشورة
      const res = await fetch(t.url)
      const blob = await res.blob()
      if (blob.size > MAX_TRACK_MB * 1024 * 1024) {
        toast.error(tr('dsMediaReview.theTrackIsLarger', { MAX_TRACK_MB: String(MAX_TRACK_MB) })); return
      }
      const dataUrl: string = await new Promise(r => {
        const fr = new FileReader(); fr.onload = () => r(fr.result as string); fr.readAsDataURL(blob)
      })
      const url = await uploadDataUrl(dataUrl, `px-${t.id}.mp3`)
      if (!url) { toast.error(tr('dsMediaReview.couldntSave')); return }
      onAdded({
        id: t.id, title: t.title, artist: `${t.artist} · Pixabay`, url,
        duration: t.duration, addedBy: byName, createdAt: new Date().toISOString(),
      })
      toast.success(tr('dsMediaReview.addedToTheLibrary'))
    } catch { toast.error(tr('dsMediaReview.couldntDownloadTheTrack')) } finally { setAdding('') }
  }

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-2.5">
      <button onClick={() => setOpen(v => !v)} className="flex w-full items-center gap-2 text-start">
        <Music className="h-4 w-4 text-white/70" />
        <span className="text-xs font-black text-white">{tr('dsMediaReview.pixabayLicensedLibrary')}</span>
        <span className="ms-auto text-[0.625rem] text-white/40">{open ? tr('dsMediaReview.hide') : tr('dsMediaReview.search')}</span>
      </button>

      {open && (
        <div className="mt-2 space-y-2">
          <div className="flex gap-1.5">
            <input value={q} onChange={e => setQ(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') void search() }}
              placeholder={tr('dsMediaReview.searchInEnglishUpbeat')}
              className="flex-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white outline-none placeholder:text-white/35" />
            <button onClick={() => void search()} disabled={busy}
              className="rounded-lg bg-white/15 px-3 text-xs font-bold text-white hover:bg-white/25 disabled:opacity-50">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : tr('dsMediaReview.search2')}
            </button>
          </div>

          {err && <p className="rounded-lg bg-amber-500/15 p-2 text-[0.625rem] leading-relaxed text-amber-200">{err}</p>}

          {rows.map(t => (
            <div key={t.id} className="flex items-center gap-2 rounded-lg bg-white/5 p-1.5">
              <button onClick={() => play(t)} aria-label={tr('dsMediaReview.listen2')}
                className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20">
                {playing === t.id ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[0.6875rem] font-bold text-white">{t.title}</p>
                <p className="truncate text-[0.5625rem] text-white/40">{t.artist}{t.duration ? tr('dsMediaReview.s', { duration: String(t.duration) }) : ''}</p>
              </div>
              <button onClick={() => void add(t)} disabled={!!adding}
                className="rounded-lg bg-emerald-500/20 px-2 py-1 text-[0.625rem] font-black text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50">
                {adding === t.id ? <Loader2 className="h-3 w-3 animate-spin" /> : tr('dsMediaReview.add')}
              </button>
            </div>
          ))}

          <p className="text-center text-[0.5625rem] leading-relaxed text-white/30">
            {tr('dsMediaReview.pixabayLicenseFreeFor')}
          </p>
        </div>
      )}
    </div>
  )
}
