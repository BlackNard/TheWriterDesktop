import { describe, expect, it } from 'vitest'
import {
  compareAddresses,
  isValidAddress,
  splitPages,
  textblockSize,
  validBreaks,
  type BreakAddress
} from './pageAddress'
import type { DocNode } from './types'
import { ValidationError } from './validation'

const text = (value: string): DocNode => ({ type: 'text', text: value })
const para = (...children: DocNode[]): DocNode => ({ type: 'paragraph', content: children })
const doc = (...content: DocNode[]): DocNode => ({ type: 'doc', content })
const item = (...children: DocNode[]): DocNode => ({ type: 'listItem', content: [para(...children)] })

describe('splitting pages', () => {
  it('splits a paragraph at an offset into a head and a tail', () => {
    const pages = splitPages(doc(para(text('Hello world'))), [{ path: [0], offset: 6 }])
    expect(pages).toEqual([
      [{ type: 'paragraph', attrs: { split: 'head' }, content: [text('Hello ')] }],
      [{ type: 'paragraph', attrs: { split: 'tail' }, content: [text('world')] }]
    ])
  })

  it('keeps the marks of text it cuts in two', () => {
    const bold = { type: 'bold' }
    const pages = splitPages(doc(para({ type: 'text', text: 'abcdef', marks: [bold] })), [
      { path: [0], offset: 2 }
    ])
    expect(pages[0][0].content).toEqual([{ type: 'text', text: 'ab', marks: [bold] }])
    expect(pages[1][0].content).toEqual([{ type: 'text', text: 'cdef', marks: [bold] }])
  })

  it('counts a hard break as one position', () => {
    const body = doc(para(text('ab'), { type: 'hardBreak' }, text('cd')))
    expect(textblockSize(body.content![0])).toBe(5)
    const pages = splitPages(body, [{ path: [0], offset: 3 }])
    expect(pages[0][0].content).toEqual([text('ab'), { type: 'hardBreak' }])
    expect(pages[1][0].content).toEqual([text('cd')])
  })

  it('starts a page at a whole block', () => {
    const body = doc(para(text('a')), para(text('b')), para(text('c')))
    const pages = splitPages(body, [{ path: [1], offset: -1 }])
    expect(pages).toEqual([[body.content![0]], [body.content![1], body.content![2]]])
  })

  it('splits inside the second item of a list and keeps the list on both pages', () => {
    const body = doc({
      type: 'bulletList',
      content: [item(text('one')), item(text('two words')), item(text('three'))]
    })
    const pages = splitPages(body, [{ path: [0, 1, 0], offset: 4 }])
    expect(pages).toHaveLength(2)
    const [first, second] = pages.map((page) => page[0])
    expect(first.type).toBe('bulletList')
    expect(second.type).toBe('bulletList')
    expect(first.content).toHaveLength(2)
    expect(second.content).toHaveLength(2)
    expect(second.content![0].attrs?.split).toBe('tail')
    expect(second.content![0].content![0].content).toEqual([text('words')])
  })

  it('continues the numbering of an ordered list on the next page', () => {
    const body = doc({
      type: 'orderedList',
      content: [item(text('a')), item(text('b')), item(text('c')), item(text('d'))]
    })
    const pages = splitPages(body, [{ path: [0, 2], offset: -1 }])
    expect(pages[0][0].content).toHaveLength(2)
    expect(pages[1][0].attrs?.start).toBe(3)
    expect(pages[1][0].content).toHaveLength(2)
  })

  it('splits twice inside one paragraph', () => {
    const pages = splitPages(doc(para(text('aaabbbccc'))), [
      { path: [0], offset: 3 },
      { path: [0], offset: 6 }
    ])
    expect(pages.map((page) => page[0].content![0].text)).toEqual(['aaa', 'bbb', 'ccc'])
    expect(pages.map((page) => page[0].attrs?.split)).toEqual(['head', 'both', 'tail'])
  })

  it('returns the whole chapter as one page without breaks, and one empty page for no body', () => {
    const body = doc(para(text('a')))
    expect(splitPages(body, [])).toEqual([body.content])
    expect(splitPages(null, [])).toEqual([[]])
  })

  it('reproduces all the text exactly once across pages', () => {
    const body = doc(para(text('The quick brown fox')), para(text('jumps over')))
    const breaks: BreakAddress[] = [
      { path: [0], offset: 4 },
      { path: [0], offset: 10 },
      { path: [1], offset: -1 }
    ]
    const joined = splitPages(body, breaks)
      .flat()
      .map((block) => block.content!.map((child) => child.text).join(''))
      .join('|')
    expect(joined).toBe('The |quick |brown fox|jumps over')
  })
})

