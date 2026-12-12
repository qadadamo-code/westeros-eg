// 🔒 **ختم أسماء قنوات إشارات المكالمات** — منطقٌ خالص يشترك فيه المتصفّح (`lib/webrtc`) والخادم (`/api/calls/room`).
//
// قنوات Supabase Realtime (broadcast) عامّة: من يعرف اسم القناة يشترك فيها بالمفتاح العامّ. وغرف المكالمات
// العادية (فردية/جماعية) كان اسم قناتها مشتقّاً من اسم الغرفة وحده (`call-<room>`). الختم يجعل الاسم
// `call-<room>-g<HMAC>` يُسلَّم من الخادم لجلسة موظفٍ وحدها — كما في الاجتماعات (`mt-`) منذ زمن.
//
// **مطفأٌ افتراضياً** (`NEXT_PUBLIC_CALL_SEAL=1` يفعّله عند البناء): نسختان من الواجهة — واحدة تختم وأخرى
// لا — لا تتصافحان (اسمان مختلفان للقناة)، فالتفعيل قرارٌ يُتّخذ حين تكون كل التبويبات على النسخة الجديدة.
// بلا العلم: لا نداء إضافي ولا اسم جديد — السلوك كما كان حرفياً.

/** هل الختم مفعَّل في هذا البناء؟ (يُقرأ حرفياً كي يُضمَّن في حزمة المتصفّح) */
const PUBENV: Record<string, string | undefined> = {}
export const callSealEnabled = (): boolean => String(PUBENV.NEXT_PUBLIC_CALL_SEAL || '').trim() === '1'

/**
 * غرفةٌ يُختم اسم قناتها: كل غرفة مكالمة ليست اجتماعاً (`mt-` له مساره وحرّاسه) ولا بثّ مشاهدة
 * الألعاب (`rtw:` — يفتحه ضيوفٌ بلا جلسة موظف، وبياناته غير حسّاسة). القنوات ذات المُحلِّل الخاصّ
 * (`vm:` · `pod:` · `rt:` · مكالمة نجم) لا تمرّ من هنا أصلاً.
 */
export const isSealableCallRoom = (room: string): boolean => {
  const r = String(room || '')
  return !!r && !r.startsWith('mt-') && !r.startsWith('rtw:')
}

/** هل يسأل المتصفّح الخادم عن اسم قناة هذه الغرفة؟ — الاجتماعات دائماً، وغيرها حين الختم مفعَّل */
export const roomAsksServer = (room: string, sealOn: boolean = callSealEnabled()): boolean =>
  String(room || '').startsWith('mt-') || (sealOn && isSealableCallRoom(room))
