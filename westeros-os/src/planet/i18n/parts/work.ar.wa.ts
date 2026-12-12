import { registerArPart } from '../core'
// 🇸🇦 قطعةٌ كسولة من جزء «work» (مكوّنات مجلّدٍ واحد) — يستوردها مستعملوها وحدهم بدل الجزء كاملاً
// (⚡ perf-audit: كانت كل صفحةٍ تحمل الجزء كلّه لأجل مفتاحين). `work.ar.ts` يجمعها للنوع والاختبارات.
export const workWaAr = {
  chatInfo: {
    media: 'الوسائط',
    links: 'الروابط',
    docs: 'المستندات',
    starred: 'المميّزة',
    close: 'إغلاق',
    contactInfo: 'معلومات جهة الاتصال',
    groupInfo: 'معلومات المجموعة',
    voice: 'صوت',
    video: 'فيديو',
    search: 'بحث',
    noMediaInThis: 'لا وسائط في هذه المحادثة',
    noLinks: 'لا روابط',
    document: 'مستند',
    noDocuments: 'لا مستندات',
    noStarredMessages: 'لا رسائل مميّزة بنجمة',
    unmuteNotifications: 'إلغاء كتم الإشعارات',
    muteNotifications: 'كتم الإشعارات',
    removeFromFavorites: 'إزالة من المفضّلة',
    addToFavorites: 'إضافة إلى المفضّلة',
    unarchiveChat: 'إلغاء أرشفة الدردشة',
    archiveChat: 'أرشفة الدردشة',
    pinnedMessages: 'رسائل مثبّتة ({pinnedCount})',
    members: 'عضواً',
    admin: 'إدارة',
    you: 'أنت',
    viewProfile: 'عرض الملف الشخصي',
    clearChatForMe: 'مسح الدردشة (لديّ فقط)',
    deleteGroup: 'حذف المجموعة',
  },
  paneResizer: {
    dragToResizeDouble: 'اسحب لتغيير العرض · ضغطٌ مزدوج يعيد الافتراضي',
    resizeChatList: 'تغيير عرض قائمة المحادثات',
  },
}

registerArPart(workWaAr as Record<string, unknown>)
