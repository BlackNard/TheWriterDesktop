import type { DocNode } from './types'
import { isRecord, ValidationError } from './validation'

const MAX_DEPTH = 100
const MAX_CHARACTERS = 10_000_000

function isMark(value: unknown): boolean {
  return isRecord(value) && typeof value.type === 'string'
}

function checkNode(value: unknown, depth: number): void {
  if (depth > MAX_DEPTH) throw new ValidationError('The document is nested too deep')
  if (!isRecord(value) || typeof value.type !== 'string') {
    throw new ValidationError('Every part of a document needs a type')
  }
  const { text, content, marks, attrs } = value
  if (text !== undefined && typeof text !== 'string') throw new ValidationError('Text must be text')
  if (attrs !== undefined && !isRecord(attrs)) {
    throw new ValidationError('Attributes must be an object')
  }
  if (marks !== undefined && !(Array.isArray(marks) && marks.every(isMark))) {
    throw new ValidationError('Marks must be a list of marks')
  }
  if (content === undefined) return
  if (!Array.isArray(content)) throw new ValidationError('Content must be a list')
  for (const child of content) checkNode(child, depth + 1)
}

export function serializeDoc(raw: unknown): { doc: DocNode; json: string } {
  checkNode(raw, 0)
  const doc = raw as DocNode
  if (doc.type !== 'doc') throw new ValidationError('A document must start with a doc node')
  const json = JSON.stringify(doc)
  if (json.length > MAX_CHARACTERS) throw new ValidationError('The document is too large')
  return { doc, json }
}
