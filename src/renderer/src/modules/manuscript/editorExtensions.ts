import { Extension, type Extensions } from '@tiptap/core'
import { Placeholder } from '@tiptap/extensions'
import { StarterKit } from '@tiptap/starter-kit'
import { FindReplace } from './findReplace'
import { OverusedWords } from './overusedWords'
import { PageBreak } from './pages/pageBreakNode'
import { Pages, type PagesController } from './pages/pagesExtension'
import { SizeLimit } from './sizeLimit'

export const ALIGNMENTS = ['start', 'center', 'end', 'justify'] as const

export type Alignment = (typeof ALIGNMENTS)[number]

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    alignment: {
      setAlignment(alignment: Alignment): ReturnType
    }
  }
}

const ALIGNED = ['paragraph', 'heading']

function parseAlignment(element: HTMLElement): Alignment | null {
  const value = element.getAttribute('data-align') as Alignment
  return ALIGNMENTS.includes(value) ? value : null
}

const Align = Extension.create({
  name: 'alignment',
  addGlobalAttributes() {
    return [
      {
        types: ALIGNED,
        attributes: {
          align: {
            default: null,
            parseHTML: parseAlignment,
            renderHTML: ({ align }) => (align ? { 'data-align': align as string } : {})
          }
        }
      }
    ]
  },
  addCommands() {
    return {
      setAlignment:
        (alignment) =>
        ({ commands }) => {
          const align = alignment === 'start' ? null : alignment
          return ALIGNED.map((type) => commands.updateAttributes(type, { align })).some(Boolean)
        }
    }
  }
})

export function editorExtensions(
  placeholder: () => string,
  onLimit: (refused: boolean) => void = () => undefined,
  options: { pageBreakKey?: boolean; pages?: PagesController } = {}
): Extensions {
  return [
    StarterKit.configure({ link: false, heading: { levels: [1, 2, 3] } }),
    Placeholder.configure({ placeholder }),
    Align,
    PageBreak.configure({ key: options.pageBreakKey === true }),
    Pages.configure({ controller: options.pages ?? null }),
    FindReplace,
    OverusedWords,
    SizeLimit.configure({ onLimit })
  ]
}
