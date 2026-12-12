import { splitPages, type BreakAddress } from './pageAddress'
import { pageHtml } from './pageHtml'
import type { PageMetrics } from './pageSetup'
import type { DocNode } from './types'

export interface BookChapter {
  id: string
  title: string
  direction: 'ltr' | 'rtl'
  body: DocNode | null
}

export interface Book {
  title: string
  author: string
  language: 'en' | 'ar'
  cover: string | null
  titlePage: boolean
  chapters: BookChapter[]
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }

export const escapeMarkup = (text: string): string =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/[&<>"]/g, (character) => ESCAPES[character])

const HTML_MARKS: Record<string, string> = {
  bold: 'strong',
  italic: 'em',
  underline: 'u',
  strike: 's',
  code: 'code'
}

const ALIGNMENTS = ['left', 'right', 'center', 'justify']

function alignment(node: DocNode): string {
  const align = node.attrs?.textAlign
  return typeof align === 'string' && ALIGNMENTS.includes(align) ? ` class="align-${align}"` : ''
}

export function headingLevel(node: DocNode): number {
  const level = Number(node.attrs?.level)
  return level >= 1 && level <= 6 ? level : 2
}

export function linkOf(node: DocNode): string | null {
  const href = node.marks?.find((mark) => mark.type === 'link')?.attrs?.href
  return typeof href === 'string' && /^(https?:|mailto:)/i.test(href) ? href : null
}

export function docToHtml(node: DocNode | null): string {
  if (!node) return ''
  const inner = () => (node.content ?? []).map(docToHtml).join('')
  switch (node.type) {
    case 'text': {
      let out = escapeMarkup(node.text ?? '')
      for (const mark of node.marks ?? []) {
        const tag = HTML_MARKS[mark.type]
        if (tag) out = `<${tag}>${out}</${tag}>`
      }
      const href = linkOf(node)
      return href ? `<a href="${escapeMarkup(href)}">${out}</a>` : out
    }
    case 'wikiLink':
      return escapeMarkup(String(node.attrs?.label ?? ''))
    case 'hardBreak':
      return '<br>'
    case 'horizontalRule':
      return '<hr>'
    case 'paragraph':
      return `<p${alignment(node)}>${inner() || '<br>'}</p>`
    case 'heading': {
      const level = Math.min(6, headingLevel(node) + 1)
      return `<h${level}${alignment(node)}>${inner()}</h${level}>`
    }
    case 'bulletList':
      return `<ul>${inner()}</ul>`
    case 'orderedList':
      return `<ol>${inner()}</ol>`
    case 'listItem':
      return `<li>${inner()}</li>`
    case 'blockquote':
      return `<blockquote>${inner()}</blockquote>`
    case 'codeBlock':
      return `<pre>${inner()}</pre>`
    default:
      return inner()
  }
}

const MM_PER_PX = 25.4 / 96

function printStyles(metrics: PageMetrics): string {
  const width = metrics.widthPx
  const height = metrics.heightPx
  const sheet = `${(width * MM_PER_PX).toFixed(2)}mm ${(height * MM_PER_PX).toFixed(2)}mm`
  return `
  @page { size: ${sheet}; margin: 0; }
  html, body { margin: 0; padding: 0; }
  body { background: #fff; color: #000; }
  .page { position: relative; box-sizing: border-box; inline-size: ${width}px; block-size: ${height - 1}px; overflow: hidden; break-after: page; page-break-after: always; }
  .page:last-child { break-after: auto; page-break-after: auto; }
  .page-body { box-sizing: border-box; inline-size: ${width}px; block-size: ${height - 1}px; padding: ${metrics.marginPx}px; }
  .page-number { position: absolute; inset-inline: 0; inset-block-end: ${Math.round(metrics.marginPx / 2 - 6)}px; text-align: center; font: 12px/1 'Page', serif; }
  .cover { display: flex; align-items: center; justify-content: center; }
  .cover img { max-inline-size: 100%; max-block-size: ${height - 1}px; }
  .title-page { text-align: center; padding-block-start: ${Math.round(height * 0.3)}px; }
  .title-page h1 { font: 700 32px/40px 'Page', serif; margin: 0 0 16px; }
  .title-page p { margin: 0; font: 16px/24px 'Page', serif; }
`
}

function pagesOf(chapter: BookChapter, pages: Record<string, BreakAddress[]>): DocNode[][] {
  return splitPages(chapter.body, pages[chapter.id] ?? [])
}

export function bookPageCount(book: Book, pages: Record<string, BreakAddress[]>): number {
  const front = (book.cover ? 1 : 0) + (book.titlePage ? 1 : 0)
  return front + book.chapters.reduce((total, chapter) => total + pagesOf(chapter, pages).length, 0)
}

export function bookToHtml(
  book: Book,
  fonts: string,
  pageCss: string,
  metrics: PageMetrics,
  pages: Record<string, BreakAddress[]>
): string {
  const direction = book.language === 'ar' ? 'rtl' : 'ltr'
  const cover = book.cover
    ? `<section class="page cover"><img src="${escapeMarkup(book.cover)}" alt=""></section>`
    : ''
  const title = book.titlePage
    ? `<section class="page title-page" dir="${direction}"><h1>${escapeMarkup(book.title)}</h1>${
        book.author ? `<p>${escapeMarkup(book.author)}</p>` : ''
      }</section>`
    : ''
  let number = 0
  const chapters = book.chapters
    .map((chapter) =>
      pagesOf(chapter, pages)
        .map((nodes, index) => {
          number += 1
          const heading =
            index === 0
              ? `<div class="page-chapter-title">${escapeMarkup(chapter.title)}</div>`
              : ''
          return `<section class="page"><div class="page-body page-text" dir="${chapter.direction}">${heading}${pageHtml(nodes)}</div><div class="page-number">${number}</div></section>`
        })
        .join('')
    )
    .join('')
  return `<!doctype html><html lang="${direction === 'rtl' ? 'ar' : 'en'}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:"><title>${escapeMarkup(
    book.title
  )}</title><style>${fonts}${pageCss}${printStyles(metrics)}</style></head><body>${cover}${title}${chapters}</body></html>`
}

const MARKDOWN_SPECIAL = /[\\`*_{}[\]<>#]/g

function markdownInline(node: DocNode): string {
  if (node.type === 'hardBreak') return '  \n'
  if (node.type === 'wikiLink') return `[[${String(node.attrs?.label ?? '')}]]`
  if (node.type !== 'text') return (node.content ?? []).map(markdownInline).join('')
  const raw = node.text ?? ''
  const core = raw.trim()
  if (!core) return raw
  const marks = new Set((node.marks ?? []).map((mark) => mark.type))
  let out = marks.has('code') ? `\`${core}\`` : core.replace(MARKDOWN_SPECIAL, '\\$&')
  if (marks.has('italic')) out = `*${out}*`
  if (marks.has('bold')) out = `**${out}**`
  if (marks.has('strike')) out = `~~${out}~~`
  if (marks.has('underline')) out = `<u>${out}</u>`
  const href = linkOf(node)
  if (href) out = `[${out}](${href.replace(/\)/g, '%29')})`
  return raw.replace(core, () => out)
}

function markdownBlock(node: DocNode): string {
  const blocks = () => (node.content ?? []).map(markdownBlock)
  const inline = () => (node.content ?? []).map(markdownInline).join('')
  switch (node.type) {
    case 'paragraph':
      return inline()
    case 'heading':
      return `${'#'.repeat(Math.min(6, headingLevel(node) + 1))} ${inline()}`
    case 'horizontalRule':
      return '---'
    case 'blockquote':
      return blocks()
        .join('\n\n')
        .replace(/^/gm, '> ')
    case 'bulletList':
    case 'orderedList':
      return (node.content ?? [])
        .map((item, index) => {
          const marker = node.type === 'bulletList' ? '- ' : `${index + 1}. `
          const text = (item.content ?? []).map(markdownBlock).join('\n\n')
          return marker + text.replace(/\n(?=.)/g, `\n${' '.repeat(marker.length)}`)
        })
        .join('\n')
    default:
      return blocks().join('\n\n')
  }
}

export function chapterToMarkdown(chapter: BookChapter): string {
  const body = (chapter.body?.content ?? []).map(markdownBlock).filter(Boolean).join('\n\n')
  const text = `# ${chapter.title}\n\n${body}`.trimEnd()
  return chapter.direction === 'rtl' ? `<div dir="rtl">\n\n${text}\n\n</div>\n` : `${text}\n`
}

export function fileNameFrom(title: string): string {
  const clean = title
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim()
  const short = [...clean].slice(0, 80).join('').trim()
  return !short || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(short) ? 'novel' : short
}
