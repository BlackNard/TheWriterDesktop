import type { DocNode } from './types'

const SAFE_LINK = /^(https?:|mailto:)/i

const MARK_ORDER = ['bold', 'code', 'italic', 'strike', 'underline', 'link']
const MARK_TAGS: Record<string, string> = {
  bold: 'strong',
  code: 'code',
  italic: 'em',
  strike: 's',
  underline: 'u'
}
const ALIGNS = ['center', 'end', 'justify']

export function escapeText(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/ /g, '&nbsp;')
}

function escapeAttribute(text: string): string {
  return escapeText(text).replace(/"/g, '&quot;')
}

function classes(node: DocNode): string {
  const split = node.attrs?.split
  if (split === 'head') return ' class="split-head"'
  if (split === 'tail') return ' class="split-tail"'
  if (split === 'both') return ' class="split-head split-tail"'
  return ''
}

function align(node: DocNode): string {
  const value = node.attrs?.align
  return typeof value === 'string' && ALIGNS.includes(value) ? ` data-align="${value}"` : ''
}

function textblockHtml(nodes: DocNode[]): string {
  const html = inline(nodes)
  if (nodes.length === 0) return '<br>'
  return nodes[nodes.length - 1].type === 'hardBreak' ? `${html}<br>` : html
}

function inline(nodes: DocNode[]): string {
  return nodes
    .map((node) => {
      if (node.type === 'hardBreak') return '<br>'
      if (node.type !== 'text') return ''
      let out = escapeText(node.text ?? '')
      const marks = (node.marks ?? [])
        .filter((mark) => MARK_ORDER.includes(mark.type))
        .sort((a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type))
      for (const mark of [...marks].reverse()) {
        if (mark.type === 'link') {
          const href = mark.attrs?.href
          if (typeof href === 'string' && SAFE_LINK.test(href)) {
            out = `<a href="${escapeAttribute(href)}">${out}</a>`
          }
        } else {
          const tag = MARK_TAGS[mark.type]
          out = `<${tag}>${out}</${tag}>`
        }
      }
      return out
    })
    .join('')
}

function level(node: DocNode): number {
  const value = Number(node.attrs?.level)
  return value >= 1 && value <= 3 ? value : 1
}

function block(node: DocNode): string {
  const children = node.content ?? []
  const filled = () => children.map(block).join('')
  switch (node.type) {
    case 'paragraph':
      return `<p${align(node)}${classes(node)}>${textblockHtml(children)}</p>`
    case 'heading': {
      const tag = `h${level(node)}`
      return `<${tag}${align(node)}${classes(node)}>${textblockHtml(children)}</${tag}>`
    }
    case 'bulletList':
      return `<ul>${filled()}</ul>`
    case 'orderedList': {
      const start = Number(node.attrs?.start ?? 1)
      return `<ol${Number.isInteger(start) && start !== 1 ? ` start="${start}"` : ''}>${filled()}</ol>`
    }
    case 'listItem':
      return `<li${classes(node)}>${filled()}</li>`
    case 'blockquote':
      return `<blockquote>${filled()}</blockquote>`
    case 'codeBlock':
      return `<pre${classes(node)}><code>${textblockHtml(children)}</code></pre>`
    case 'horizontalRule':
      return '<hr>'
    case 'pageBreak':
      return '<div class="page-break" data-page-break="" contenteditable="false"></div>'
    default:
      return filled()
  }
}

export function pageHtml(nodes: DocNode[]): string {
  return nodes.map(block).join('')
}
