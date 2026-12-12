'use client'
import '@planet/i18n/parts/work.ar.common'
// ✅ «حوّلها لمهمة» — نافذةٌ صغيرة مُعبّأة من الرسالة (`lib/chatTopicWork.taskPrefillFromMessage`): العنوان،
// المسؤول (صاحب الرسالة لمن يحقّ له الإسناد، وإلا أنا)، اليوم، والعميل/السجلّ من ربط الموضوع. **لا إنشاء
// صامت** — المستخدم يراجع ويضغط «أنشئ المهمة». الخادم (`/api/chat/topic-task`) يعيد كل حكم: العضوية،
// الرسالة والموضوع المخزَّنان، صلاحية الإسناد للغير، والعميل من الربط المخزَّن.
import { useMemo, useState } from 'react'
import { X, ListPlus, Link2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { useT } from '@planet/i18n/client'
import { cairoToday } from '@planet/lib/cairoCalendar'
import { taskPrefillFromMessage } from '@planet/lib/chatTopicWork'
import type { WaMessage } from '@planet/lib/waChat'
import type { ChatTopic } from '@planet/lib/chatTopics'

export function ChatTaskDialog({ msg, convKey, topic, me, meName, canAssign, people, onClose }: {
  msg: WaMessage
  convKey: string
  topic: ChatTopic | null
  me: string
  meName: string
  /** الإدارة أو «إضافة مهام للآخرين» — للعرض وحده؛ الخادم يحكم */
  canAssign: boolean
  people: { id: string; name: string }[]
  onClose: () => void
}) {
  const { t: tr } = useT()
  const today = cairoToday()
  const prefill = useMemo(() => taskPrefillFromMessage(msg, {
    me, canAssign, teamIds: people.map(p => p.id), today, link: topic?.link || null, topicTitle: topic?.title || '',
  }), [msg, me, canAssign, people, today, topic])
  const [title, setTitle] = useState(prefill.title)
  const [assignee, setAssignee] = useState(prefill.assigneeId)
  const [date, setDate] = useState(prefill.date || today)
  const [busy, setBusy] = useState(false)
  const nameOf = (id: string) => (id === me ? meName : people.find(p => p.id === id)?.name || id)
  const options = canAssign ? [{ id: me, name: meName }, ...people.filter(p => p.id !== me)] : [{ id: me, name: meName }]

  const create = async () => {
    if (!title.trim() || busy) return
    setBusy(true)
    try {
      const r = await fetch('/api/chat/topic-task', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ convKey, msgId: msg.id, title: title.trim(), desc: prefill.desc, assigneeId: assignee, date }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.ok) {
        toast.error(d?.error === 'forbidden' ? tr('waTasks.forbidden') : d?.error === 'message_not_found' ? tr('waTasks.msgGone') : tr('waTasks.failed'))
        setBusy(false)
        return
      }
      toast.success(tr('waTasks.created', { name: d.assignee?.name || nameOf(assignee) }))
      onClose()
    } catch {
      toast.error(tr('waTasks.failed'))
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={onClose}>
      <div className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-xl" onClick={e => e.stopPropagation()} data-testid="chat-task-dialog">
        <div className="flex items-center gap-3 bg-[#00a884] px-4 py-3 text-white">
          <button type="button" onClick={onClose} aria-label={tr('waTasks.cancel')}><X className="h-5 w-5" /></button>
          <ListPlus className="h-5 w-5" />
          <p className="min-w-0 flex-1 truncate text-[1rem] font-bold">{tr('waTasks.title')}</p>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{tr('waTasks.confirmHint')}</p>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-slate-600">{tr('waTasks.taskTitle')}</span>
            <input value={title} onChange={e => setTitle(e.target.value)} maxLength={160} dir="auto" autoFocus
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#00a884]" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-600">{tr('waTasks.assignee')}</span>
              <select value={assignee} onChange={e => setAssignee(e.target.value)} disabled={!canAssign}
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-sm disabled:opacity-70">
                {options.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-600">{tr('waTasks.date')}</span>
              <input type="date" value={date} min={today} onChange={e => setDate(e.target.value || today)} dir="ltr"
                className="w-full rounded-lg border border-slate-200 px-2 py-2 text-sm" />
            </label>
          </div>
          {(prefill.client || prefill.record) && (
            <p className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800" data-testid="chat-task-record">
              <Link2 className="h-3.5 w-3.5 shrink-0" />
              {prefill.client ? tr('waTasks.linkedClient', { name: prefill.client.name }) : tr('waTasks.linkedRecord', { name: prefill.record!.name })}
            </p>
          )}
          <p className="text-[0.75rem] text-slate-500">{tr('waTasks.backLinkHint')}</p>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 p-3">
          <button type="button" onClick={onClose} className="rounded-full border border-slate-200 px-4 py-2 text-sm">{tr('waTasks.cancel')}</button>
          <button type="button" disabled={!title.trim() || busy} onClick={create}
            className="rounded-full bg-[#00a884] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{tr('waTasks.create')}</button>
        </div>
      </div>
    </div>
  )
}
