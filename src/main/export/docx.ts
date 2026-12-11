import { randomUUID } from 'node:crypto'
import type { BreakAddress } from '@shared/pageAddress'
import type { PageMetrics } from '@shared/pageSetup'
import { escapeMarkup, linkOf, type Book } from '@shared/exportDoc'
import type { DocNode } from '@shared/types'
import { obfuscateFont } from './fontEmbed'
import { zip } from './zip'

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const TEXT_ALIGN: Record<string, string> = {
  center: 'center',
  justify: 'both',
  right: 'right',
  left: 'left'
}
const ALIGN: Record<string, string> = { center: 'center', end: 'end', justify: 'both' }
const RTL_TEXT = /[֐-ࣿיִ-ﻼ]/
const PAGE_BREAK = '<w:r><w:br w:type="page"/></w:r>'
const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const WORDML = 'application/vnd.openxmlformats-officedocument.wordprocessingml'
const TWIPS_PER_PX = 15

export interface EmbeddedFont {
  family: 'Literata' | 'Noto Naskh Arabic'
  style: 'regular' | 'bold' | 'italic' | 'boldItalic'
  data: Buffer
}

interface Context {
  rtl: boolean
  links: string[]
  breaks: Map<string, number[]>
  pending: boolean
}

function inlineSize(node: DocNode): number {
  return node.type === 'text' ? (node.text ?? '').length : 1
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

export function withBreaks(children: DocNode[], offsets: number[]): (DocNode | null)[] {
  const out: (DocNode | null)[] = []
  let seen = 0
  let next = 0
  for (const child of children) {
    const size = inlineSize(child)
    if (child.type === 'text') {
      const text = child.text ?? ''
      let from = 0
      while (next < offsets.length && offsets[next] < seen + size) {
        const at = offsets[next] - seen
        if (at > from) out.push({ ...child, text: text.slice(from, at) })
        out.push(null)
        from = Math.max(from, at)
        next += 1
      }
      if (from < text.length) out.push({ ...child, text: text.slice(from) })
    } else {
      while (next < offsets.length && offsets[next] <= seen) {
        out.push(null)
        next += 1
      }
      out.push(child)
    }
    seen += size
  }
  return out
}

function textContent(node: DocNode, context: Context, key: string): string {
  const offsets = context.breaks.get(key)?.filter((offset) => offset > 0)
  if (!offsets || offsets.length === 0) return inline(node, context)
  return withBreaks(node.content ?? [], offsets)
    .map((child) => (child === null ? PAGE_BREAK : inline(child, context)))
    .join('')
}

function paragraph(
  content: string,
  context: Context,
  options: { style?: string; align?: string; indent?: boolean; breakBefore?: boolean } = {}
): string {
  const breakBefore = options.breakBefore || context.pending
  context.pending = false
  const props = [
    options.style ? `<w:pStyle w:val="${options.style}"/>` : '',
    breakBefore ? '<w:pageBreakBefore/>' : '',
    context.rtl ? '<w:bidi/>' : '',
    options.indent ? '<w:ind w:firstLine="360"/>' : '',
    options.align ? `<w:jc w:val="${options.align}"/>` : ''
  ].join('')
  return `<w:p><w:pPr>${props}</w:pPr>${content}</w:p>`
}

function alignOf(node: DocNode): string | undefined {
  return ALIGN[String(node.attrs?.align ?? '')] ?? TEXT_ALIGN[String(node.attrs?.textAlign ?? '')]
}

function headingStyle(node: DocNode): string {
  const level = Number(node.attrs?.level)
  return `Heading${(level >= 1 && level <= 3 ? level : 1) + 1}`
}

function mark(context: Context, path: number[]): void {
  const offsets = context.breaks.get(path.join('/'))
  if (offsets?.includes(-1)) context.pending = true
}

function blocks(
  node: DocNode,
  context: Context,
  path: number[],
  prefix = '',
  indent = true
): string {
  mark(context, path)
  const children = node.content ?? []
  const key = path.join('/')
  switch (node.type) {
    case 'pageBreak':
      return context.pending ? paragraph('', context) : ''
    case 'paragraph':
    case 'heading': {
      const align = alignOf(node)
      const content = (prefix ? run(prefix, new Set()) : '') + textContent(node, context, key)
      return node.type === 'heading'
        ? paragraph(content, context, { style: headingStyle(node), align })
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
          const itemPath = [...path, index]
          mark(context, itemPath)
          const marker = node.type === 'bulletList' ? '• ' : `${index + 1}. `
          return (item.content ?? [])
            .map((child, at) => blocks(child, context, [...itemPath, at], at === 0 ? marker : '', false))
            .join('')
        })
        .join('')
    default:
      return children
        .map((child, index) =>
          blocks(child, context, [...path, index], '', indent && node.type !== 'blockquote')
        )
        .join('')
  }
}

