import { escapeMarkup, headingLevel, linkOf, type Book } from '@shared/exportDoc'
import type { DocNode } from '@shared/types'
import { zip } from './zip'

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const ALIGN: Record<string, string> = { center: 'center', justify: 'both', right: 'right', left: 'left' }
const RTL_TEXT = /[֐-ࣿיִ-ﻼ]/

interface Context {
  rtl: boolean
  links: string[]
}

function run(text: string, marks: Set<string>): string {
  const props = [
    marks.has('bold') ? '<w:b/><w:bCs/>' : '',
    marks.has('italic') ? '<w:i/><w:iCs/>' : '',
    marks.has('strike') ? '<w:strike/>' : '',
    marks.has('underline') ? '<w:u w:val="single"/>' : '',
    RTL_TEXT.test(text) ? '<w:rtl/>' : ''
  ].join('')
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${escapeMarkup(text)}</w:t></w:r>`
}

function inline(node: DocNode, context: Context): string {
  if (node.type === 'hardBreak') return '<w:r><w:br/></w:r>'
  if (node.type === 'wikiLink') return run(String(node.attrs?.label ?? ''), new Set())
  if (node.type !== 'text') return (node.content ?? []).map((child) => inline(child, context)).join('')
  const out = run(node.text ?? '', new Set((node.marks ?? []).map((mark) => mark.type)))
  const href = linkOf(node)
  if (!href) return out
  context.links.push(href)
  return `<w:hyperlink r:id="link${context.links.length}">${out}</w:hyperlink>`
}

function paragraph(
  content: string,
  context: Context,
  options: { style?: string; align?: string; indent?: boolean; breakBefore?: boolean } = {}
): string {
  const props = [
    options.style ? `<w:pStyle w:val="${options.style}"/>` : '',
    options.breakBefore ? '<w:pageBreakBefore/>' : '',
    context.rtl ? '<w:bidi/>' : '',
    options.indent ? '<w:ind w:firstLine="360"/>' : '',
    options.align ? `<w:jc w:val="${options.align}"/>` : ''
  ].join('')
  return `<w:p><w:pPr>${props}</w:pPr>${content}</w:p>`
}

function blocks(node: DocNode, context: Context, prefix = '', indent = true): string {
  const children = node.content ?? []
  switch (node.type) {
    case 'paragraph':
    case 'heading': {
      const align = ALIGN[String(node.attrs?.textAlign ?? '')]
      const content = (prefix ? run(prefix, new Set()) : '') + inline(node, context)
      return node.type === 'heading'
        ? paragraph(content, context, { style: `Heading${Math.min(3, headingLevel(node) + 1)}`, align })
        : paragraph(content, context, {
            align,
            indent: indent && !prefix && align !== 'center'
          })
    }
    case 'horizontalRule':
      return paragraph(run('* * *', new Set()), context, { align: 'center' })
    case 'bulletList':
    case 'orderedList':
      return children
        .map((item, index) => {
          const marker = node.type === 'bulletList' ? '• ' : `${index + 1}. `
          return (item.content ?? [])
            .map((child, at) => blocks(child, context, at === 0 ? marker : '', false))
            .join('')
        })
        .join('')
    default:
      return children
        .map((child) => blocks(child, context, '', indent && node.type !== 'blockquote'))
        .join('')
  }
}

function style(id: string, name: string, size: number): string {
  return `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="240"/><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`
}

export function bookToDocx(book: Book): Buffer {
  const context: Context = { rtl: book.language === 'ar', links: [] }
  const parts: string[] = []
  if (book.titlePage) {
    parts.push(
      paragraph(run(book.title, new Set()), context, { style: 'Title' }),
      book.author ? paragraph(run(book.author, new Set()), context, { align: 'center' }) : ''
    )
  }
  book.chapters.forEach((chapter, index) => {
    context.rtl = chapter.direction === 'rtl'
    parts.push(
      paragraph(run(chapter.title, new Set()), context, {
        style: 'Heading1',
        breakBefore: index > 0 || book.titlePage
      }),
      chapter.body ? blocks(chapter.body, context) : ''
    )
  })

  const relations = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const document = `${HEAD}<w:document ${NS} xmlns:r="${relations}"><w:body>${parts.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`
  const styles = `${HEAD}<w:styles ${NS}>${style('Title', 'Title', 48)}${style('Heading1', 'heading 1', 36)}${style('Heading2', 'heading 2', 30)}${style('Heading3', 'heading 3', 26)}</w:styles>`
  const linkRelations = context.links
    .map(
      (href, index) =>
        `<Relationship Id="link${index + 1}" Type="${relations}/hyperlink" Target="${escapeMarkup(href)}" TargetMode="External"/>`
    )
    .join('')
  const wordml = 'application/vnd.openxmlformats-officedocument.wordprocessingml'

  return zip([
    [
      '[Content_Types].xml',
      `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${wordml}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${wordml}.styles+xml"/></Types>`
    ],
    [
      '_rels/.rels',
      `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="doc" Type="${relations}/officeDocument" Target="word/document.xml"/></Relationships>`
    ],
    ['word/document.xml', document],
    ['word/styles.xml', styles],
    [
      'word/_rels/document.xml.rels',
      `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="styles" Type="${relations}/styles" Target="styles.xml"/>${linkRelations}</Relationships>`
    ]
  ])
}
