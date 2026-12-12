// @vitest-environment jsdom
import type { DocNode, LinkTarget } from '@shared/types'
import { Editor } from '@tiptap/core'
import { StarterKit } from '@tiptap/starter-kit'
import { afterEach, describe, expect, it } from 'vitest'
import { WikiLinks, type Suggest } from './wikiLinks'
import { loadedBody, savedBody } from './wikiSource'

const targets = [
  { id: 'h', title: 'Harbour' },
  { id: 'p', title: 'Pier' }
] as LinkTarget[]
const link = (label = 'Harbour', id = 'h'): DocNode => ({ type: 'wikiLink', attrs: { id, label } })
const doc = (...content: DocNode[]): DocNode => ({
  type: 'doc',
  content: [{ type: 'paragraph', content }]
})
const text = (value: string): DocNode => ({ type: 'text', text: value })
const original = doc(text('At '), link(), text(' now'))

let editor: Editor
let opened: string[]
let suggested: Suggest | null

function open(content: DocNode = original) {
  opened = []
  suggested = null
  editor = new Editor({
    element: document.body.appendChild(document.createElement('div')),
    extensions: [
      StarterKit.configure({ link: false }),
      WikiLinks.configure({
        targets: () => targets,
        onOpen: (id) => opened.push(id),
        onSuggest: (next) => (suggested = next)
      })
    ],
    content: loadedBody(content)
  })
  return editor
}

const saved = () => savedBody(editor.state.doc.toJSON() as DocNode, targets)
const cursor = (position: number) => editor.commands.setTextSelection(position)
const span = () => editor.view.dom.querySelector('.wiki-link') as HTMLElement
const isOpen = () => span().classList.contains('wiki-open')
const rename = (name: string) =>
  editor.chain().setTextSelection({ from: 5, to: 12 }).insertContent(name).run()

function press() {
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
  span().dispatchEvent(down)
  span().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  return down
}

document.elementFromPoint = () => null
globalThis.ClipboardEvent ??= class extends Event {} as unknown as typeof ClipboardEvent

afterEach(() => editor.destroy())

describe('editing a wiki link', () => {
  it('loads and saves a note without changing it', () => {
    open()
    expect(saved()).toEqual(original)
  })

  it('shows the brackets while the cursor is beside or inside the link', () => {
    open()
    for (const position of [4, 6, 13]) {
      cursor(position)
      expect(isOpen()).toBe(true)
    }
    cursor(1)
    expect(isOpen()).toBe(false)
  })

  it('puts the brackets around the name, outside the text of the link', () => {
    open()
    cursor(6)
    const marks = [...editor.view.dom.querySelectorAll('.wiki-bracket')]
    expect(marks.map((mark) => mark.textContent)).toEqual(['[[', ']]'])
    expect(marks[0].nextElementSibling ?? marks[0].nextSibling).toBe(span())
    expect(span().textContent).toBe('Harbour')
    cursor(1)
    expect(editor.view.dom.querySelector('.wiki-bracket')).toBeNull()
  })

  it('never changes the note just by moving the cursor, so undo stays exact', () => {
    open()
    const before = editor.state.doc
    for (const position of [4, 6, 13, 1]) cursor(position)
    expect(editor.state.doc.eq(before)).toBe(true)
    expect(editor.can().undo()).toBe(false)
  })

  it('links to the note whose name was typed instead, and undoes cleanly', () => {
    open()
    rename('Pier')
    expect(saved()).toEqual(doc(text('At '), link('Pier', 'p'), text(' now')))
    editor.commands.undo()
    expect(saved()).toEqual(original)
  })

  it('saves a name that matches no note as typed text', () => {
    open()
    rename('Nowhere')
    expect(saved()).toEqual(doc(text('At [[Nowhere]] now')))
    expect(span().classList.contains('wiki-missing')).toBe(true)
  })

  it('drops a link whose name was removed', () => {
    open()
    editor.commands.deleteRange({ from: 5, to: 12 })
    expect(saved()).toEqual(doc(text('At  now')))
  })

  it('keeps a link whose title has brackets of its own', () => {
    const odd = doc(text('At '), link('Act [1]', 'a'))
    open(odd)
    cursor(6)
    cursor(1)
    expect(saved()).toEqual(odd)
  })

  it('keeps formatting, also when only part of the name is formatted', () => {
    const bold = doc(text('At '), { ...link(), marks: [{ type: 'bold' }] }, text(' now'))
    open(bold)
    expect(saved()).toEqual(bold)
    editor.commands.setContent(loadedBody(original))
    editor.chain().setTextSelection({ from: 7, to: 9 }).toggleBold().run()
    expect(saved()).toEqual(bold)
  })

  it('keeps a link that is cut and pasted', () => {
    open()
    const slice = editor.state.doc.slice(4, 13)
    editor.view.dispatch(editor.state.tr.delete(4, 13))
    editor.view.dispatch(editor.state.tr.replace(4, 4, slice))
    expect(saved()).toEqual(original)
  })

  it('opens a clicked link without moving the cursor into it', () => {
    open()
    cursor(1)
    expect(press().defaultPrevented).toBe(true)
    expect(opened).toEqual(['h'])
  })

  it('lets a click place the cursor in a link that is being edited', () => {
    open()
    cursor(6)
    editor.view.dom.classList.add('ProseMirror-focused')
    span().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(opened).toEqual([])
  })

  const lines = () => saved().content as DocNode[]
  const enter = (shiftKey = false) =>
    editor.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', shiftKey, bubbles: true, cancelable: true })
    )

  it('keeps the link whole when Enter is pressed inside it', () => {
    open()
    cursor(8)
    enter()
    expect(lines()).toHaveLength(2)
    expect(lines()[0].content).toEqual([text('At '), link()])
    expect(lines()[1].content).toEqual([text(' now')])
  })

  it('keeps the link whole when a line break is typed inside it', () => {
    open()
    cursor(8)
    enter(true)
    expect(lines()[0].content).toEqual([text('At '), link(), { type: 'hardBreak' }, text(' now')])
  })

  it('keeps the link whole when several lines are pasted into it', () => {
    open()
    cursor(8)
    editor.view.pasteText('one\n\ntwo')
    expect(JSON.stringify(saved())).toContain(JSON.stringify(link()))
  })

  it('lets a plain word be pasted into the name', () => {
    open()
    cursor(12)
    editor.view.pasteText('side')
    expect(span().textContent).toBe('Harbourside')
  })

  it('suggests notes only while the name of a link is being changed', () => {
    open()
    editor.view.hasFocus = () => true
    rename('Pie')
    expect(suggested?.query).toBe('Pie')
    cursor(1)
    expect(suggested).toBeNull()
    cursor(6)
    expect(suggested).toBeNull()
  })

  it('never draws a box around a link', () => {
    open()
    expect(editor.schema.nodes.wikiLink.spec.selectable).toBe(false)
  })
})
