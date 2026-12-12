import { translate, type TKey, type Vars } from '@planet/i18n/core'
export const uiLocale = () => 'ar' as const
export const aT = (key: TKey, vars?: Vars): string => translate('ar', key, vars)