function breakMap(breaks: BreakAddress[]): Map<string, number[]> {
  const map = new Map<string, number[]>()
  for (const { path, offset } of breaks) {
    const key = path.join('/')
    map.set(key, [...(map.get(key) ?? []), offset])
  }
  return map
}

function style(id: string, name: string, size: number, line: number, before: number, after: number): string {
  return `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:pPr><w:keepNext/><w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="exact"/><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`
}

const STYLE_KEYS = ['regular', 'bold', 'italic', 'boldItalic'] as const
const EMBED_TAGS = {
  regular: 'embedRegular',
  bold: 'embedBold',
  italic: 'embedItalic',
  boldItalic: 'embedBoldItalic'
} as const

function guid(): string {
  return `{${randomUUID().toUpperCase()}}`
}

function sectionProperties(metrics: PageMetrics, footer: boolean): string {
  const margin = metrics.marginTwips
  return `<w:sectPr>${footer ? '<w:footerReference w:type="default" r:id="footer1"/>' : ''}<w:pgSz w:w="${metrics.widthTwips}" w:h="${metrics.heightTwips}"/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="720" w:footer="${Math.round(margin / 2)}" w:gutter="0"/>${footer ? '<w:pgNumType w:start="1"/>' : ''}</w:sectPr>`
}

