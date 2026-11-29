import type { DocMark, DocNode } from '@shared/types'
import { getSchema } from '@tiptap/core'
import { editorExtensions } from './editorExtensions'

type Part = DocNode | DocMark

function keepsSettings(stored: Part, kept: Part): boolean {
  return Object.keys(stored.attrs ?? {}).every((key) => Object.hasOwn(kept.attrs ?? {}, key))
}

function lossless(stored: DocNode, kept: DocNode): boolean {
  const marks = stored.marks ?? []
  const content = stored.content ?? []
  return (
    keepsSettings(stored, kept) &&
    marks.length === (kept.marks ?? []).length &&
    marks.every((mark, index) => keepsSettings(mark, kept.marks![index])) &&
    content.length === (kept.content ?? []).length &&
    content.every((child, index) => lossless(child, kept.content![index]))
  )
}

export function readable(body: DocNode | null): boolean {
  if (!body) return true
  try {
    const document = getSchema(editorExtensions(() => '')).nodeFromJSON(body)
    document.check()
    return lossless(body, document.toJSON() as DocNode)
  } catch {
    return false
  }
}
