import { registerArPart } from '../core'
// 🇸🇦 جزء «tail» (misc) — متفرّقات (الجولة · رسائل الخادم).
// كسولٌ: يستورده ملفّ مستعمِله وحده (`registerArPart`)؛ ويجمعه `tail.ar.ts` للنوع والاختبارات. العربية حرفية كما كانت.
export const tailMiscAr = {
  "tailApi": {
    "settingsDenied": "إعدادات النشر التلقائي وربط المنصّات للإدارة وحدها.",
    "publishDenied": "الجدولة والنشر للإدارة وموديريتور العميل (ومن دوره «نشر وجدولة») — اطلب من الإدارة تعيينك موديريتوراً لهذا العميل.",
    "wall_empty": "النص فارغ",
    "wall_daily_limit": "وصلت حدّ النشر اليومي",
    "wall_not_found": "المنشور غير موجود أو غير متاح لك",
    "wall_forbidden": "غير مسموح",
    "wall_too_many_comments": "التعليقات مكتملة على هذا المنشور",
    "wall_not_shareable": "هذا المنشور لأصدقاء صاحبه — لا يُشارك",
    "wall_bad_emoji": "تفاعل غير معروف",
    "wall_bad_poll": "اكتب سؤال التصويت وخيارين على الأقل"
  },
  "tailTour": {
    "legacyOnly": "أنهى الجولة القديمة فقط",
    "notStarted": "لم يبدأ",
    "completed": "أكمل الجولة ✓",
    "reset": "أُعيد ضبطها — ستظهر له",
    "skipped": "تخطّاها{at}{pos}",
    "skippedAt": " عند «{where}»",
    "later": "أجّلها{at}",
    "laterAt": " — توقّف عند «{where}»",
    "inProgress": "قيد التقدّم — فصل «{where}»{pos}"
  },
  "tailUi": {
    "listSep": "، ",
    "close": "إغلاق",
    "delete": "حذف",
    "edit": "تعديل",
    "youParen": " (أنت)",
    "cancel": "إلغاء",
    "preview": "معاينة",
    "download": "تنزيل",
    "send": "إرسال",
    "published": "تم النشر",
    "saveFailed": "تعذّر الحفظ",
    "later": "لاحقاً",
    "retry": "أعد المحاولة",
    "retry2": "إعادة المحاولة",
    "hide": "إخفاء",
    "publishFailedRetry": "تعذّر النشر — أعد المحاولة",
    "previous": "السابق",
    "next": "التالي",
    "uploadFailed": "تعذّر الرفع",
    "waitUploads": "انتظر اكتمال رفع المرفقات ⏳",
    "someUploadsFailed": "بعض المرفقات لم تُرفع — أعد المحاولة أو أزلها",
    "planetTeam": "فريق وستروس",
    "copied": "نُسخت",
    "openDetails": "فتح التفاصيل",
    "saveFailedRetry": "تعذّر الحفظ — أعد المحاولة",
    "saveFailedAgain": "تعذّر الحفظ — حاول مرّةً أخرى",
    "exportBlocked": "تعذّر التصدير — صورة من مصدرٍ لا يسمح",
    "view": "عرض",
    "remove": "إزالة",
    "readMore": "اقرأ المزيد"
  }
}

registerArPart(tailMiscAr as Record<string, unknown>)
