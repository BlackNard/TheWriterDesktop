import { foldForSearch } from '@shared/text'
import type { DocNode, LinkTarget } from '@shared/types'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

const LINK = 'wikiLink'

type JsonMark = NonNullable<DocNode['marks']>[number]

function withMarks(node: DocNode, marks: JsonMark[]): DocNode {
  const { marks: _dropped, ...rest } = node
  return marks.length > 0 ? { ...rest, marks } : rest
}

export function linkedId(
  text: string,
  id: string,
  label: string,
  targets: LinkTarget[]
): { id: string; label: string } | null {
  if (text === label) return { id, label }
  const wanted = foldForSearch(text.trim())
  if (wanted === foldForSearch(label)) return { id, label }
  const found = targets.find((target) => foldForSearch(target.title) === wanted)
  return found ? { id: found.id, label: found.title } : null
}

export function loadedBody(node: DocNode): DocNode {
  if (node.type === LINK) {
    const { marks, ...rest } = node
    const label = String(node.attrs?.label ?? '')
    return {
      ...rest,
      content: label ? [withMarks({ type: 'text', text: label }, marks ?? [])] : []
    }
  }
  return node.content ? { ...node, content: node.content.map(loadedBody) } : node
}

function savedLink(node: DocNode, targets: LinkTarget[]): DocNode | null {
  const parts = node.content ?? []
  const text = parts.map((part) => part.text ?? '').join('')
  if (!text) return null
  const marks = new Map(
    parts.flatMap((part) => part.marks ?? []).map((mark) => [mark.type, mark] as const)
  )
  const found = linkedId(text, String(node.attrs?.id), String(node.attrs?.label), targets)
  const saved: DocNode = found ? { type: LINK, attrs: found } : { type: 'text', text: `[[${text}]]` }
  return withMarks(saved, [...marks.values()])
}

export function savedBody(node: DocNode, targets: LinkTarget[] = []): DocNode {
  if (!node.content) return node
  const content: DocNode[] = []
  for (const child of node.content) {
    const next = child.type === LINK ? savedLink(child, targets) : savedBody(child, targets)
    if (!next) continue
    const last = content.at(-1)
    if (
      last?.type === 'text' &&
      next.type === 'text' &&
      JSON.stringify(last.marks ?? []) === JSON.stringify(next.marks ?? [])
    ) {
      content[content.length - 1] = { ...last, text: `${last.text}${next.text}` }
    } else content.push(next)
  }
  return { ...node, content }
}

export function linkAtCursor(state: EditorState): { node: DocumentNode; pos: number } | null {
  const { selection } = state
  if (!selection.empty) return null
  const { $from } = selection
  if ($from.parent.type.name === LINK) return { node: $from.parent, pos: $from.before() }
  const { nodeBefore, nodeAfter } = $from
  if (nodeBefore?.type.name === LINK) return { node: nodeBefore, pos: $from.pos - nodeBefore.nodeSize }
  if (nodeAfter?.type.name === LINK) return { node: nodeAfter, pos: $from.pos }
  return null
}

function bracket(pos: number, text: string, side: number): Decoration {
  return Decoration.widget(
    pos,
    () => {
      const element = document.createElement('span')
      element.className = 'wiki-bracket'
      element.contentEditable = 'false'
      element.textContent = text
      return element
    },
    { side, key: text, ignoreSelection: true }
  )
}

export function linkBrackets(targets: () => LinkTarget[]): Plugin {
  return new Plugin({
    key: new PluginKey('wikiBrackets'),
    props: {
      decorations(state) {
        const current = linkAtCursor(state)
        const found: Decoration[] = []
        state.doc.descendants((node, pos) => {
          if (node.type.name !== LINK) return
          const { id, label } = node.attrs as { id: string; label: string }
          const classes = [
            current?.pos === pos ? 'wiki-open' : '',
            linkedId(node.textContent, id, label, targets()) ? '' : 'wiki-missing'
          ]
            .filter(Boolean)
            .join(' ')
          if (classes) found.push(Decoration.node(pos, pos + node.nodeSize, { class: classes }))
          if (current?.pos === pos) {
            found.push(bracket(pos, '[[', 1), bracket(pos + node.nodeSize, ']]', -1))
          }
        })
        return DecorationSet.create(state.doc, found)
      }
    }
  })
}
