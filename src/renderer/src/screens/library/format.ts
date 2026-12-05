import { dailyPace, daysBetween, localDay } from '@shared/novel'
import type { Novel } from '@shared/types'
import type { TFunction } from 'i18next'

export const count = (value: number, language: string): string => value.toLocaleString(language)

function dayText(day: string, today: string, language: string): string {
  const year = day.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric'
  return new Intl.DateTimeFormat(language, { year, month: 'long', day: 'numeric' }).format(
    new Date(`${day}T12:00:00`)
  )
}

function edited(novel: Novel, today: string, t: TFunction, language: string): string {
  const date = new Date(novel.updatedAt)
  const ago = daysBetween(localDay(date), today)
  if (ago <= 0) return t('library.editedToday')
  if (ago === 1) return t('library.editedYesterday')
  const text = new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(date)
  return t('library.edited', { date: text })
}

export function note(novel: Novel, today: string, t: TFunction, language: string): string {
  const { targetWords, words, deadline } = novel
  if (targetWords > 0 && words >= targetWords) return t('library.reached')
  if (targetWords > 0 && deadline) {
    const date = dayText(deadline, today, language)
    const pace = dailyPace(targetWords, words, deadline, today)
    return pace === null
      ? t('library.overdue', { date })
      : t('library.due', { date, pace: count(pace, language) })
  }
  if (novel.chapters === 0 && words === 0) return t('library.notStarted')
  return edited(novel, today, t, language)
}

export function wholeNumber(text: string): number | null {
  const latin = text
    .trim()
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 0xf))
  if (latin === '') return 0
  return /^\d+$/.test(latin) ? Number(latin) : null
}
