import type { DocNode } from './types'

export interface BookChapter {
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

const PRINT_STYLES = `
  body { font-family: 'Book', 'Book Arabic', Georgia, serif; font-size: 12pt; line-height: 1.7; margin: 0; }
  section { break-before: page; }
  section:first-child { break-before: auto; }
  h1, h2, h3, h4, h5, h6 { text-align: center; line-height: 1.3; }
  p { margin: 0; text-indent: 1.5em; }
  li p, blockquote p { text-indent: 0; }
  .align-center { text-align: center; text-indent: 0; }
  .align-right { text-align: right; }
  .align-left { text-align: left; }
  .align-justify { text-align: justify; }
  .title-page { text-align: center; padding-top: 30vh; }
  .title-page p { text-indent: 0; }
  .cover { display: flex; height: 95vh; align-items: center; justify-content: center; }
  .cover img { max-width: 100%; max-height: 95vh; }
`

export function bookToHtml(book: Book, fonts: string): string {
  const direction = book.language === 'ar' ? 'rtl' : 'ltr'
  const cover = book.cover
    ? `<section class="cover"><img src="${escapeMarkup(book.cover)}" alt=""></section>`
    : ''
  const title = book.titlePage
    ? `<section class="title-page" dir="${direction}"><h1>${escapeMarkup(book.title)}</h1>${
        book.author ? `<p class="align-center">${escapeMarkup(book.author)}</p>` : ''
      }</section>`
    : ''
  const chapters = book.chapters
    .map(
      (chapter) =>
        `<section dir="${chapter.direction}"><h2>${escapeMarkup(chapter.title)}</h2>${docToHtml(
          chapter.body
        )}</section>`
    )
    .join('')
  return `<!doctype html><html lang="${direction === 'rtl' ? 'ar' : 'en'}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:"><title>${escapeMarkup(
    book.title
  )}</title><style>${fonts}${PRINT_STYLES}</style></head><body>${cover}${title}${chapters}</body></html>`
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
