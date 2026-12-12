'use client'
// 🎧 ربط `VoiceMesh` بـReact — حالةٌ واحدة تُحدَّث من المحرّك، وتنظيفٌ عند الخروج.
import { useCallback, useEffect, useRef, useState } from 'react'
import { VoiceMesh, type MeshSnapshot, type MeshCredentials, type MicMode } from '@planet/lib/voiceMesh'
import type { SignalMsg } from '@planet/lib/webrtc'
import { tNow } from '@planet/i18n/client'
import '@planet/i18n/parts/voice.ar.voice'

const EMPTY: MeshSnapshot = { status: 'idle', peers: [], micReady: false, transmitting: false, mode: 'ptt', selfMuted: true, myLevel: 0 }

export function useVoiceMesh(opts: {
  room: string
  credentials: () => Promise<MeshCredentials | 'denied' | null>
  maxPeers?: number
  onMessage?: (m: SignalMsg) => void
  /** 📉 خفض معدّل البتّ لكل نظير حين تكبر الغرفة (صوت الألعاب) */
  bitrateFor?: (roomSize: number) => number | undefined
}) {
  const [snap, setSnap] = useState<MeshSnapshot>(EMPTY)
  const meshRef = useRef<VoiceMesh | null>(null)
  const optsRef = useRef(opts)
  useEffect(() => { optsRef.current = opts })

  // غرفةٌ جديدة ⇒ نغادر القديمة (لا صوتَ يتسرّب بين المباريات)
  useEffect(() => () => { meshRef.current?.leave(); meshRef.current = null }, [opts.room])

  const join = useCallback(async () => {
    if (meshRef.current && ['live', 'joining'].includes(meshRef.current.snapshot().status)) return
    const mesh = new VoiceMesh({
      room: optsRef.current.room,
      maxPeers: optsRef.current.maxPeers,
      bitrateFor: optsRef.current.bitrateFor,
      credentials: () => optsRef.current.credentials(),
      onChange: s => setSnap(s),
      onMessage: m => optsRef.current.onMessage?.(m),
    })
    meshRef.current = mesh
    await mesh.join()
  }, [])
  const leave = useCallback(() => { meshRef.current?.leave(); meshRef.current = null; setSnap(EMPTY) }, [])

  const enableMic = useCallback(() => meshRef.current?.enableMic() ?? Promise.resolve(false), [])
  const setMode = useCallback((m: MicMode) => meshRef.current?.setMode(m), [])
  const setSelfMuted = useCallback((m: boolean) => meshRef.current?.setSelfMuted(m), [])
  const setHolding = useCallback((on: boolean, meta?: { at?: string; text?: string }) => meshRef.current?.setHolding(on, meta), [])
  const setPeerMuted = useCallback((id: string, m: boolean) => meshRef.current?.setPeerMuted(id, m), [])
  const setPeerVolume = useCallback((id: string, v: number) => meshRef.current?.setPeerVolume(id, v), [])
  const setMaster = useCallback((v: number, m: boolean) => meshRef.current?.setMaster(v, m), [])
  const setBusy = useCallback((b: boolean) => meshRef.current?.setBusy(b), [])

  return { snap, mesh: meshRef, join, leave, enableMic, setMode, setSelfMuted, setHolding, setPeerMuted, setPeerVolume, setMaster, setBusy }
}

/** ⌨️ هل الحدث داخل حقل كتابة؟ (المسافة هناك مسافةٌ لا «تكلّم») */
export const isTypingTarget = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

/** حرفان من الاسم للصورة الرمزية — بلا صور خارجية */
export const initialsOf = (name: string) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] || tNow('vcUseVoiceMesh.text')).slice(0, 2)).toUpperCase()
}
