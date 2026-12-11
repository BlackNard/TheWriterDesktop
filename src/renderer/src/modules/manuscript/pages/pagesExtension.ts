import { Extension } from '@tiptap/core'
import type { Schema } from '@tiptap/pm/model'
import { Plugin, PluginKey, Selection, TextSelection, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import type { PageMetrics } from '@shared/pageSetup'
import type { Direction } from '@shared/types'
import { PageMirror, type PageLayout } from './PageMirror'

export interface PagesSetup {
  metrics: PageMetrics
  direction: Direction
  title: string | null
}

interface PagesState {
  layout: PageLayout | null
  decorations: DecorationSet
}

export const pagesKey = new PluginKey<PagesState>('pages')

export function pageLayout(state: EditorState): PageLayout | null {
  return pagesKey.getState(state)?.layout ?? null
}

export function pageOf(layout: PageLayout | null, head: number): number {
  if (!layout) return 1
  let page = 1
  for (const entry of layout.breaks) {
    if (entry.pos <= head) page += 1
    else break
  }
  return page
}

function sameSetup(first: PagesSetup, second: PagesSetup): boolean {
  return (
    first.metrics === second.metrics &&
    first.direction === second.direction &&
    first.title === second.title
  )
}

export class PagesController {
  private mirror: PageMirror | null = null
  private view: EditorView | null = null
  private frame = 0
  private busy = false
  private stale = false

  constructor(private setup: PagesSetup) {}

  configure(next: PagesSetup): void {
    if (sameSetup(this.setup, next)) return
    const rebuild = this.setup.metrics !== next.metrics || this.setup.direction !== next.direction
    this.setup = next
    if (rebuild) this.dropMirror()
    this.request()
  }

  get metrics(): PageMetrics {
    return this.setup.metrics
  }

  get title(): string | null {
    return this.setup.title
  }

  attach(view: EditorView): void {
    this.view = view
    this.request()
  }

  detach(): void {
    this.view = null
    if (this.frame) cancelAnimationFrame(this.frame)
    this.frame = 0
    this.dropMirror()
  }

  request(): void {
    if (!this.view || this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      void this.run()
    })
  }

  private dropMirror(): void {
    this.mirror?.destroy()
    this.mirror = null
  }

  private mirrorFor(schema: Schema): PageMirror {
    if (!this.mirror) {
      this.mirror = new PageMirror(
        schema,
        this.setup.metrics,
        this.setup.direction,
        this.setup.title ?? ''
      )
    }
    this.mirror.setTitle(this.setup.title ?? '')
    return this.mirror
  }

  private async run(): Promise<void> {
    const view = this.view
    if (!view || view.isDestroyed) return
    if (this.busy) {
      this.stale = true
      return
    }
    this.busy = true
    const doc = view.state.doc
    const mirror = this.mirrorFor(view.state.schema)
    let layout: PageLayout | null = null
    try {
      layout = await mirror.layout(doc)
    } catch {
      layout = null
    }
    this.busy = false
    const again = this.stale
    this.stale = false
    if (this.view !== view || view.isDestroyed) {
      if (again) this.request()
      return
    }
    if (!layout) {
      if (again) this.request()
      return
    }
    if (again || view.state.doc !== doc) {
      this.request()
      return
    }
    view.dispatch(view.state.tr.setMeta(pagesKey, layout).setMeta('addToHistory', false))
  }
}

function gap(
  layout: PageLayout,
  index: number,
  metrics: PageMetrics,
  inline: boolean
): Decoration | null {
  const entry = layout.breaks[index]
  const element = document.createElement(inline ? 'span' : 'div')
  element.className = 'page-gap'
  element.setAttribute('contenteditable', 'false')
  element.setAttribute('aria-hidden', 'true')
  element.setAttribute('data-page', String(index + 1))
  element.style.setProperty('--page-fill', `${entry.fill}px`)
  element.style.setProperty('--page-margin', `${metrics.marginPx}px`)
  element.style.setProperty('--page-gap', `${metrics.gapPx}px`)
  return Decoration.widget(entry.pos, element, {
    side: -1,
    key: `gap-${index}-${entry.fill}-${entry.pos}`,
    ignoreSelection: true
  })
}

function build(state: EditorState, layout: PageLayout, controller: PagesController): DecorationSet {
  const metrics = controller.metrics
  const items: Decoration[] = []
  const doc = state.doc
  layout.breaks.forEach((entry, index) => {
    const inline = doc.resolve(entry.pos).parent.inlineContent
    const decoration = gap(layout, index, metrics, inline)
    if (decoration) items.push(decoration)
  })
  const last = document.createElement('div')
  last.className = 'page-last'
  last.setAttribute('contenteditable', 'false')
  last.setAttribute('aria-hidden', 'true')
  last.setAttribute('data-page', String(layout.count))
  last.style.setProperty('--page-last-fill', `${layout.lastFill}px`)
  last.style.setProperty('--page-margin', `${metrics.marginPx}px`)
  items.push(
    Decoration.widget(doc.content.size, last, {
      side: 1,
      key: `last-${layout.count}-${layout.lastFill}`,
      ignoreSelection: true
    })
  )
  const title = controller.title
  if (title) {
    const heading = document.createElement('div')
    heading.className = 'page-chapter-title'
    heading.setAttribute('contenteditable', 'false')
    heading.textContent = title
    items.push(
      Decoration.widget(0, heading, {
        side: -2,
        key: `title-${title}`,
        ignoreSelection: true
      })
    )
  }
  return DecorationSet.create(doc, items)
}

export const Pages = Extension.create<{ controller: PagesController | null }>({
  name: 'pages',

  addOptions() {
    return { controller: null }
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Home': () => this.editor.chain().focus('start').scrollIntoView().run(),
      'Mod-End': () => this.editor.chain().focus('end').scrollIntoView().run()
    }
  },

  addProseMirrorPlugins() {
    const controller = this.options.controller
    if (!controller) return []
    return [
      new Plugin<PagesState>({
        key: pagesKey,
        state: {
          init: () => ({ layout: null, decorations: DecorationSet.empty }),
          apply(transaction, value, _old, state) {
            const next = transaction.getMeta(pagesKey) as PageLayout | undefined
            if (next)
              return {
                layout: next,
                decorations: build(state, next, controller)
              }
            if (!transaction.docChanged) return value
            return {
              layout: value.layout,
              decorations: value.decorations.map(transaction.mapping, transaction.doc)
            }
          }
        },
        props: {
          handleDOMEvents: {
            mousedown(view, event) {
              if (event.target !== view.dom || event.button !== 0 || !view.editable) return false
              const { doc } = view.state
              const end = Selection.atEnd(doc)
              const start = Selection.atStart(doc)
              let selection: Selection
              if (event.clientY > view.coordsAtPos(end.from).bottom) {
                selection = end
              } else if (event.clientY < view.coordsAtPos(start.from).top) {
                selection = start
              } else {
                const found = view.posAtCoords({ left: event.clientX, top: event.clientY })
                selection = found ? Selection.near(doc.resolve(found.pos)) : end
              }
              if (!(selection instanceof TextSelection) && !selection.$from.parent.isTextblock)
                return false
              event.preventDefault()
              view.focus()
              view.dispatch(view.state.tr.setSelection(selection).scrollIntoView())
              return true
            }
          },
          decorations: (state) => pagesKey.getState(state)?.decorations ?? DecorationSet.empty
        },
        view(view) {
          controller.attach(view)
          return {
            update(updated, previous) {
              if (updated.state.doc !== previous.doc) controller.request()
            },
            destroy() {
              controller.detach()
            }
          }
        }
      })
    ]
  }
})
