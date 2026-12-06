import { describe, expect, it } from 'vitest'
import { countCharacters, countWords, foldForSearch, plainText, searchTerms } from './text'
import type { DocMark, DocNode } from './types'

const paragraph = (...content: DocNode[]): DocNode => ({ type: 'paragraph', content })
const text = (value: string, marks?: DocMark[]): DocNode => ({ type: 'text', text: value, marks })
const doc = (...content: DocNode[]): DocNode => ({ type: 'doc', content })

describe('plainText', () => {
  it('writes a link to another item as its label', () => {
    const link: DocNode = { type: 'wikiLink', attrs: { id: 'a', label: 'Mara' } }
    expect(plainText(doc(paragraph(text('See '), link, text(' now'))))).toBe('See Mara now')
    expect(plainText(doc(paragraph({ type: 'wikiLink', attrs: { id: 'a' } })))).toBe('')
  })

  it('is empty for an empty document or no document', () => {
    expect(plainText(null)).toBe('')
    expect(plainText({ type: 'doc' })).toBe('')
    expect(plainText(doc({ type: 'paragraph' }))).toBe('')
  })

  it('joins the pieces of one paragraph without adding spaces', () => {
    expect(plainText(doc(paragraph(text('Hel'), text('lo', [{ type: 'bold' }]))))).toBe('Hello')
  })

  it('puts each block and each hard break on its own line', () => {
    const value = doc(
      { type: 'heading', content: [text('Title')] },
      paragraph(text('one'), { type: 'hardBreak' }, text('two')),
      {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [paragraph(text('first'))] },
          { type: 'listItem', content: [paragraph(text('second'))] }
        ]
      }
    )
    expect(plainText(value)).toBe('Title\none\ntwo\nfirst\nsecond')
  })

  it('skips empty blocks', () => {
    expect(plainText(doc(paragraph(text('a')), { type: 'paragraph' }, paragraph(text('b'))))).toBe('a\nb')
  })
})

describe('countWords', () => {
  it.each<[string, number]>([
    ['', 0],
    ['   ', 0],
    ['one', 1],
    [' one  two\nthree\t', 3],
    ["don't stop well-known", 3],
    ['wait — what', 2],
    ['wait—what', 2],
    ['... , !', 0],
    ['chapter 12', 2],
    ['قَالَ الكاتبُ، ثمّ سكت.', 4],
    ['hello 😀', 1]
  ])('counts %j as %i', (value, expected) => {
    expect(countWords(value)).toBe(expected)
  })
})

describe('countCharacters', () => {
  it.each<[string, number]>([
    ['', 0],
    ['one two', 7],
    [' a\tb ', 5],
    ['ab\ncd\r\nef\u2028g\u2029h', 8],
    ['caf\u00e9', 4],
    ['cafe\u0301', 4],
    ['\u0642\u064e\u0627\u0644\u064e', 3],
    ['\u0643\u062a\u0640\u0627\u0628', 5],
    ['a\u200fb\u200dc\ufeff\u00ad', 3],
    ['hi \u{1f600}', 4],
    ['\u00a0', 1]
  ])('counts %j as %i', (value, expected) => {
    expect(countCharacters(value)).toBe(expected)
  })
})

describe('foldForSearch', () => {
  it('ignores case and Latin accents', () => {
    expect(foldForSearch('Café NAÏVE')).toBe('cafe naive')
  })

  it('ignores Arabic vowel marks and the elongation stroke', () => {
    expect(foldForSearch('مُحَمَّدٌ كت\u0640\u0640\u0640اب')).toBe('محمد كتاب')
  })

  it('treats the forms of alef, hamza carriers and final yeh alike', () => {
    expect(foldForSearch('أحمد إلى آخر')).toBe(foldForSearch('احمد الي اخر'))
  })
})

describe('folding what pasted and Arabic text carries', () => {
  it('ignores invisible characters inside words', () => {
    expect(foldForSearch('ex\u00adample a\u200fb\u061cc\u2060d\ufeff ك\u200dت')).toBe(
      'example abcd كت'
    )
  })

  it('treats Arabic and Persian digits and the tied teh like their plain forms', () => {
    expect(foldForSearch('١٢ ۳۴')).toBe('12 34')
    expect(foldForSearch('مدرسة')).toBe('مدرسه')
  })
})

describe('searchTerms', () => {
  it('splits a query into folded words and drops punctuation', () => {
    expect(searchTerms('  "Café" AND  أحمد* ')).toEqual(['cafe', 'and', 'احمد'])
    expect(searchTerms('— ""')).toEqual([])
  })
})
