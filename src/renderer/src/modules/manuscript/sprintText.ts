import type { Sprint } from '@shared/types'
import type { TFunction } from 'i18next'
import { count } from '../../screens/library/format'

export function sprintWords(
  t: TFunction,
  language: string,
  key: string,
  { words, targetWords }: Pick<Sprint, 'words' | 'targetWords'>
): string {
  return t(key, { words: count(words, language), target: count(targetWords, language) })
}

export function clock(seconds: number, language: string): string {
  const rest = (seconds % 60).toLocaleString(language, { minimumIntegerDigits: 2 })
  return `${count(Math.floor(seconds / 60), language)}:${rest}`
}
