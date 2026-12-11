import { pageMetrics, type PageMetrics } from '@shared/pageSetup'
import type { DocNode } from '@shared/types'
import { getSchema } from '@tiptap/core'
import { Fragment } from '@tiptap/pm/model'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { editorExtensions } from '../editorExtensions'
import { PageMirror, positionOf } from './PageMirror'

const schema = getSchema(editorExtensions(() => ''))
const doc = (...content: DocNode[]) => schema.nodeFromJSON({ type: 'doc', content })
const node = (json: DocNode) => schema.nodeFromJSON(json)
const para = (text: string): DocNode => ({
  type: 'paragraph',
  content: [{ type: 'text', text }]
})
const original = HTMLElement.prototype.getBoundingClientRect
const tiny: PageMetrics = { ...pageMetrics('a4'), contentHeightPx: 48 }

let mirror: PageMirror

beforeEach(() => {
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this.classList.contains('page-mirror') || this.classList.contains('page-chapter-title')) {
      return new DOMRect(0, 0, 100, 0)
    }
    if (this.parentElement?.classList.contains('page-mirror')) {
      const index = [...this.parentElement.children].indexOf(this) - 1
      return new DOMRect(0, index * 24, 100, 24)
    }
    return new DOMRect(0, 0, 100, 24)
  }
  mirror = new PageMirror(schema, tiny, 'ltr', 'Chapter')
})

afterEach(() => {
  mirror.destroy()
  HTMLElement.prototype.getBoundingClientRect = original
})

describe('positionOf', () => {
  const body = doc(
    para('Hello'),
    {
      type: 'bulletList',
      content: [
        { type: 'listItem', content: [para('one')] },
        { type: 'listItem', content: [para('two')] }
      ]
    },
    para('end')
  )

  it('finds the position before a block', () => {
    expect(positionOf(body, { path: [0], offset: -1 })).toBe(0)
    expect(positionOf(body, { path: [1], offset: -1 })).toBe(7)
    expect(positionOf(body, { path: [2], offset: -1 })).toBe(body.content.size - 5)
  })

  it('finds a position inside text', () => {
    expect(positionOf(body, { path: [0], offset: 3 })).toBe(4)
    expect(body.textBetween(0, positionOf(body, { path: [0], offset: 3 }))).toBe('Hel')
  })

  it('finds a position inside a nested paragraph', () => {
    const pos = positionOf(body, { path: [1, 1, 0], offset: 2 })
    expect(body.textBetween(pos, pos + 1)).toBe('o')
    expect(positionOf(body, { path: [1, 1, 0], offset: -1 })).toBe(
      positionOf(body, { path: [1, 1], offset: -1 }) + 1
    )
  })
})

describe('the mirror', () => {
  it('reuses the DOM of blocks that did not change', async () => {
    const first = doc(para('one'), para('two'), para('three'))
    await mirror.layout(first)
    const before = [...mirror.element.querySelectorAll('p')]
    const edited = first.copy(Fragment.from([first.child(0), node(para('2')), first.child(2)]))
    await mirror.layout(edited)
    const after = [...mirror.element.querySelectorAll('p')]
    expect(after[0]).toBe(before[0])
    expect(after[1]).not.toBe(before[1])
    expect(after[2]).toBe(before[2])
  })

  it('reuses blocks after one is inserted or removed', async () => {
    const first = doc(para('one'), para('two'), para('three'))
    await mirror.layout(first)
    const before = [...mirror.element.querySelectorAll('p')]
    const withNew = first.copy(
      Fragment.from([first.child(0), node(para('new')), first.child(1), first.child(2)])
    )
    await mirror.layout(withNew)
    const after = [...mirror.element.querySelectorAll('p')]
    expect(after).toHaveLength(4)
    expect(after[0]).toBe(before[0])
    expect(after[2]).toBe(before[1])
    expect(after[3]).toBe(before[2])
    await mirror.layout(first)
    expect([...mirror.element.querySelectorAll('p')]).toHaveLength(3)
  })

  it('gives every empty block a line break', async () => {
    await mirror.layout(
      doc({ type: 'paragraph' }, { type: 'heading', attrs: { level: 1 } }, { type: 'codeBlock' })
    )
    expect(mirror.element.querySelectorAll('p > br, h1 > br, pre code > br')).toHaveLength(3)
  })

  it('gives a paragraph that ends in a hard break the same extra line as the editor', async () => {
    await mirror.layout(
      doc({ type: 'paragraph', content: [{ type: 'text', text: 'a' }, { type: 'hardBreak' }] })
    )
    expect(mirror.element.querySelector('p')!.innerHTML).toBe('a<br><br>')
  })

  it('carries the direction and the page text class', () => {
    mirror.destroy()
    mirror = new PageMirror(schema, tiny, 'rtl', 'x')
    expect(mirror.element.getAttribute('dir')).toBe('rtl')
    expect(mirror.element.classList.contains('page-text')).toBe(true)
    expect(mirror.element.style.getPropertyValue('--page-content-width')).toBe(
      `${tiny.contentWidthPx}px`
    )
  })

  it('finds the start of each page between blocks, with fills and positions', async () => {
    const body = doc(para('a'), para('b'), para('c'), para('d'), para('e'))
    const layout = await mirror.layout(body)
    expect(layout.count).toBe(3)
    expect(layout.breaks.map((entry) => entry.address)).toEqual([
      { path: [2], offset: -1 },
      { path: [4], offset: -1 }
    ])
    expect(layout.breaks.map((entry) => entry.pos)).toEqual([
      positionOf(body, { path: [2], offset: -1 }),
      positionOf(body, { path: [4], offset: -1 })
    ])
    expect(layout.breaks.map((entry) => entry.fill)).toEqual([0, 0])
    expect(layout.lastFill).toBe(24)
  })

  it('keeps one page for a short chapter', async () => {
    const layout = await mirror.layout(doc(para('a')))
    expect(layout).toEqual({ count: 1, breaks: [], lastFill: 24 })
  })

  it('removes its element when destroyed', () => {
    mirror.destroy()
    expect(document.querySelector('.page-mirror')).toBeNull()
  })
})
