import { foldForSearch } from '@shared/text'
import type { LinkTarget } from '@shared/types'
import { InputRule, mergeAttributes, Node } from '@tiptap/core'
import type { Slice } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { linkBrackets, linkedId } from './wikiSource'

export interface Suggest {
  from: number
  to: number
  query: string
}

export interface WikiOptions {
  targets(): LinkTarget[]
  onSuggest(state: Suggest | null): void
  onKey(event: KeyboardEvent): boolean
  onOpen(id: string): void
}

const OPEN = /\[\[([^[\]\n]*)$/
const key = new PluginKey('wikiSuggest')

function linkAt(event: MouseEvent, targets: LinkTarget[]): string | null {
  const element = (event.target as HTMLElement | null)?.closest?.('.wiki-link')
  if (!element || element.closest('.ProseMirror-focused .wiki-open')) return null
  const id = element.getAttribute('data-wiki') ?? ''
  const label = element.getAttribute('data-label') ?? ''
  return linkedId(element.textContent ?? '', id, label, targets)?.id || null
}

export function suggestionsFor(targets: LinkTarget[], query: string, limit = 8): LinkTarget[] {
  const wanted = foldForSearch(query.trim())
  const scored = targets
    .map((target) => ({ target, folded: foldForSearch(target.title) }))
    .filter(({ folded }) => wanted === '' || folded.includes(wanted))
    .sort(
      (first, second) =>
        Number(second.folded.startsWith(wanted)) - Number(first.folded.startsWith(wanted)) ||
        first.folded.localeCompare(second.folded)
    )
  return scored.slice(0, limit).map(({ target }) => target)
}

function leaveLink(view: EditorView): void {
  const { $from } = view.state.selection
  if ($from.parent.type.name !== 'wikiLink') return
  const target = $from.parentOffset === 0 ? $from.before() : $from.after()
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, target)))
}

function isPlainLine(slice: Slice): boolean {
  let blocks = 0
  let plain = true
  slice.content.descendants((node) => {
    if (node.isTextblock && node.type.name !== 'wikiLink') blocks += 1
    else if (!node.isText) plain = false
  })
  return plain && blocks <= 1
}

export const WikiLinks = Node.create<WikiOptions>({
  name: 'wikiLink',
  group: 'inline',
  inline: true,
  content: 'text*',
  selectable: false,

  addOptions() {
    return {
      targets: () => [],
      onSuggest: () => undefined,
      onKey: () => false,
      onOpen: () => undefined
    }
  },

  addAttributes() {
    return {
      id: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-wiki') ?? '',
        renderHTML: (attributes) => ({ 'data-wiki': attributes.id as string })
      },
      label: {
        default: '',
        parseHTML: (element) =>
          element.getAttribute('data-label') ?? element.textContent ?? '',
        renderHTML: (attributes) => ({ 'data-label': attributes.label as string })
      }
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-wiki]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes({ class: 'wiki-link' }, HTMLAttributes), 0]
  },

  addInputRules() {
    const { targets } = this.options
    const type = this.type
    return [
      new InputRule({
        find: /\[\[([^[\]\n]+)\]\]$/,
        handler: ({ state, range, match }) => {
          const wanted = foldForSearch(match[1].trim())
          const found = targets().find((target) => foldForSearch(target.title) === wanted)
          if (!found || state.selection.$from.parent.type === type) return null
          const link = type.create({ id: found.id, label: found.title }, state.schema.text(found.title))
          state.tr.replaceWith(range.from, range.to, link)
          return undefined
        }
      })
    ]
  },

  priority: 1000,

  addProseMirrorPlugins() {
    const options = this.options
    return [
      linkBrackets(() => options.targets()),
      new Plugin({
        key,
        view() {
          let renaming: number | null = null
          return {
            update(view, previous) {
              const { selection } = view.state
              if (!selection.empty || !view.hasFocus()) {
                options.onSuggest(null)
                return
              }
              const { $from } = selection
              if ($from.parent.type.name === 'wikiLink') {
                const name = $from.parent.textContent
                if (previous.doc !== view.state.doc) renaming = $from.before()
                options.onSuggest(
                  renaming === $from.before() && name && name !== $from.parent.attrs.label
                    ? { from: $from.before(), to: $from.after(), query: name }
                    : null
                )
                return
              }
              renaming = null
              const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '\uFFFC')
              const match = OPEN.exec(before)
              options.onSuggest(
                match
                  ? { from: selection.from - match[0].length, to: selection.from, query: match[1] }
                  : null
              )
            },
            destroy() {
              options.onSuggest(null)
            }
          }
        },
        props: {
          handleKeyDown(view, event) {
            if (options.onKey(event)) return true
            if (event.key === 'Enter') leaveLink(view)
            return false
          },
          handlePaste(view, _event, slice) {
            if (!isPlainLine(slice)) leaveLink(view)
            return false
          },
          handleDOMEvents: {
            mousedown(_view, event) {
              if (event.button !== 0 || !linkAt(event, options.targets())) return false
              event.preventDefault()
              return true
            },
            click(_view, event) {
              const id = linkAt(event, options.targets())
              if (!id) return false
              event.preventDefault()
              options.onOpen(id)
              return true
            }
          }
        }
      })
    ]
  }
})
