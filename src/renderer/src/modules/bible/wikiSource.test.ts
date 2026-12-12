// @vitest-environment jsdom
import type { DocNode, LinkTarget } from '@shared/types'
import { Editor } from '@tiptap/core'
import { StarterKit } from '@tiptap/starter-kit'
import { afterEach, describe, expect, it } from 'vitest'
import { WikiLinks } from './wikiLinks'
import { savedBody, WikiSource } from './wikiSource'

const targets = [
  { id: 'h', title: 'Harbour' },
  { id: 'p', title: 'Pier' }
] as LinkTarget[]
const link = { type: 'wikiLink', attrs: { id: 'h', label: 'Harbour' } }
const doc = (...content: DocNode[]): DocNode => ({
  type: 'doc',
  content: [{ type: 'paragraph', content }]
})
const text = (value: string): DocNode => ({ type: 'text', text: value })
const original = doc(text('At '), link, text(' now'))

let editor: Editor

function open(content: DocNode = original, onOpen: (id: string) => void = () => undefined) {
  editor = new Editor({
    element: document.body.appendChild(document.createElement('div')),
    extensions: [
      StarterKit.configure({ link: false }),
      WikiSource,
      WikiLinks.configure({ targets: () => targets, onOpen })
    ],
    content
  })
  return editor
}

const shown = () => editor.state.doc.textBetween(0, editor.state.doc.content.size, '', (leaf) => `<${leaf.attrs.label}>`)
const saved = () => savedBody(editor.state.doc.toJSON() as DocNode, targets)
const cursor = (position: number) => editor.commands.setTextSelection(position)
const rename = (name: string) =>
  editor.chain().setTextSelection({ from: 6, to: 13 }).insertContent(name).run()

afterEach(() => editor.destroy())

describe('editing a wiki link', () => {
  it('shows the brackets when the cursor reaches the link from after it', () => {
    open()
    cursor(5)
    expect(shown()).toBe('At [[Harbour]] now')
    expect(editor.state.selection.from).toBe(15)
  })

  it('shows the brackets when the cursor reaches the link from before it', () => {
    open()
    cursor(4)
    expect(shown()).toBe('At [[Harbour]] now')
    expect(editor.state.selection.from).toBe(4)
  })

  it('turns back into a link when the cursor leaves', () => {
    open()
    cursor(5)
    cursor(1)
    expect(shown()).toBe('At <Harbour> now')
    expect(editor.getJSON()).toEqual(original)
  })

  it('saves the link, not the brackets, while it is being edited', () => {
    open()
    cursor(5)
    expect(saved()).toEqual(original)
  })

  it('links to the note whose name was typed instead', () => {
    open()
    cursor(5)
    rename('Pier')
    cursor(1)
    expect(editor.getJSON()).toEqual(
      doc(text('At '), { type: 'wikiLink', attrs: { id: 'p', label: 'Pier' } }, text(' now'))
    )
  })

  it('leaves a name that matches no note as typed', () => {
    open()
    cursor(5)
    rename('Nowhere')
    expect(saved()).toEqual(doc(text('At [[Nowhere]] now')))
    cursor(1)
    expect(editor.getJSON()).toEqual(doc(text('At [[Nowhere]] now')))
  })

  it('keeps the formatting of the link', () => {
    const bold = doc(text('At '), { ...link, marks: [{ type: 'bold' }] }, text(' now'))
    open(bold)
    cursor(5)
    expect(saved()).toEqual(bold)
    cursor(1)
    expect(editor.getJSON()).toEqual(bold)
  })

  it('does not open a link that was just inserted', () => {
    open(doc(text('At ')))
    editor.chain().setTextSelection(4).insertContent(link).run()
    expect(shown()).toBe('At <Harbour>')
  })

  it('opens it when the space after it is deleted', () => {
    open()
    cursor(1)
    editor.commands.deleteRange({ from: 5, to: 6 })
    cursor(5)
    expect(shown()).toBe('At [[Harbour]]now')
  })

  it('opens a clicked link without moving the cursor into it', () => {
    const opened: string[] = []
    open(original, (id) => opened.push(id))
    const span = editor.view.dom.querySelector('.wiki-link') as HTMLElement
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    span.dispatchEvent(press)
    span.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(press.defaultPrevented).toBe(true)
    expect(opened).toEqual(['h'])
    expect(shown()).toBe('At <Harbour> now')
  })

  it('never draws a box around a link', () => {
    open()
    expect(editor.schema.nodes.wikiLink.spec.selectable).toBe(false)
  })
})
