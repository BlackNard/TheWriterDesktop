import { describe, expect, it } from 'vitest'
import { clampThreshold, findOverused, OVERUSED_THRESHOLD, wordSpans } from './overused'

const times = (word: string, count: number) => Array.from({ length: count }, () => word).join(' ')
const counts = (text: string, threshold = 1) =>
  findOverused(text, threshold).map((found) => [found.word, found.count])

describe('findOverused', () => {
  it('calls a word overused only when it is used more than the threshold', () => {
    const text = `${times('harbour', 6)} ${times('tide', 5)}`
    expect(counts(text, OVERUSED_THRESHOLD.initial)).toEqual([['harbour', 6]])
    expect(counts(text, 4)).toEqual([
      ['harbour', 6],
      ['tide', 5]
    ])
  })

  it('lists the most used first and otherwise in the order they appear', () => {
    expect(counts('zebra apple apple zebra mango mango mango')).toEqual([
      ['mango', 3],
      ['zebra', 2],
      ['apple', 2]
    ])
  })

  it('compares without case, accents or punctuation and counts a possessive with its name', () => {
    expect(counts('Layla, LAYLA! Layla\u2019s \u201clayla\u201d')).toEqual([['layla', 4]])
    expect(counts('Caf\u00e9 cafe')).toEqual([['caf\u00e9', 2]])
    expect(counts("don't don\u2019t")).toEqual([["don't", 2]])
    expect(counts('well-known well, known')).toEqual([['known', 2]])
  })

  it('leaves out short words and common words of both languages', () => {
    expect(counts('ox ox 12 12 1999 1999 the the The very very')).toEqual([])
    expect(counts('على على علَى هذا هذا التي التي أيضاً ايضا it\u2019s it\u2019s')).toEqual([])
  })

  it('compares Arabic without vowel marks, elongation or hamza seats', () => {
    expect(counts('البَحْر البحر البحــر أمل امل')).toEqual([
      ['البحر', 3],
      ['أمل', 2]
    ])
  })

  it('does not count vowel marks as letters', () => {
    expect(counts('مِنَ مِنَ يَدٌ يَدٌ')).toEqual([])
  })
})

describe('wordSpans', () => {
  it('says where each counted word stands, marks included', () => {
    const text = 'The البَحْرُ, sea\u2019s edge.'
    expect(wordSpans(text).map((span) => text.slice(span.start, span.end))).toEqual([
      'البَحْرُ',
      'sea\u2019s',
      'edge'
    ])
  })
})

describe('clampThreshold', () => {
  it.each<[number, number]>([
    [5, 5],
    [0, 1],
    [-3, 1],
    [100, 99],
    [7.6, 8],
    [Number.NaN, 5]
  ])('turns %d into %i', (value, expected) => {
    expect(clampThreshold(value)).toBe(expected)
  })
})
