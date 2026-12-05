import { findFolded } from '@shared/find'
import { plainText } from '@shared/text'
import type { DocNode } from '@shared/types'
import { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it } from 'vitest'
import { editorExtensions } from './editorExtensions'
import { findInDoc, selectFound } from './foundText'

const text = (value: string): DocNode => ({ type: 'text', text: value })
const paragraph = (...content: DocNode[]): DocNode => ({ type: 'paragraph', content })

const BODY: DocNode = {
  type: 'doc',
  content: [
    paragraph(text('sea and se'), { type: 'text', text: 'a', marks: [{ type: 'bold' }] }),
    paragraph(text('the'), { type: 'hardBreak' }, text('Sea')),
    {
      type: 'bulletList',
      content: [{ type: 'listItem', content: [paragraph(text('seaside'))] }]
    },
    { type: 'codeBlock', content: [text('one\nsea')] },
    paragraph(text('\u0627\u0644\u0628\u064e\u064a\u0652\u062a\u0650'))
  ]
}

let editor: Editor | undefined

const open = () => {
  editor = new Editor({ extensions: editorExtensions(() => ''), content: BODY, injectCSS: false })
  return editor
}

const between = (current: Editor, match: { from: number; to: number }) =>
  current.state.doc.textBetween(match.from, match.to)

afterEach(() => editor?.destroy())

describe('findInDoc', () => {
  it('counts the occurrences the way the manuscript search does', () => {
    const current = open()
    const lines = plainText(current.getJSON() as DocNode).split('\n')
    const searched = lines.flatMap((line) =>
      findFolded(line, 'sea').map(({ start, end }) => line.slice(start, end))
    )
    const found = findInDoc(current.state.doc, 'sea').map((match) => between(current, match))
    expect(found).toEqual(searched)
    expect(found).toEqual(['sea', 'sea', 'Sea', 'sea', 'sea'])
  })

  it('covers Arabic letters together with their marks', () => {
    const current = open()
    const [match] = findInDoc(current.state.doc, '\u0628\u064a\u062a')
    expect(between(current, match)).toBe('\u0628\u064e\u064a\u0652\u062a\u0650')
  })
})

describe('selectFound', () => {
  it('selects the asked occurrence, or the last one when the text has fewer', () => {
    const current = open()
    const matches = findInDoc(current.state.doc, 'sea')
    expect(selectFound(current, { query: 'sea', occurrence: 2 })).toBe(true)
    expect(current.state.selection).toMatchObject({ from: matches[2].from, to: matches[2].to })
    expect(selectFound(current, { query: 'sea', occurrence: 40 })).toBe(true)
    expect(current.state.selection.from).toBe(matches[4].from)
  })

  it('leaves the selection alone when the words are gone', () => {
    const current = open()
    const before = current.state.selection
    expect(selectFound(current, { query: 'mountain', occurrence: 0 })).toBe(false)
    expect(current.state.selection.eq(before)).toBe(true)
  })
})
