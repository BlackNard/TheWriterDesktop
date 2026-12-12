import { mergeAttributes, Node } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    pageBreak: {
      setPageBreak(): ReturnType
    }
  }
}

export const PageBreak = Node.create<{ key: boolean }>({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,
  priority: 1000,

  addOptions() {
    return { key: false }
  },

  parseHTML() {
    return [{ tag: 'div[data-page-break]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        class: 'page-break',
        'data-page-break': '',
        contenteditable: 'false'
      })
    ]
  },

  addCommands() {
    return {
      setPageBreak:
        () =>
        ({ state, dispatch }) => {
          const breakType = state.schema.nodes.pageBreak
          const paragraph = state.schema.nodes.paragraph
          let tr = state.tr.deleteSelection()
          const { $from } = tr.selection
          let after: number
          if ($from.depth === 1 && $from.parent.isTextblock) {
            const at = $from.pos
            tr = tr.split(at)
            const boundary = at + 1
            tr = tr.insert(boundary, breakType.create())
            after = boundary + 1
          } else if ($from.depth >= 1) {
            const boundary = $from.after(1)
            tr = tr.insert(boundary, breakType.create())
            after = boundary + 1
            if (after >= tr.doc.content.size || tr.doc.resolve(after).nodeAfter === null) {
              tr = tr.insert(after, paragraph.create())
            }
          } else {
            tr = tr.insert($from.pos, [breakType.create(), paragraph.create()])
            after = $from.pos + 1
          }
          tr = tr.setSelection(TextSelection.near(tr.doc.resolve(after), 1))
          if (dispatch) dispatch(tr.scrollIntoView())
          return true
        }
    }
  },

  addKeyboardShortcuts() {
    const shortcuts: Record<string, () => boolean> = {}
    if (this.options.key) {
      shortcuts['Mod-Enter'] = () => {
        if (this.editor.isActive('codeBlock')) return false
        return this.editor.commands.setPageBreak()
      }
    }
    return shortcuts
  }
})
