import { foldForSearch } from './text'
import type { SearchMatch } from './types'

export interface TextRange {
  start: number
  end: number
}

export const SEARCH_LIMITS = { query: 200, perChapter: 20, inAll: 200 } as const

const CONTEXT = 40
const CUT = '\u2026'
const MARK = /\p{M}/u
const LEADING_MARKS = /^\p{M}+/u
const SPACE = /\s/u
const folded = new Map<string, string>()

function fold(character: string): string {
  let value = folded.get(character)
  if (value === undefined) {
    value = foldForSearch(character)
    folded.set(character, value)
  }
  return value
}

function afterMarks(text: string, from: number): number {
  let end = from
  while (end < text.length) {
    const next = String.fromCodePoint(text.codePointAt(end)!)
    if (!MARK.test(next)) break
    end += next.length
  }
  return end
}

export function findFolded(text: string, query: string): TextRange[] {
  const needle = Array.from(query, fold).join('')
  if (!needle.trim()) return []
  let haystack = ''
  const starts: number[] = []
  const ends: number[] = []
  let at = 0
  for (const character of text) {
    const value = fold(character)
    for (let index = 0; index < value.length; index += 1) {
      starts.push(at)
      ends.push(at + character.length)
    }
    haystack += value
    at += character.length
  }
  const ranges: TextRange[] = []
  let covered = 0
  let from = haystack.indexOf(needle)
  while (from !== -1) {
    const start = starts[from]
    let next = from + 1
    if (start >= covered) {
      covered = afterMarks(text, ends[from + needle.length - 1])
      ranges.push({ start, end: covered })
      next = from + needle.length
    }
    from = haystack.indexOf(needle, next)
  }
  return ranges
}

function leading(text: string): string {
  const characters = Array.from(text)
  if (characters.length <= CONTEXT) return text
  const tail = characters.slice(-CONTEXT).join('')
  const space = tail.search(SPACE)
  return CUT + (space === -1 ? tail.replace(LEADING_MARKS, '') : tail.slice(space + 1))
}

function trailing(text: string): string {
  const characters = Array.from(text)
  if (characters.length <= CONTEXT) return text
  const head = characters.slice(0, CONTEXT)
  const space = head.findLastIndex((character) => SPACE.test(character))
  return head.slice(0, space > 0 ? space : CONTEXT).join('') + CUT
}

export function snippet(line: string, { start, end }: TextRange): Omit<SearchMatch, 'occurrence'> {
  return {
    before: leading(line.slice(0, start)),
    match: line.slice(start, end),
    after: trailing(line.slice(end))
  }
}
