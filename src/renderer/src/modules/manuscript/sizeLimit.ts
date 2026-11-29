import { serializeDoc } from '@shared/doc'
import { Extension } from '@tiptap/core'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'

const LARGE_INSERTION = 1000

function storable(doc: DocumentNode): boolean {
  try {
    serializeDoc(doc.toJSON())
    return true
  } catch {
    return false
  }
}

export const SizeLimit = Extension.create<{ onLimit(refused: boolean): void }>({
  name: 'sizeLimit',

  addOptions() {
    return { onLimit: () => undefined }
  },

  addProseMirrorPlugins() {
    const { onLimit } = this.options
    return [
      new Plugin({
        filterTransaction(transaction, state) {
          if (!transaction.docChanged) return true
          const event = transaction.getMeta('uiEvent') as string | undefined
          const grown = transaction.doc.content.size - state.doc.content.size
          const risky = event === 'paste' || event === 'drop' || grown > LARGE_INSERTION
          const refused = risky && !storable(transaction.doc)
          onLimit(refused)
          return !refused
        }
      })
    ]
  }
})
