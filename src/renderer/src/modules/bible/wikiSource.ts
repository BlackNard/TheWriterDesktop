import { foldForSearch } from '@shared/text'
import type { DocNode, LinkTarget } from '@shared/types'
import { Mark } from '@tiptap/core'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state'

const NAME = 'wikiSource'
const LINK = 'wikiLink'
const SOURCE = /^\[\[([^[\]\n]+)\]\]$/
const key = new PluginKey('wikiSource')

type JsonMark = NonNullable<DocNode['marks']>[number]

export const WikiSource = Mark.create({
  name: NAME,
  inclusive: false,
  excludes: '',

  addAttributes() {
    return { id: { default: '' }, label: { default: '' } }
  },

  parseHTML() {
    return []
  },

  renderHTML() {
    return ['span', { class: 'wiki-source' }, 0]
  }
})

function withMarks(node: DocNode, marks: JsonMark[]): DocNode {
  const { marks: _dropped, ...rest } = node
  return marks.length > 0 ? { ...rest, marks } : rest
}

function resolved(
  text: string,
  source: Record<string, unknown>,
  marks: JsonMark[],
  targets: LinkTarget[]
): DocNode {
  const name = SOURCE.exec(text)?.[1].trim()
  if (name !== undefined) {
    const wanted = foldForSearch(name)
    const found =
      wanted === foldForSearch(String(source.label))
        ? { id: String(source.id), title: String(source.label) }
        : targets.find((target) => foldForSearch(target.title) === wanted)
    if (found) return withMarks({ type: LINK, attrs: { id: found.id, label: found.title } }, marks)
  }
  return withMarks({ type: 'text', text }, marks)
}

const sourceOf = (marks: readonly JsonMark[] | undefined) =>
  marks?.find((mark) => mark.type === NAME)

const plain = (marks: readonly JsonMark[] | undefined) =>
  (marks ?? []).filter((mark) => mark.type !== NAME)

export function savedBody(node: DocNode, targets: LinkTarget[] = []): DocNode {
  if (!node.content) return node
  const content: DocNode[] = []
  const add = (next: DocNode) => {
    const last = content.at(-1)
    if (
      last?.type === 'text' &&
      next.type === 'text' &&
      JSON.stringify(last.marks ?? []) === JSON.stringify(next.marks ?? [])
    ) {
      content[content.length - 1] = { ...last, text: `${last.text}${next.text}` }
    } else content.push(next)
  }
  for (let at = 0; at < node.content.length; at += 1) {
    const child = node.content[at]
    const source = sourceOf(child.marks)
    if (child.type !== 'text' || !source) {
      add(savedBody(child, targets))
      continue
    }
    let text = child.text ?? ''
    while (sourceOf(node.content[at + 1]?.marks)?.attrs?.id === source.attrs?.id) {
      at += 1
      text += node.content[at].text ?? ''
    }
    add(resolved(text, source.attrs ?? {}, plain(child.marks), targets))
  }
  return { ...node, content }
}

export interface Run {
  from: number
  to: number
  text: string
  source: Record<string, unknown>
  marks: JsonMark[]
}

export function sourceRuns(doc: DocumentNode): Run[] {
  const runs: Run[] = []
  doc.descendants((node, pos) => {
    const mark = node.marks.find((candidate) => candidate.type.name === NAME)
    if (!node.isText || !mark) return
    const last = runs.at(-1)
    if (last && last.to === pos && last.source.id === mark.attrs.id) {
      last.to += node.nodeSize
      last.text += node.text
      return
    }
    runs.push({
      from: pos,
      to: pos + node.nodeSize,
      text: node.text ?? '',
      source: mark.attrs,
      marks: plain(node.marks.map((each) => each.toJSON() as JsonMark))
    })
  })
  return runs
}

function linkCount(doc: DocumentNode): number {
  let count = 0
  doc.descendants((node) => {
    if (node.type.name === LINK) count += 1
  })
  return count
}

export function linkSource(targets: () => LinkTarget[]): Plugin {
  return new Plugin({
    key,
    appendTransaction(transactions, before: EditorState, state: EditorState) {
      const mark = state.schema.marks[NAME]
      if (!mark || transactions.some((each) => each.getMeta(key))) return null
      if (!transactions.some((each) => each.docChanged || each.selectionSet)) return null

      const tr = state.tr
      const { from, to, empty } = state.selection
      let edited = false
      let open = false
      for (const run of sourceRuns(state.doc).reverse()) {
        if (from >= run.from && to <= run.to) {
          open = true
          continue
        }
        const next = resolved(run.text, run.source, run.marks, targets())
        edited ||= next.type !== LINK || next.attrs?.id !== run.source.id
        tr.replaceWith(run.from, run.to, state.schema.nodeFromJSON(next))
      }

      const inserted =
        transactions.some((each) => each.docChanged) && linkCount(state.doc) > linkCount(before.doc)
      if (empty && !open && !inserted) {
        const cursor = tr.selection.$from
        const behind = cursor.nodeBefore?.type.name === LINK
        const node = behind ? cursor.nodeBefore : cursor.nodeAfter
        if (node?.type.name === LINK) {
          const start = behind ? cursor.pos - node.nodeSize : cursor.pos
          const text = `[[${String(node.attrs.label)}]]`
          const source = mark.create({ id: node.attrs.id, label: node.attrs.label })
          tr.replaceWith(start, start + node.nodeSize, state.schema.text(text, [...node.marks, source]))
          tr.setSelection(TextSelection.create(tr.doc, behind ? start + text.length : start))
        }
      }

      if (!tr.docChanged) return null
      if (!edited) tr.setMeta('addToHistory', false)
      return tr.setMeta(key, true)
    }
  })
}
