import { foldForSearch, searchTerms } from '@shared/text'

export const MOST_SHOWN = 50

export interface Entry {
  id: string
  label: string
  kind: string
  run(): void | Promise<void>
}

function rank(label: string, query: string, terms: string[]): number {
  if (label.startsWith(query)) return 0
  const words = searchTerms(label)
  return terms.every((term) => words.some((word) => word.startsWith(term))) ? 1 : 2
}

export function findEntries(entries: Entry[], query: string): Entry[] {
  const terms = searchTerms(query)
  if (terms.length === 0) return entries.slice(0, MOST_SHOWN)
  const typed = foldForSearch(query.trim())
  return entries
    .filter((entry) => {
      const text = foldForSearch(`${entry.label} ${entry.kind}`)
      return terms.every((term) => text.includes(term))
    })
    .map((entry) => ({ entry, score: rank(foldForSearch(entry.label), typed, terms) }))
    .sort((first, second) => first.score - second.score)
    .slice(0, MOST_SHOWN)
    .map(({ entry }) => entry)
}
