import type { DocNode } from './types'

const WORD_BREAK = /[\s–—]+/u
const HAS_LETTER_OR_NUMBER = /[\p{L}\p{N}]/u
const IGNORED = /[\p{Mn}ـ­؜​-‏⁠﻿]/gu
const ARABIC_DIGITS = /[٠-٩۰-۹]/g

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

export function countWords(text: string): number {
  return text.split(WORD_BREAK).filter((word) => HAS_LETTER_OR_NUMBER.test(word)).length
}

export function foldForSearch(text: string): string {
  return text
    .normalize('NFKD')
    .replace(IGNORED, '')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(ARABIC_DIGITS, (digit) => String(digit.charCodeAt(0) & 0xf))
    .toLowerCase()
}

export function searchTerms(query: string): string[] {
  return foldForSearch(query).match(/[\p{L}\p{N}]+/gu) ?? []
}
