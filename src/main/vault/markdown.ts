import type { DocNode } from '@shared/types'

export interface ParsedNote {
  type: string
  tags: string[]
  body: DocNode
}

const FRONTMATTER = /^---\r?\n((?:(?!---).*\r?\n)*)---[ \t]*(?:\r?\n|$)/
const PROPERTY_LINE = /^(?:$|\s|#|- |[^\s:][^:]{0,100}:)/
const INLINE =
  /(!?)\[\[([^[\]\n]+)\]\]|\[([^[\]\n]*)\]\(([^()\s]+)\)|`([^`\n]+)`|\*\*(?=\S)([^\n]{0,500}?\S)\*\*|__(?=\S)([^\n]{0,500}?\S)__|~~(?=\S)([^\n]{0,500}?\S)~~|\*(?=\S)([^*\n]{0,500}?\S)\*|(?<![\p{L}\p{N}])_(?=\S)([^_\n]{0,500}?\S)_(?![\p{L}\p{N}])/gu
const BULLET = /^\s*[-*+]\s+(.*)$/
const ORDERED = /^\s*\d{1,9}[.)]\s+(.*)$/
const HEADING = /^(#{1,6})\s+(.*)$/
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/
const FENCE = /^\s*(```|~~~)/
const QUOTE = /^\s*>\s?(.*)$/
const MAX_QUOTE_DEPTH = 5

function text(value: string, marks: string[]): DocNode[] {
  if (!value) return []
  return [
    marks.length
      ? { type: 'text', text: value, marks: marks.map((type) => ({ type })) }
      : { type: 'text', text: value }
  ]
}

function inline(source: string, marks: string[] = []): DocNode[] {
  const nodes: DocNode[] = []
  let from = 0
  for (const match of source.matchAll(INLINE)) {
    nodes.push(...text(source.slice(from, match.index), marks))
    from = match.index + match[0].length
    const [, bang, wiki, label, url, code, bold, bold2, strike, italic, italic2] = match
    if (wiki !== undefined) {
      const [target, alias] = wiki.split('|')
      const name = target.split('#')[0].trim()
      const shown = alias?.trim() || target.trim()
      if (bang || !name) nodes.push(...text(shown, marks))
      else nodes.push({ type: 'wikiLink', attrs: { target: name, label: shown } })
    } else if (url !== undefined) {
      nodes.push(...text(label && label !== url ? `${label} (${url})` : url, marks))
    } else if (code !== undefined) {
      nodes.push(...text(code, ['code']))
    } else if (bold !== undefined || bold2 !== undefined) {
      nodes.push(...inline(bold ?? bold2, [...new Set([...marks, 'bold'])]))
    } else if (strike !== undefined) {
      nodes.push(...inline(strike, [...new Set([...marks, 'strike'])]))
    } else {
      nodes.push(...inline(italic ?? italic2, [...new Set([...marks, 'italic'])]))
    }
  }
  nodes.push(...text(source.slice(from), marks))
  return nodes
}

function paragraph(lines: string[]): DocNode {
  const content = lines.flatMap((line, index) => [
    ...(index ? [{ type: 'hardBreak' }] : []),
    ...inline(line.trim())
  ])
  return content.length ? { type: 'paragraph', content } : { type: 'paragraph' }
}

function startsBlock(line: string): boolean {
  return [BULLET, ORDERED, HEADING, RULE, FENCE, QUOTE].some((pattern) => pattern.test(line))
}

function blocks(lines: string[], depth: number): DocNode[] {
  const out: DocNode[] = []
  let at = 0
  const take = (pattern: RegExp) => {
    const found: string[] = []
    while (at < lines.length) {
      const match = pattern.exec(lines[at])
      if (!match) break
      found.push(match[1])
      at += 1
    }
    return found
  }
  while (at < lines.length) {
    const line = lines[at]
    const heading = HEADING.exec(line)
    if (!line.trim()) {
      at += 1
    } else if (FENCE.test(line)) {
      const code: string[] = []
      at += 1
      while (at < lines.length && !FENCE.test(lines[at])) code.push(lines[at++])
      at += 1
      out.push({ type: 'codeBlock', content: text(code.join('\n'), []) })
    } else if (heading) {
      const content = inline(heading[2].trim())
      const level = heading[1].length > 2 ? 3 : 2
      if (content.length) out.push({ type: 'heading', attrs: { level }, content })
      at += 1
    } else if (RULE.test(line)) {
      out.push({ type: 'horizontalRule' })
      at += 1
    } else if (QUOTE.test(line) && depth < MAX_QUOTE_DEPTH) {
      const inner = blocks(take(QUOTE), depth + 1)
      out.push({ type: 'blockquote', content: inner.length ? inner : [{ type: 'paragraph' }] })
    } else if (BULLET.test(line) || ORDERED.test(line)) {
      const ordered = !BULLET.test(line)
      out.push({
        type: ordered ? 'orderedList' : 'bulletList',
        content: take(ordered ? ORDERED : BULLET).map((item) => ({
          type: 'listItem',
          content: [paragraph([item])]
        }))
      })
    } else {
      const together = [line]
      at += 1
      while (at < lines.length && lines[at].trim() && !startsBlock(lines[at])) {
        together.push(lines[at++])
      }
      out.push(paragraph(together))
    }
  }
  return out
}

function unquoted(value: string): string {
  return value.trim().replace(/^["'#]+|(?<!["'])["']+$/g, '')
}

function properties(source: string): { type: string; tags: string[] } {
  let type = ''
  const tags: string[] = []
  let inTags = false
  for (const line of source.split(/\r?\n/)) {
    const item = /^\s*-\s+(.*)$/.exec(line)
    if (inTags && item) {
      tags.push(unquoted(item[1]))
      continue
    }
    const pair = /^([\p{L}\p{N}_-]+):\s*(.*)$/u.exec(line)
    inTags = false
    if (!pair) continue
    const key = pair[1].toLowerCase()
    if (key === 'type' || key === 'category') type = unquoted(pair[2])
    if (key === 'tags' || key === 'tag') {
      inTags = pair[2].trim() === ''
      tags.push(...pair[2].replace(/^\[|\]$/g, '').split(',').map(unquoted))
    }
  }
  return { type, tags: tags.filter((tag) => /^[\p{L}\p{N}_/-]+$/u.test(tag)) }
}

export function parseNote(source: string): ParsedNote {
  const clean = source.replace(/^﻿/, '').replace(/\0/g, '')
  const found = FRONTMATTER.exec(clean)
  const front = found?.[1].split(/\r?\n/).every((line) => PROPERTY_LINE.test(line)) ? found : null
  const { type, tags } = properties(front?.[1] ?? '')
  const content = blocks((front ? clean.slice(front[0].length) : clean).split(/\r?\n/), 0)
  if (tags.length) {
    content.push(paragraph([tags.map((tag) => `#${tag.replace(/\//g, '-')}`).join(' ')]))
  }
  return {
    type,
    tags,
    body: { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }
  }
}

export function resolveLinks(node: DocNode, idOf: (target: string) => string | null): DocNode {
  if (node.type === 'wikiLink') {
    const label = String(node.attrs?.label ?? '')
    const id = idOf(String(node.attrs?.target ?? ''))
    return id ? { type: 'wikiLink', attrs: { id, label } } : { type: 'text', text: label }
  }
  if (!node.content) return node
  const content = node.content
    .map((child) => resolveLinks(child, idOf))
    .filter((child) => child.type !== 'text' || child.text)
  return { ...node, content }
}
