import { wordSpans } from '@shared/overused'
import { Extension } from '@tiptap/core'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    overusedWords: {
      highlightWords(titles: ReadonlyMap<string, string>): ReturnType
    }
  }
}

const key = new PluginKey<DecorationSet>('overusedWords')

function decorate(doc: DocumentNode, titles: ReadonlyMap<string, string>): DecorationSet {
  if (titles.size === 0) return DecorationSet.empty
  const marks: Decoration[] = []
  doc.descendants((node, position) => {
    if (!node.isTextblock) return true
    const text = node.textBetween(0, node.content.size, '', '\n')
    for (const span of wordSpans(text)) {
      const title = titles.get(span.key)
      if (title === undefined) continue
      const from = position + 1
      marks.push(
        Decoration.inline(from + span.start, from + span.end, { class: 'overused-word', title })
      )
    }
    return false
  })
  return DecorationSet.create(doc, marks)
}

export const OverusedWords = Extension.create({
  name: 'overusedWords',

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: () => DecorationSet.empty,
          apply(transaction, marks) {
            const titles = transaction.getMeta(key) as ReadonlyMap<string, string> | undefined
            if (titles) return decorate(transaction.doc, titles)
            return transaction.docChanged ? marks.map(transaction.mapping, transaction.doc) : marks
          }
        },
        props: {
          decorations(state) {
            return key.getState(state)
          }
        }
      })
    ]
  },

  addCommands() {
    return {
      highlightWords:
        (titles) =>
        ({ tr, dispatch }) => {
          if (dispatch) tr.setMeta(key, titles)
          return true
        }
    }
  }
})
