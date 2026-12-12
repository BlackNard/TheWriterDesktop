import { Extension } from '@tiptap/core'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

const RIGHT_TO_LEFT = /[\p{Script=Arabic}\p{Script=Hebrew}]/gu
const LETTER = /\p{L}/gu
const BLOCKS = ['paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList', 'listItem']

export function directionOf(text: string): 'rtl' | 'ltr' | null {
  const letters = text.match(LETTER)?.length ?? 0
  if (letters === 0) return null
  const rightToLeft = (text.match(RIGHT_TO_LEFT) ?? []).filter((mark) => /\p{L}/u.test(mark))
  return rightToLeft.length * 2 >= letters ? 'rtl' : 'ltr'
}

function decorate(doc: DocumentNode): DecorationSet {
  const found: Decoration[] = []
  doc.descendants((node, position) => {
    if (node.type.name === 'codeBlock') {
      found.push(Decoration.node(position, position + node.nodeSize, { dir: 'ltr' }))
    } else if (BLOCKS.includes(node.type.name)) {
      const text = node.textBetween(0, node.content.size, ' ', (leaf) =>
        String(leaf.attrs.label ?? '')
      )
      const dir = directionOf(text)
      if (dir) found.push(Decoration.node(position, position + node.nodeSize, { dir }))
    }
  })
  return DecorationSet.create(doc, found)
}

const key = new PluginKey<DecorationSet>('textDirection')

export const TextDirection = Extension.create({
  name: 'textDirection',
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: (_, state) => decorate(state.doc),
          apply: (transaction, held) => (transaction.docChanged ? decorate(transaction.doc) : held)
        },
        props: {
          decorations: (state) => key.getState(state)
        }
      })
    ]
  }
})
