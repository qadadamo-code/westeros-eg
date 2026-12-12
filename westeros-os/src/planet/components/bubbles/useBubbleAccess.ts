'use client'
// Westeros: a page bubble is offered to whoever can open the page; the page itself (inside the frame)
// applies the same screen permission as a direct link, so a forbidden page never shows its content.
import { useCallback } from 'react'
import { useStore } from '@planet/store/useStore'

export function useBubbleAccess(): (route: string) => boolean {
  const uid = useStore(s => s.currentUser?.id || '')
  return useCallback((_route: string) => !!uid, [uid])
}
