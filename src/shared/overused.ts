import { AR_STOP_WORDS, EN_STOP_WORDS } from './stopWords'
import { foldForSearch } from './text'

export const OVERUSED_THRESHOLD = { initial: 5, min: 1, max: 99 } as const

const SHORTEST = 3
const WORD =
  /[\p{L}\p{N}](?:[\p{L}\p{N}\p{M}\u0640\u00ad\u061c\u200b-\u200f\u2060\ufeff]|['\u2019](?=\p{L}))*/gu
const UNSHOWN = /[\u064b-\u065f\u0670\u0640\u00ad\u061c\u200b-\u200f\u2060\ufeff]/g
const POSSESSIVE = /'s$/i

const STOP_WORDS = new Set([...EN_STOP_WORDS, ...AR_STOP_WORDS].map(foldForSearch))

export interface WordSpan {
  start: number
  end: number
  word: string
  key: string
}

export interface OverusedWord {
  word: string
  key: string
  count: number
}

export function wordSpans(text: string): WordSpan[] {
  const spans: WordSpan[] = []
  for (const found of text.matchAll(WORD)) {
    const written = found[0].replace(/\u2019/g, "'").replace(POSSESSIVE, '')
    const key = foldForSearch(written)
    if ((key.match(/\p{L}/gu)?.length ?? 0) < SHORTEST || STOP_WORDS.has(key)) continue
    spans.push({
      start: found.index,
      end: found.index + found[0].length,
      word: written.normalize('NFC').replace(UNSHOWN, '').toLowerCase(),
      key
    })
  }
  return spans
}

export function findOverused(text: string, threshold: number): OverusedWord[] {
  const counted = new Map<string, OverusedWord>()
  for (const { key, word } of wordSpans(text)) {
    const known = counted.get(key)
    if (known) known.count += 1
    else counted.set(key, { key, word, count: 1 })
  }
  return [...counted.values()]
    .filter((found) => found.count > threshold)
    .sort((first, second) => second.count - first.count)
}

export function clampThreshold(value: number): number {
  if (!Number.isFinite(value)) return OVERUSED_THRESHOLD.initial
  return Math.min(OVERUSED_THRESHOLD.max, Math.max(OVERUSED_THRESHOLD.min, Math.round(value)))
}
