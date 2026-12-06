import { foldForSearch } from './text'

const MIN_NAME = 2
const CLITICS = '[\\u0648\\u0641\\u0628\\u0644\\u0643]{0,2}(?:\\u0627\\u0644)?'
const ARABIC_START = /^[؀-ۿ]/u

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}

export function matcherFor(names: readonly string[]): RegExp | null {
  const folded = [...new Set(names.map((name) => foldForSearch(name).trim().replace(/\s+/gu, ' ')))]
    .filter((name) => [...name].length >= MIN_NAME)
    .sort((first, second) => second.length - first.length)
  if (folded.length === 0) return null
  const parts = folded.map((name) =>
    ARABIC_START.test(name) ? `(?:${CLITICS})?${escaped(name)}` : escaped(name)
  )
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${parts.join('|')})(?![\\p{L}\\p{N}])`, 'u')
}

export function appearsIn(foldedBody: string, matcher: RegExp | null): boolean {
  return matcher !== null && matcher.test(foldedBody)
}