describe('break addresses', () => {
  const body = doc(
    para(text('Hello')),
    { type: 'bulletList', content: [item(text('one')), item(text('two'))] },
    { type: 'pageBreak' }
  )

  it('accepts block starts and offsets inside text', () => {
    expect(isValidAddress(body, { path: [0], offset: 3 })).toBe(true)
    expect(isValidAddress(body, { path: [1], offset: -1 })).toBe(true)
    expect(isValidAddress(body, { path: [1, 1], offset: -1 })).toBe(true)
    expect(isValidAddress(body, { path: [1, 1, 0], offset: 2 })).toBe(true)
    expect(isValidAddress(body, { path: [2], offset: -1 })).toBe(true)
  })

  it.each<[string, BreakAddress]>([
    ['offset zero', { path: [0], offset: 0 }],
    ['an offset at the end', { path: [0], offset: 5 }],
    ['an offset past the end', { path: [0], offset: 9 }],
    ['a missing block', { path: [7], offset: -1 }],
    ['an offset in a list', { path: [1], offset: 2 }],
    ['an offset in a page break', { path: [2], offset: 1 }],
    ['an empty path', { path: [], offset: -1 }],
    ['a path through text', { path: [0, 0], offset: -1 }],
    ['a fractional offset', { path: [0], offset: 1.5 }],
    ['a negative index', { path: [-1], offset: -1 }]
  ])('refuses %s', (_name, address) => {
    expect(isValidAddress(body, address)).toBe(false)
  })

  it('validates a whole list in document order', () => {
    const list = [
      { path: [0], offset: 2 },
      { path: [0], offset: 4 },
      { path: [1, 0], offset: -1 },
      { path: [1, 1, 0], offset: 1 }
    ]
    expect(validBreaks(body, list)).toEqual(list)
    expect(validBreaks(null, [])).toEqual([])
    expect(validBreaks(body, [])).toEqual([])
  })

  it.each<[string, unknown]>([
    ['not a list', 'x'],
    ['out of order', [{ path: [1], offset: -1 }, { path: [0], offset: 2 }]],
    ['repeated', [{ path: [0], offset: 2 }, { path: [0], offset: 2 }]],
    ['past the end', [{ path: [0], offset: 99 }]],
    ['a bad path', [{ path: ['a'], offset: -1 }]],
    ['too many', Array.from({ length: 10_001 }, () => ({ path: [0], offset: -1 }))],
    ['missing fields', [{}]]
  ])('refuses breaks that are %s', (_name, value) => {
    expect(() => validBreaks(body, value)).toThrow(ValidationError)
  })

  it('refuses any break for a chapter without text', () => {
    expect(() => validBreaks(null, [{ path: [0], offset: -1 }])).toThrow(ValidationError)
  })

  it('orders addresses by path and then offset', () => {
    expect(compareAddresses({ path: [0], offset: 5 }, { path: [1], offset: -1 })).toBeLessThan(0)
    expect(compareAddresses({ path: [1], offset: -1 }, { path: [1, 0], offset: -1 })).toBeLessThan(0)
    expect(compareAddresses({ path: [1], offset: 3 }, { path: [1], offset: 7 })).toBeLessThan(0)
  })
})
