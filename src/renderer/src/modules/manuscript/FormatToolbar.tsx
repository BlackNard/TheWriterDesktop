import type { Direction } from '@shared/types'
import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { ALIGNMENTS } from './editorExtensions'

interface Tool {
  id: string
  icon: string
  active?(editor: Editor): boolean
  enabled?(editor: Editor): boolean
  run(editor: Editor): void
}

function markTool(id: 'bold' | 'italic' | 'underline' | 'strike'): Tool {
  return {
    id,
    icon: id,
    active: (editor) => editor.isActive(id),
    run: (editor) => editor.chain().focus().toggleMark(id).run()
  }
}

const GROUPS: Tool[][] = [
  [
    {
      id: 'undo',
      icon: 'undo',
      enabled: (editor) => editor.can().undo(),
      run: (editor) => editor.chain().focus().undo().run()
    },
    {
      id: 'redo',
      icon: 'redo',
      enabled: (editor) => editor.can().redo(),
      run: (editor) => editor.chain().focus().redo().run()
    }
  ],
  [markTool('bold'), markTool('italic'), markTool('underline'), markTool('strike')],
  [
    {
      id: 'heading',
      icon: 'heading',
      active: (editor) => editor.isActive('heading'),
      run: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run()
    },
    {
      id: 'bulletList',
      icon: 'list',
      active: (editor) => editor.isActive('bulletList'),
      run: (editor) => editor.chain().focus().toggleBulletList().run()
    },
    {
      id: 'orderedList',
      icon: 'list-ordered',
      active: (editor) => editor.isActive('orderedList'),
      run: (editor) => editor.chain().focus().toggleOrderedList().run()
    },
    {
      id: 'quote',
      icon: 'quote',
      active: (editor) => editor.isActive('blockquote'),
      run: (editor) => editor.chain().focus().toggleBlockquote().run()
    }
  ],
  ALIGNMENTS.map(
    (alignment): Tool => ({
      id: alignment,
      icon: `align-${alignment}`,
      active: (editor) =>
        alignment === 'start'
          ? !ALIGNMENTS.some((other) => editor.isActive({ align: other }))
          : editor.isActive({ align: alignment }),
      run: (editor) => editor.chain().focus().setAlignment(alignment).run()
    })
  )
]

const MIRRORED: Record<string, string> = {
  'align-start': 'align-end',
  'align-end': 'align-start'
}

export function FormatToolbar({ editor, direction }: { editor: Editor; direction: Direction }) {
  const { t } = useTranslation()
  const states = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      GROUPS.flat().map((tool) => ({
        active: tool.active?.(current),
        enabled: tool.enabled?.(current) ?? true
      }))
  })
  let index = 0

  return (
    <div className="format-toolbar" role="toolbar" aria-label={t('editor.formatting')}>
      {GROUPS.map((group) => (
        <span className="format-group" key={group[0].id}>
          {group.map((tool) => {
            const state = states[index++]
            const label = t(`editor.format.${tool.id}`)
            return (
              <button
                key={tool.id}
                type="button"
                aria-label={label}
                title={label}
                aria-pressed={state.active}
                disabled={!state.enabled}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => tool.run(editor)}
              >
                <Icon
                  name={(direction === 'rtl' && MIRRORED[tool.icon]) || tool.icon}
                  size={16}
                />
              </button>
            )
          })}
        </span>
      ))}
    </div>
  )
}