export function bookToDocx(
  book: Book,
  metrics: PageMetrics,
  pages: Record<string, BreakAddress[]>,
  fonts: EmbeddedFont[] = []
): Buffer {
  const context: Context = { rtl: book.language === 'ar', links: [], breaks: new Map(), pending: false }
  const parts: string[] = []
  if (book.titlePage) {
    parts.push(
      paragraph(run(book.title, new Set()), context, { style: 'Title' }),
      book.author ? paragraph(run(book.author, new Set()), context, { align: 'center' }) : '',
      `<w:p><w:pPr>${sectionProperties(metrics, false)}</w:pPr></w:p>`
    )
  }
  book.chapters.forEach((chapter, index) => {
    context.rtl = chapter.direction === 'rtl'
    context.breaks = breakMap(pages[chapter.id] ?? [])
    context.pending = false
    parts.push(
      paragraph(run(chapter.title, new Set()), context, {
        style: 'Heading1',
        breakBefore: index > 0
      }),
      (chapter.body?.content ?? [])
        .map((child, at) => blocks(child, context, [at]))
        .join('')
    )
  })

  const document = `${HEAD}<w:document ${NS} xmlns:r="${RELATIONS}"><w:body>${parts.join('')}${sectionProperties(metrics, true)}</w:body></w:document>`
  const body = `<w:widowControl w:val="0"/><w:spacing w:before="0" w:after="0" w:line="${Math.round(metrics.linePx * TWIPS_PER_PX)}" w:lineRule="exact"/>`
  const sizeHalfPoints = Math.round(metrics.fontPx * 1.5)
  const styles = `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Literata" w:hAnsi="Literata" w:eastAsia="Literata" w:cs="Noto Naskh Arabic"/><w:sz w:val="${sizeHalfPoints}"/><w:szCs w:val="${sizeHalfPoints}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr>${body}</w:pPr></w:pPrDefault></w:docDefaults>${style('Title', 'Title', 64, 600, 4000, 240)}${style('Heading1', 'heading 1', 36, 480, 0, 720)}${style('Heading2', 'heading 2', 36, 480, 0, 360)}${style('Heading3', 'heading 3', 30, 420, 0, 240)}${style('Heading4', 'heading 4', 27, 360, 0, 180)}<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:pPr><w:jc w:val="center"/></w:pPr><w:rPr><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr></w:style></w:styles>`
  const footer = `${HEAD}<w:ftr ${NS}><w:p><w:pPr><w:pStyle w:val="Footer"/><w:jc w:val="center"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`
  const settings = `${HEAD}<w:settings ${NS}>${fonts.length > 0 ? '<w:embedTrueTypeFonts/>' : ''}<w:defaultTabStop w:val="720"/></w:settings>`
  const linkRelations = context.links
    .map(
      (href, index) =>
        `<Relationship Id="link${index + 1}" Type="${RELATIONS}/hyperlink" Target="${escapeMarkup(href)}" TargetMode="External"/>`
    )
    .join('')

  const files: [string, string | Buffer][] = []
  const fontEntries: string[] = []
  const fontRelations: string[] = []
  const families = [...new Set(fonts.map((font) => font.family))]
  let counter = 0
  for (const family of families) {
    const embeds: string[] = []
    for (const key of STYLE_KEYS) {
      const font = fonts.find((candidate) => candidate.family === family && candidate.style === key)
      if (!font) continue
      counter += 1
      const fontKey = guid()
      const name = `font${counter}.odttf`
      files.push([`word/fonts/${name}`, obfuscateFont(font.data, fontKey)])
      fontRelations.push(
        `<Relationship Id="font${counter}" Type="${RELATIONS}/font" Target="fonts/${name}"/>`
      )
      embeds.push(`<w:${EMBED_TAGS[key]} r:id="font${counter}" w:fontKey="${fontKey}"/>`)
    }
    fontEntries.push(`<w:font w:name="${family}">${embeds.join('')}</w:font>`)
  }
  const fontTable = `${HEAD}<w:fonts ${NS} xmlns:r="${RELATIONS}">${fontEntries.join('')}</w:fonts>`
  const hasFonts = fonts.length > 0
  const relsHead = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'

  return zip([
    [
      '[Content_Types].xml',
      `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${hasFonts ? '<Default Extension="odttf" ContentType="application/vnd.openxmlformats-officedocument.obfuscatedFont"/>' : ''}<Override PartName="/word/document.xml" ContentType="${WORDML}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${WORDML}.styles+xml"/><Override PartName="/word/settings.xml" ContentType="${WORDML}.settings+xml"/><Override PartName="/word/footer1.xml" ContentType="${WORDML}.footer+xml"/>${hasFonts ? `<Override PartName="/word/fontTable.xml" ContentType="${WORDML}.fontTable+xml"/>` : ''}</Types>`
    ],
    [
      '_rels/.rels',
      `${HEAD}${relsHead}<Relationship Id="doc" Type="${RELATIONS}/officeDocument" Target="word/document.xml"/></Relationships>`
    ],
    ['word/document.xml', document],
    ['word/styles.xml', styles],
    ['word/settings.xml', settings],
    ['word/footer1.xml', footer],
    [
      'word/_rels/document.xml.rels',
      `${HEAD}${relsHead}<Relationship Id="styles" Type="${RELATIONS}/styles" Target="styles.xml"/><Relationship Id="settings" Type="${RELATIONS}/settings" Target="settings.xml"/><Relationship Id="footer1" Type="${RELATIONS}/footer" Target="footer1.xml"/>${hasFonts ? `<Relationship Id="fontTable" Type="${RELATIONS}/fontTable" Target="fontTable.xml"/>` : ''}${linkRelations}</Relationships>`
    ],
    ...(hasFonts
      ? ([
          ['word/fontTable.xml', fontTable],
          ['word/_rels/fontTable.xml.rels', `${HEAD}${relsHead}${fontRelations.join('')}</Relationships>`],
          ...files
        ] as [string, string | Buffer][])
      : [])
  ])
}
