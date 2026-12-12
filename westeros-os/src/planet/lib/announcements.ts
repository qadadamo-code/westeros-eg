import type { Attachment } from './attachments'
export interface PostComment {
  id: string
  byId?: string
  byName: string
  text: string
  at: string
  fileUrl?: string                     // مرفق: صورة / فيديو / فويس / ملف
  fileName?: string
  fileKind?: 'image' | 'video' | 'audio' | 'file'
  /** 📎 أكثر من مرفق — `fileUrl` = الأول دائماً (انظر `lib/attachments`) */
  attachments?: Attachment[]
  reactions?: Record<string, string[]> // emoji → أسماء المتفاعلين
  replies?: PostComment[]              // ردود متداخلة — زي فيسبوك
}
