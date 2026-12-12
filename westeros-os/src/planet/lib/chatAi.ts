// Westeros: Planet's AI chat member is not part of this port (no AI keys, no extra cost). Same names, always off.
export const CHAT_AI_KEY = 'chat_ai_members'
export const AI_MEMBER_ID = 'ai-member'
export interface ChatAiConfig { channelId: string; name: string; enabled: boolean; [k: string]: any }
export const aiConfigFor = (_list: ChatAiConfig[] | undefined, _channelId: string): ChatAiConfig | null => null
export const upsertAiConfig = (list: ChatAiConfig[] | undefined, _next: ChatAiConfig): ChatAiConfig[] => list || []
export const removeAiConfig = (list: ChatAiConfig[] | undefined, _channelId: string): ChatAiConfig[] => list || []
export const shouldAiReply = (_cfg: ChatAiConfig | null, _text: string, _fromAi = false): boolean => false
export const stripMention = (text: string, _name: string): string => text
export const personaOf = (_cfg: ChatAiConfig): string => ''
export const personaLabel = (_cfg: ChatAiConfig): string => ''
export const transcriptOf = (..._a: unknown[]): string => ''
