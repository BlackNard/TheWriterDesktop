import type { BibleType } from './types'

export const BIBLE_TYPES: readonly BibleType[] = ['character', 'location', 'term']

export function canContainEntry(parent: BibleType | null, child: BibleType): boolean {
  if (child === 'location') return parent === null || parent === 'location'
  return parent === null
}
