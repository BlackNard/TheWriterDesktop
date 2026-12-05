import { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { editorExtensions } from './editorExtensions'

let editor: Editor

afterEach(() => editor.destroy())

function open(content: string, onUpdate: () => void = () => undefined): Editor {
  editor = new Editor({ extensions: editorExtensions(() => ''), content, injectCSS: false, onUpdate })
  return editor
}

const highlight = (...words: [string, string][]) => editor.commands.highlightWords(new Map(words))
const marked = () =>
  [...editor.view.dom.querySelectorAll('.overused-word')].map((element) => [
    element.textContent,
    element.getAttribute('title')
  ])

describe('highlighting overused words', () => {
  it('marks every use, across formatting, lines and both scripts', () => {
    open('<p>Sea, the <strong>s</strong>ea’s seaside<br>SEA</p><ul><li><p>البَحْرُ البحر</p></li></ul>')
    highlight(['sea', 'three'], ['البحر', 'two'])
    expect(marked().map(([text]) => text).join('|')).toBe('Sea|s|ea’s|SEA|البَحْرُ|البحر')
    expect(new Set(marked().map(([, title]) => title))).toEqual(new Set(['three', 'two']))
  })

  it('carries nothing but a class and the tooltip', () => {
    open('<p>harbour</p>')
    highlight(['harbour', 'Used 6 times'])
    const mark = editor.view.dom.querySelector('.overused-word')!
    expect(mark.getAttributeNames().sort()).toEqual(['class', 'title'])
  })

  it('changes neither the document nor its history and reports no update', () => {
    const onUpdate = vi.fn()
    open('<p>harbour harbour</p>', onUpdate)
    const before = editor.state.doc
    highlight(['harbour', 'twice'])
    highlight()
    expect(editor.state.doc).toBe(before)
    expect(editor.can().undo()).toBe(false)
    expect(onUpdate).not.toHaveBeenCalled()
    expect(marked()).toEqual([])
  })

  it('keeps the marks on their words while the writer types before them', () => {
    open('<p>the harbour</p>')
    highlight(['harbour', 'twice'])
    editor.commands.insertContentAt(1, 'Near ')
    expect(marked()).toEqual([['harbour', 'twice']])
  })
})
