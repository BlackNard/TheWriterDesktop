import { describe, expect, it } from 'vitest'
import { findFolded } from './find'

const found = (text: string, query: string) =>
  findFolded(text, query).map(({ start, end }) => text.slice(start, end))

describe('findFolded', () => {
  it('finds English words and parts of words whatever the case', () => {
    expect(findFolded('The Sea, the seaside', 'sea')).toEqual([
      { start: 4, end: 7 },
      { start: 13, end: 16 }
    ])
    expect(found('The Sea, the seaside', 'THE')).toEqual(['The', 'the'])
  })

  it('ignores accents on either side and keeps the original characters', () => {
    expect(found('A caf\u00e9 and a cafe\u0301', 'cafe')).toEqual(['caf\u00e9', 'cafe\u0301'])
    expect(found('cafe', 'caf\u00e9')).toEqual(['cafe'])
  })

  it('ignores vowel marks and covers those of the last letter', () => {
    const text = '\u0643\u064e\u062a\u064e\u0628\u064e \u0627\u0644\u0648\u0644\u062f'
    expect(findFolded(text, '\u0643\u062a\u0628')).toEqual([{ start: 0, end: 6 }])
    expect(found('\u0643\u062a\u0628', '\u0643\u064e\u062a\u064e\u0628\u064e')).toEqual([
      '\u0643\u062a\u0628'
    ])
  })

  it('ignores the elongation stroke', () => {
    expect(found('\u0643\u0640\u0640\u062a\u0627\u0628', '\u0643\u062a\u0627\u0628')).toEqual([
      '\u0643\u0640\u0640\u062a\u0627\u0628'
    ])
  })

  it('ignores hamza seats, the final ya and the ta marbuta', () => {
    expect(found('\u0623\u062d\u0645\u062f \u0625\u0644\u0649 \u0622\u062e\u0631', '\u0627\u062d\u0645\u062f')).toEqual([
      '\u0623\u062d\u0645\u062f'
    ])
    expect(found('\u0625\u0644\u0649', '\u0627\u0644\u064a')).toEqual(['\u0625\u0644\u0649'])
    expect(found('\u0645\u062f\u0631\u0633\u0629', '\u0645\u062f\u0631\u0633\u0647')).toEqual([
      '\u0645\u062f\u0631\u0633\u0629'
    ])
    expect(found('\u0627\u0654\u0645', '\u0627\u0645')).toEqual(['\u0627\u0654\u0645'])
  })

  it('treats Arabic digits as Western ones', () => {
    expect(found('\u0639\u0627\u0645 \u0662\u0660\u0662\u0666', '2026')).toEqual([
      '\u0662\u0660\u0662\u0666'
    ])
    expect(found('Room 12', '\u0661\u0662')).toEqual(['12'])
    expect(found('\u06f4\u06f5', '45')).toEqual(['\u06f4\u06f5'])
  })

  it('finds a word with or without the Arabic article', () => {
    const text = '\u0628\u064a\u062a \u0648\u0627\u0644\u0628\u064a\u062a'
    expect(findFolded(text, '\u0628\u064a\u062a')).toEqual([
      { start: 0, end: 3 },
      { start: 7, end: 10 }
    ])
  })

  it('treats a non-breaking space as a space', () => {
    expect(found('the\u00a0sea', 'the sea')).toEqual(['the\u00a0sea'])
  })

  it('keeps places right around characters outside the basic plane', () => {
    expect(findFolded('\u{1f30a} wave', 'wave')).toEqual([{ start: 3, end: 7 }])
  })

  it('covers a whole ligature and never returns overlapping places', () => {
    expect(findFolded('\ufefb', '\u0627')).toEqual([{ start: 0, end: 1 }])
    expect(findFolded('wait\u2026', '.')).toEqual([{ start: 4, end: 5 }])
    expect(found('aaaa', 'aa')).toEqual(['aa', 'aa'])
  })

  it.each(['', '   ', '\u064e', '\u0640'])('finds nothing for a query without letters: %j', (query) => {
    expect(findFolded('a b \u0643\u064e', query)).toEqual([])
  })
})
