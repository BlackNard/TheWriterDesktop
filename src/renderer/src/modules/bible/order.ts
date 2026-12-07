import type { BibleEntry, BibleType } from '@shared/types'

export function sorted(entries: BibleEntry[], language: string): BibleEntry[] {
  const collator = new Intl.Collator(language, { numeric: true, sensitivity: 'base' })
  return [...entries].sort(
    (first, second) => collator.compare(first.title, second.title) || first.position - second.position
  )
}

export interface Row {
  entry: BibleEntry
  regions: BibleEntry[]
}

export function rowsOf(entries: BibleEntry[], typeKey: BibleType, language: string): Row[] {
  const ordered = sorted(
    entries.filter((entry) => entry.typeKey === typeKey),
    language
  )
  return ordered
    .filter((entry) => entry.parentId === null)
    .map((entry) => ({ entry, regions: ordered.filter((other) => other.parentId === entry.id) }))
}
