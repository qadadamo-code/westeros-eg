// Westeros: the few Planet CRM types the ported screens use (loose — Westeros staff are not Planet employees).
export type UserRole = string
export type Department = string
export interface Employee {
  id: string; name: string; name_en?: string; nameEn?: string; email?: string; phone?: string
  role: UserRole; department: Department; job_title?: string; avatar_url?: string; status?: string
  [k: string]: any
}
