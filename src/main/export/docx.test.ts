import { pageMetrics } from '@shared/pageSetup'
import type { Book } from '@shared/exportDoc'
import type { DocNode } from '@shared/types'
import { describe, expect, it } from 'vitest'
import { bookToDocx, withBreaks, type EmbeddedFont } from './docx'

const metrics = pageMetrics('a4')
const text = (value: string): DocNode => ({ type: 'text', text: value })
const para = (...content: DocNode[]): DocNode => ({ type: 'paragraph', content })
const doc = (...content: DocNode[]): DocNode => ({ type: 'doc', content })

function book(body: DocNode, titlePage = false): Book {
  return {
    title: 'T',
    author: 'A',
    language: 'en',
    cover: null,
    titlePage,
    chapters: [{ id: 'c', title: 'Chapter', direction: 'ltr', body }]
  }
}

function documentXml(file: Buffer): string {
  const all = file.toString('utf8')
  const start = all.indexOf('<w:document')
  return all.slice(start, all.indexOf('</w:document>', start))
}

describe('Word pages', () => {
  it('breaks the page at the character the editor broke it', () => {
    const xml = documentXml(
      bookToDocx(book(doc(para(text('Hello world')))), metrics, { c: [{ path: [0], offset: 6 }] })
    )
    expect(xml.match(/w:type="page"/g)).toHaveLength(1)
    expect(xml).toContain(
      '>Hello </w:t></w:r><w:r><w:br w:type="page"/></w:r><w:r><w:t xml:space="preserve">world</w:t>'
    )
    expect(xml).toContain('w:pgSz w:w="11906" w:h="16838"')
  })

  it('starts a page with a whole block without an empty line', () => {
    const xml = documentXml(
      bookToDocx(book(doc(para(text('one')), para(text('two')))), metrics, {
        c: [{ path: [1], offset: -1 }]
      })
    )
    expect(xml).not.toContain('w:type="page"')
    expect(xml.match(/<w:pageBreakBefore\/>/g)).toHaveLength(1)
    expect(xml.indexOf('<w:pageBreakBefore/>')).toBeGreaterThan(xml.indexOf('one'))
  })

  it('breaks inside a list item and splits bold text in two runs', () => {
    const body = doc({
      type: 'bulletList',
      content: [
        { type: 'listItem', content: [para(text('a'))] },
        { type: 'listItem', content: [para({ type: 'text', text: 'bold text', marks: [{ type: 'bold' }] })] }
      ]
    })
    const xml = documentXml(bookToDocx(book(body), metrics, { c: [{ path: [0, 1, 0], offset: 4 }] }))
    expect(xml.match(/w:type="page"/g)).toHaveLength(1)
    expect(xml).toContain('>bold</w:t></w:r><w:r><w:br w:type="page"/></w:r>')
    expect(xml).toContain('> text</w:t>')
  })

  it('writes a manual break once, at the block that follows it', () => {
    const body = doc(para(text('a')), { type: 'pageBreak' }, para(text('b')))
    const xml = documentXml(bookToDocx(book(body), metrics, { c: [{ path: [2], offset: -1 }] }))
    expect(xml.match(/w:pageBreakBefore|w:type="page"/g)).toHaveLength(1)
  })

  it('keeps an empty page between two manual breaks in a row', () => {
    const body = doc(para(text('a')), { type: 'pageBreak' }, { type: 'pageBreak' }, para(text('b')))
    const xml = documentXml(
      bookToDocx(book(body), metrics, {
        c: [
          { path: [2], offset: -1 },
          { path: [3], offset: -1 }
        ]
      })
    )
    expect(xml.match(/<w:pageBreakBefore\/>/g)).toHaveLength(2)
  })

  it('puts widow control before the line spacing in the defaults', () => {
    const all = bookToDocx(book(doc(para(text('x')))), metrics, { c: [] }).toString('utf8')
    expect(all.indexOf('<w:widowControl')).toBeLessThan(all.indexOf('<w:spacing w:before="0" w:after="0" w:line="360"'))
  })

  it('writes nothing for a trailing manual break', () => {
    const body = doc(para(text('a')), { type: 'pageBreak' })
    const xml = documentXml(bookToDocx(book(body), metrics, { c: [] }))
    expect(xml).not.toContain('w:type="page"')
  })

  it('starts each chapter on a new page and leaves the title page unnumbered', () => {
    const two: Book = {
      ...book(doc(para(text('x'))), true),
      chapters: [
        { id: 'a', title: 'A', direction: 'ltr', body: doc(para(text('x'))) },
        { id: 'b', title: 'B', direction: 'rtl', body: doc(para(text('y'))) }
      ]
    }
    const file = bookToDocx(two, metrics, { a: [], b: [] })
    const xml = documentXml(file)
    expect(xml.match(/<w:pageBreakBefore\/>/g)).toHaveLength(1)
    expect(xml.match(/<w:sectPr>/g)).toHaveLength(2)
    expect(xml.match(/footerReference/g)).toHaveLength(1)
    expect(file.toString('utf8')).toContain('PAGE')
  })

  it('uses Letter size and the page typography', () => {
    const file = bookToDocx(book(doc(para(text('x')))), pageMetrics('letter'), { c: [] })
    const all = file.toString('utf8')
    expect(all).toContain('w:pgSz w:w="12240" w:h="15840"')
    expect(all).toContain('w:line="360" w:lineRule="exact"')
    expect(all).toContain('w:widowControl w:val="0"')
    expect(all).toContain('w:rFonts w:ascii="Literata"')
    expect(all).toContain('w:cs="Noto Naskh Arabic"')
    expect(all).toContain('<w:ind w:firstLine="360"/>')
  })

  it('embeds the fonts with obfuscation keys', () => {
    const data = Buffer.alloc(64, 7)
    const fonts: EmbeddedFont[] = [
      { family: 'Literata', style: 'regular', data },
      { family: 'Literata', style: 'bold', data },
      { family: 'Literata', style: 'italic', data },
      { family: 'Literata', style: 'boldItalic', data },
      { family: 'Noto Naskh Arabic', style: 'regular', data },
      { family: 'Noto Naskh Arabic', style: 'bold', data }
    ]
    const all = bookToDocx(book(doc(para(text('x')))), metrics, { c: [] }, fonts).toString('latin1')
    expect(all.match(/word\/fonts\/font\d\.odttf/g)?.length).toBeGreaterThanOrEqual(6)
    expect(all).toContain('<w:embedTrueTypeFonts/>')
    expect(all).toContain('w:embedBoldItalic')
    expect(all).toContain('w:fontKey="{')
    expect(all).toContain('application/vnd.openxmlformats-officedocument.obfuscatedFont')
  })

  it('has no font parts without fonts', () => {
    const all = bookToDocx(book(doc(para(text('x')))), metrics, { c: [] }).toString('latin1')
    expect(all).not.toContain('odttf')
    expect(all).not.toContain('embedTrueTypeFonts')
  })
})

describe('withBreaks', () => {
  it('cuts text at several offsets and keeps hard breaks as one position', () => {
    const result = withBreaks([text('abcdef'), { type: 'hardBreak' }, text('gh')], [2, 4, 8])
    expect(result.map((part) => (part === null ? '|' : (part.text ?? '<br>')))).toEqual([
      'ab',
      '|',
      'cd',
      '|',
      'ef',
      '<br>',
      'g',
      '|',
      'h'
    ])
  })

  it('breaks before a hard break', () => {
    const result = withBreaks([text('ab'), { type: 'hardBreak' }], [2])
    expect(result).toEqual([text('ab'), null, { type: 'hardBreak' }])
  })
})
