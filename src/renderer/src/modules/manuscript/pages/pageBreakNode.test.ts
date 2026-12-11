import { countWords, plainText } from '@shared/text'
import type { DocNode } from '@shared/types'
import { Editor } from '@tiptap/core'
import { Selection } from '@tiptap/pm/state'
import { afterEach, describe, expect, it } from 'vitest'
import { editorExtensions } from '../editorExtensions'
import { chapterToMarkdown } from '@shared/exportDoc'
import { serializeDoc } from '@shared/doc'

let editor: Editor

afterEach(() => editor.destroy())

function open(content: string | DocNode, pageBreakKey = true): Editor {
  editor = new Editor({
    extensions: editorExtensions(() => '', undefined, { pageBreakKey }),
    content,
    injectCSS: false
  })
  return editor
}

function caretAfter(text: string): void {
  let found = -1
  editor.state.doc.descendants((node, pos) => {
    if (found < 0 && node.isText && node.text!.includes(text)) {
      found = pos + node.text!.indexOf(text) + text.length
    }
  })
  editor.commands.setTextSelection(found)
}

const json = () => editor.getJSON() as DocNode
const types = () => json().content!.map((node) => node.type)

describe('the page break node', () => {
  it('splits the paragraph at the caret and puts a break between the halves', () => {
    open('<p>Hello world</p>')
    caretAfter('Hello ')
    editor.commands.setPageBreak()
    expect(types()).toEqual(['paragraph', 'pageBreak', 'paragraph'])
    const [first, , last] = json().content!
    expect(first.content![0].text).toBe('Hello ')
    expect(last.content![0].text).toBe('world')
  })

  it('moves the caret to the start of the text after the break', () => {
    open('<p>Hello world</p>')
    caretAfter('Hello ')
    editor.commands.setPageBreak()
    const { $from } = editor.state.selection
    expect($from.parent.textContent).toBe('world')
    expect($from.parentOffset).toBe(0)
  })

  it('is bound to Mod-Enter and undone as one step', () => {
    open('<p>Hello world</p>')
    caretAfter('Hello ')
    const event = new KeyboardEvent('keydown', {
      key: 'Enter',
      ctrlKey: true,
      bubbles: true
    })
    editor.view.dom.dispatchEvent(event)
    expect(types()).toEqual(['paragraph', 'pageBreak', 'paragraph'])
    editor.commands.undo()
    expect(types()).toEqual(['paragraph'])
    expect(json().content![0].content![0].text).toBe('Hello world')
  })

  it('does not bind Mod-Enter when pages are off', () => {
    open('<p>Hello world</p>', false)
    caretAfter('Hello ')
    editor.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        bubbles: true
      })
    )
    expect(types()).not.toContain('pageBreak')
  })

  it('puts the break after a list when the caret is inside it', () => {
    open('<ul><li><p>one</p></li><li><p>two</p></li></ul><p>after</p>')
    caretAfter('one')
    editor.commands.setPageBreak()
    expect(types()).toEqual(['bulletList', 'pageBreak', 'paragraph'])
    expect(Selection.atEnd(editor.state.doc).$from.parent.textContent).toBe('after')
  })

  it('works in an empty chapter', () => {
    open('')
    editor.commands.setPageBreak()
    expect(types()).toEqual(['paragraph', 'pageBreak', 'paragraph'])
  })

  it('round-trips through its HTML', () => {
    open({
      type: 'doc',
      content: [{ type: 'paragraph' }, { type: 'pageBreak' }, { type: 'paragraph' }]
    })
    expect(editor.getHTML()).toContain('data-page-break')
    const again = open(editor.getHTML())
    expect(again.getJSON().content!.map((node) => node.type)).toEqual([
      'paragraph',
      'pageBreak',
      'paragraph'
    ])
  })

  it('is not counted as text, is accepted when saving and is dropped from Markdown', () => {
    const doc: DocNode = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'One two' }] },
        { type: 'pageBreak' },
        { type: 'paragraph', content: [{ type: 'text', text: 'three' }] }
      ]
    }
    expect(countWords(plainText(doc))).toBe(3)
    expect(plainText(doc)).toBe('One two\nthree')
    expect(() => serializeDoc(doc)).not.toThrow()
    expect(chapterToMarkdown({ id: 'a', title: 'A', direction: 'ltr', body: doc })).toBe(
      '# A\n\nOne two\n\nthree\n'
    )
  })
})
