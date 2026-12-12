import { foldForSearch } from '@shared/text'
import type { LinkTarget } from '@shared/types'
import { InputRule, mergeAttributes, Node } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { linkSource, sourceRuns } from './wikiSource'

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

function linkAt(event: MouseEvent): string | null {
  const element = (event.target as HTMLElement | null)?.closest?.('.wiki-link')
  return element?.getAttribute('data-wiki') || null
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
  atom: true,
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
      linkSource(() => options.targets()),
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
              const run = sourceRuns(view.state.doc).find(
                (each) => selection.from > each.from && selection.from < each.to
              )
              if (!match || run?.text === `[[${String(run?.source.label)}]]`) {
                options.onSuggest(null)
                return
              }
              options.onSuggest({
                from: selection.from - match[0].length,
                to: run?.to ?? selection.from,
                query: match[1]
              })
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
              if (event.button !== 0 || !linkAt(event)) return false
              event.preventDefault()
              return true
            },
            click(_view, event) {
              const id = linkAt(event)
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
