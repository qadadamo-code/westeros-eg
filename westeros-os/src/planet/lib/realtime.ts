'use client'
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import { loadSupabase } from './supabaseLazy'
import { planetEnv } from './env'

// Realtime sync عبر قناة Supabase broadcast واحدة مشتركة للتطبيق كله.
// (النسخة السابقة كانت تفتح قناة جديدة بنفس الاسم من كل مكوّن، وSupabase يرفض
// الاشتراك المكرر بصمت — فكانت التحديثات لا تصل إلا بعد Refresh.)
const CHANNEL = 'planet-sync'

type Handler = (payload: Record<string, any>) => void

let channel: RealtimeChannel | null = null
// ⚡ عميل Supabase يُحمَّل عند أوّل حاجة لا في الحزمة الأولى لكل صفحة (~٤٦ كيلوبايت
// مضغوطة كانت تُنزَّل وتُحلَّل قبل أن تستجيب أي نقرة). ما يُبَثّ أثناء تحميله
// يدخل الطابور نفسه الذي يجمع ما يُبَثّ قبل اكتمال الاشتراك.
let supabase: SupabaseClient | null = null
let ready = false
const handlers = new Set<Handler>()
const queue: Record<string, any>[] = []

// Westeros: one sync channel per restaurant, on the device's own Supabase client (PlanetHost sets it)
function realtimeReady(): boolean { return true }

function ensureChannel() {
  if (channel || typeof window === 'undefined' || !realtimeReady()) return
  if (!supabase) {
    void loadSupabase().then(c => { supabase = c; ensureChannel() }).catch(() => { /* شبكة — المحاولة التالية تعيد */ })
    return
  }
  const sb = supabase
  try {
    channel = sb.channel(`${CHANNEL}:${planetEnv()?.restaurantId || 'demo'}`, { config: { broadcast: { self: false } } })
    channel.on('broadcast', { event: 'sync' }, (msg: any) => {
      const p = msg?.payload || {}
      handlers.forEach(h => { try { h(p) } catch { /* handler error */ } })
    })
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        ready = true
        // أرسل ما تجمّع قبل اكتمال الاتصال
        queue.splice(0).forEach(p => channel!.send({ type: 'broadcast', event: 'sync', payload: p }))
      }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        // أعد الاتصال بعد لحظة
        ready = false
        try { sb.removeChannel(channel!) } catch { /* noop */ }
        channel = null
        setTimeout(ensureChannel, 3000)
      }
    })
  } catch { channel = null }
}

// بث فوري لكل المتصفحات المتصلة
export function broadcastSync(payload: Record<string, any>): void {
  ensureChannel()
  if (!channel) {
    // العميل لا يزال يُحمَّل ⇒ طابور (يُرسَل عند الاشتراك) — لا ضياع لأول بثّ
    if (!supabase && typeof window !== 'undefined' && realtimeReady()) queue.push(payload)
    return
  }
  if (ready) {
    try { channel.send({ type: 'broadcast', event: 'sync', payload }) } catch { queue.push(payload) }
  } else {
    queue.push(payload)
  }
}

// الاشتراك في أحداث المزامنة — يعيد دالة إلغاء الاشتراك
export function subscribeSync(handler: Handler): () => void {
  ensureChannel()
  handlers.add(handler)
  return () => { handlers.delete(handler) }
}

/** هل قناة البثّ متصلةٌ الآن؟ (من يستطلع احتياطاً يُبطئ نبضته حين يكون البثّ حيّاً) */
export function realtimeLive(): boolean {
  return ready && !!channel
}
