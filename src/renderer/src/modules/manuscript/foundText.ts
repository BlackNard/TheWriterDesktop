import { findFolded } from '@shared/find'
import type { Editor } from '@tiptap/core'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import type { Arrival } from '../../commands/arrival'
import type { Match } from './findReplace'

const BREAK = '\n'

export function findInDoc(doc: DocumentNode, query: string): Match[] {
  const matches: Match[] = []
  doc.descendants((node, position) => {
    if (!node.isTextblock) return true
    let from = position + 1
    for (const line of node.textBetween(0, node.content.size, '', BREAK).split(BREAK)) {
      for (const { start, end } of findFolded(line, query)) {
        matches.push({ from: from + start, to: from + end })
      }
      from += line.length + BREAK.length
    }
    return false
  })
  return matches
}

export function selectFound(editor: Editor, find: NonNullable<Arrival['find']>): boolean {
  const matches = findInDoc(editor.state.doc, find.query)
  const match = matches[Math.min(find.occurrence, matches.length - 1)]
  if (!match) return false
  editor.commands.setTextSelection(match)
  return true
}
