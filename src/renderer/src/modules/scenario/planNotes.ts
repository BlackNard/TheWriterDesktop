import { TEXT_LIMITS } from '@shared/manuscript'
import { foldForSearch } from '@shared/text'
import type { ManuscriptItem } from '@shared/types'
import { pendingValue } from '../../state/autosave'

export type CardTextKey = keyof typeof TEXT_LIMITS

export const DETAIL_KEYS = ['characters', 'place', 'time', 'goal', 'conflict', 'outcome'] as const

const WRITTEN: readonly CardTextKey[] = ['heading', 'synopsis', ...DETAIL_KEYS]

export const cardText = (card: ManuscriptItem, key: CardTextKey): string =>
  pendingValue<string>(`field:${card.id}:${key}`) ?? card[key]

export const hasNotes = (card: ManuscriptItem): boolean =>
  WRITTEN.some((key) => cardText(card, key).trim() !== '')

export function matches(card: ManuscriptItem, query: string): boolean {
  const wanted = foldForSearch(query.trim())
  return WRITTEN.some((key) => foldForSearch(cardText(card, key)).includes(wanted))
}

export const summary = (card: ManuscriptItem): string =>
  cardText(card, 'heading') || cardText(card, 'synopsis').split('\n')[0]
