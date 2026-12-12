// 📦 **جسم طلبٍ مضغوط للكتابات الكبيرة** — الحلّ الشامل لـ«فشلت الكتابة (413)».
//
// Vercel يرفض أي جسمٍ فوق ~٤٫٥ ميجا قبل أن يصل الخادم. التحويل إلى تعديلاتٍ
// بالمعرّف (`diffAsPatchOps`) يغطّي أغلب الحالات، لكنه يسقط عند معرّفاتٍ
// مكرّرة أو ترتيبٍ تغيّر — فتعود القائمة كاملةً وتُرفض (هذا ما بقي يظهر في
// «إعادة فتح الألعاب»: `reward_points` كبيرة وفيها معرّفاتٌ مكرّرة). JSON يُضغط
// ~١٠ أضعاف، فقائمةٌ بعشرة ميجا تصل ميجا واحدة. الخادم يفكّه بـ`readJsonBody`.

export const GZIP_HEADER = 'x-planet-gzip'
/** فوق هذا يُضغط — دون ذلك لا داعي لكلفة الضغط */
const GZIP_OVER_BYTES = 1_000_000

export async function jsonRequestBody(value: unknown): Promise<{ body: BodyInit; headers: Record<string, string>; bytes: number }> {
  const text = JSON.stringify(value)
  const plain = { body: text, headers: { 'Content-Type': 'application/json' }, bytes: text.length }
  // الطول بالحرف حدٌّ أدنى للبايتات — ما دونه قطعاً صغير
  if (text.length * 3 < GZIP_OVER_BYTES) return plain
  const raw = new TextEncoder().encode(text)
  if (raw.byteLength < GZIP_OVER_BYTES || typeof CompressionStream === 'undefined') return { ...plain, bytes: raw.byteLength }
  try {
    const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))
    const gz = await new Response(stream).arrayBuffer()
    return {
      body: gz,
      headers: { 'Content-Type': 'application/octet-stream', [GZIP_HEADER]: '1' },
      bytes: gz.byteLength,
    }
  } catch { return { ...plain, bytes: raw.byteLength } }
}
