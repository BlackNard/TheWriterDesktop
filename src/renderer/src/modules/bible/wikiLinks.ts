import { foldForSearch } from '@shared/text'
import type { LinkTarget } from '@shared/types'
import { InputRule, mergeAttributes, Node } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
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

  addProseMirrorPlugins() {
    const options = this.options
    return [
      linkBrackets(() => options.targets()),
      new Plugin({
        key,
        view() {
          return {
            update(view) {
              const { selection } = view.state
              if (!selection.empty || !view.hasFocus()) {
                options.onSuggest(null)
                return
              }
              const { $from } = selection
              if ($from.parent.type.name === 'wikiLink') {
                const name = $from.parent.textContent
                options.onSuggest(
                  name && name !== $from.parent.attrs.label
                    ? { from: $from.before(), to: $from.after(), query: name }
                    : null
                )
                return
              }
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
          handleKeyDown(_view, event) {
            return options.onKey(event)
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
