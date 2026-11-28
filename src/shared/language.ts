import type { Language } from './types'

export function detectLanguage(locale: string): Language {
  return /^ar(-|$)/i.test(locale) ? 'ar' : 'en'
}
