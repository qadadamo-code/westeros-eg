// Westeros: AI chat member off (see lib/chatAi).
import type { ChatAiConfig } from '@planet/lib/chatAi'
export function ChatAiBadge(_p: { cfg: ChatAiConfig | null; onClick: () => void }) { return null }
export function ChatAiPanel(_p: { onSave: (cfg: ChatAiConfig) => void; [k: string]: any }) { return null }
