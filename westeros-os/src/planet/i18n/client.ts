import { useMemo } from 'react'
import './parts/base.ar'
import { translate, plural, formatNumber, formatDate, formatTime, timeAgo, type TKey, type PKey, type Vars, type Locale } from './core'
export type { Locale }
export const getLocale = (): Locale => 'ar'
export const useLocale = (): Locale => 'ar'
export const useIntlTag = () => 'ar-EG'
export interface Translator {
  locale: Locale; dir: 'rtl' | 'ltr'; isRtl: boolean
  t: (key: TKey, vars?: Vars) => string
  tp: (key: PKey, n: number, vars?: Vars) => string
  num: (n: number, opts?: Intl.NumberFormatOptions) => string
  date: (d: Date | string | number, opts?: Intl.DateTimeFormatOptions) => string
  time: (d: Date | string | number, opts?: Intl.DateTimeFormatOptions) => string
  ago: (iso: string | undefined) => string
  pick: (arText: string, enText?: string | null) => string
}
const T: Translator = {
  locale: 'ar', dir: 'rtl', isRtl: true,
  t: (key, vars) => translate('ar', key, vars),
  tp: (key, n, vars) => plural('ar', key, n, vars),
  num: (n, opts) => formatNumber('ar', n, opts),
  date: (d, opts) => formatDate('ar', d, opts),
  time: (d, opts) => formatTime('ar', d, opts),
  ago: iso => timeAgo('ar', iso),
  pick: arText => arText,
}
export function useT(): Translator { return useMemo(() => T, []) }
export const tNow = (key: TKey, vars?: Vars, _locale?: string): string => translate('ar', key, vars)
