import { pageHtml } from '@shared/pageHtml'
import type { DocNode } from '@shared/types'
import { getSchema } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { editorExtensions } from '../editorExtensions'
import { serializeBlock, serializerFor } from './serialize'

const schema = getSchema(editorExtensions(() => ''))
const serializer = serializerFor(schema)

const text = (value: string, ...marks: string[]): DocNode => ({
  type: 'text',
  text: value,
  ...(marks.length > 0 ? { marks: marks.map((type) => ({ type })) } : {})
})

const fixture: DocNode[] = [
  { type: 'heading', attrs: { level: 1 }, content: [text('Title & <more>')] },
  {
    type: 'heading',
    attrs: { level: 2, align: 'center' },
    content: [text('Middle')]
  },
  { type: 'heading', attrs: { level: 3 }, content: [] },
  {
    type: 'paragraph',
    content: [
      text('plain '),
      text('bold', 'bold'),
      text(' '),
      text('italic', 'italic'),
      text(' '),
      text('under', 'underline'),
      text(' '),
      text('strike', 'strike'),
      text(' '),
      text('code', 'code'),
      text(' '),
      text('all', 'bold', 'italic', 'underline', 'strike')
    ]
  },
  {
    type: 'paragraph',
    attrs: { align: 'justify' },
    content: [text('a'), { type: 'hardBreak' }, text('b')]
  },
  {
    type: 'paragraph',
    attrs: { align: 'end' },
    content: [text('non breaking "quoted" & more')]
  },
  { type: 'paragraph' },
  { type: 'paragraph', content: [text('ends'), { type: 'hardBreak' }] },
  { type: 'paragraph', content: [{ type: 'hardBreak' }] },
  { type: 'paragraph', attrs: { align: 'center' } },
  {
    type: 'bulletList',
    content: [
      {
        type: 'listItem',
        content: [{ type: 'paragraph', content: [text('one')] }]
      },
      {
        type: 'listItem',
        content: [
          { type: 'paragraph', content: [text('two')] },
          {
            type: 'orderedList',
            attrs: { start: 3 },
            content: [
              {
                type: 'listItem',
                content: [{ type: 'paragraph', content: [text('nested')] }]
              }
            ]
          }
        ]
      }
    ]
  },
  {
    type: 'orderedList',
    attrs: { start: 1 },
    content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }]
  },
  {
    type: 'blockquote',
    content: [{ type: 'paragraph', content: [text('quoted', 'italic')] }, { type: 'paragraph' }]
  },
  { type: 'codeBlock', content: [text('let x = 1 < 2')] },
  { type: 'codeBlock' },
  { type: 'horizontalRule' },
  { type: 'pageBreak' }
]

describe('pageHtml', () => {
  it('writes the same markup as the editor for every node and mark', () => {
    const doc = schema.nodeFromJSON({ type: 'doc', content: fixture })
    const expected: string[] = []
    doc.forEach((node) => expected.push(serializeBlock(serializer, node).outerHTML))
    expect(pageHtml(fixture)).toBe(expected.join(''))
  })

  it('marks the halves of a split paragraph', () => {
    expect(pageHtml([{ type: 'paragraph', attrs: { split: 'head' }, content: [text('a')] }])).toBe(
      '<p class="split-head">a</p>'
    )
    expect(pageHtml([{ type: 'paragraph', attrs: { split: 'tail' }, content: [text('a')] }])).toBe(
      '<p class="split-tail">a</p>'
    )
    expect(pageHtml([{ type: 'paragraph', attrs: { split: 'both' }, content: [text('a')] }])).toBe(
      '<p class="split-head split-tail">a</p>'
    )
  })

  it('keeps safe links and drops unsafe ones', () => {
    const link = (href: string): DocNode => ({
      type: 'text',
      text: 'x',
      marks: [{ type: 'link', attrs: { href } }]
    })
    expect(pageHtml([{ type: 'paragraph', content: [link('https://a.test/?q=1&r="2"')] }])).toBe(
      '<p><a href="https://a.test/?q=1&amp;r=&quot;2&quot;">x</a></p>'
    )
    expect(pageHtml([{ type: 'paragraph', content: [link('javascript:alert(1)')] }])).toBe(
      '<p>x</p>'
    )
  })

  it('never lets text become markup', () => {
    expect(pageHtml([{ type: 'paragraph', content: [text('<img src=x onerror=alert(1)>')] }])).toBe(
      '<p>&lt;img src=x onerror=alert(1)&gt;</p>'
    )
  })
})
