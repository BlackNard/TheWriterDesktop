import { foldForSearch } from '@shared/text'
import type { LinkTarget } from '@shared/types'
import { InputRule, mergeAttributes, Node } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'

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
  atom: true,
  selectable: true,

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
        parseHTML: (element) => element.textContent ?? '',
        renderHTML: () => ({})
      }
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-wiki]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['span', mergeAttributes({ class: 'wiki-link' }, HTMLAttributes), String(node.attrs.label)]
  },

  renderText({ node }) {
    return String(node.attrs.label)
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
          if (!found) return null
          state.tr.replaceWith(range.from, range.to, type.create({ id: found.id, label: found.title }))
          return undefined
        }
      })
    ]
  },

  addProseMirrorPlugins() {
    const options = this.options
    return [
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
              const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼')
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
          handleClick(_view, _pos, event) {
            const element = (event.target as HTMLElement | null)?.closest?.('.wiki-link')
            const id = element?.getAttribute('data-wiki')
            if (!id) return false
            options.onOpen(id)
            return true
          }
        }
      })
    ]
  }
})
