import type { DocNode } from './types'

const WORD_BREAK = /[\s\u2013\u2014]+/u
const HAS_LETTER_OR_NUMBER = /[\p{L}\p{N}]/u
const IGNORED = /[\p{Mn}\u0640\u00ad\u061c\u200b-\u200f\u2060\ufeff]/gu
const ARABIC_DIGITS = /[\u0660-\u0669\u06f0-\u06f9]/g
const UNCOUNTED_CHARACTERS = /[\p{M}\p{Cf}\n\r\u2028\u2029]/gu

export function plainText(doc: DocNode | null): string {
  if (!doc) return ''
  const lines: string[] = []
  let line = ''

  function endLine(): void {
    if (line) lines.push(line)
    line = ''
  }

  function walk(node: DocNode): void {
    if (node.type === 'text') {
      line += node.text ?? ''
      return
    }
    if (node.type === 'wikiLink') {
      const label = node.attrs?.label
      line += typeof label === 'string' ? label : ''
      return
    }
    if (node.type === 'hardBreak') {
      endLine()
      return
    }
    for (const child of node.content ?? []) walk(child)
    endLine()
  }

  walk(doc)
  endLine()
  return lines.join('\n')
}

export function wordsOf(text: string): string[] {
  return text.split(WORD_BREAK).filter((word) => HAS_LETTER_OR_NUMBER.test(word))
}

export function countWords(text: string): number {
  return wordsOf(text).length
}

export function countCharacters(text: string): number {
  return Array.from(text.replace(UNCOUNTED_CHARACTERS, '')).length
}

export function foldForSearch(text: string): string {
  return text
    .normalize('NFKD')
    .replace(IGNORED, '')
    .replace(/\u0649/g, '\u064a')
    .replace(/\u0629/g, '\u0647')
    .replace(ARABIC_DIGITS, (digit) => String(digit.charCodeAt(0) & 0xf))
    .toLowerCase()
}

export function searchTerms(query: string): string[] {
  return foldForSearch(query).match(/[\p{L}\p{N}]+/gu) ?? []
}
