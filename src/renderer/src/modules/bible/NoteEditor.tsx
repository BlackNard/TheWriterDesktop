import type { DocNode, LinkTarget, NoteDocument } from '@shared/types'
import type { Editor } from '@tiptap/core'
import { Placeholder } from '@tiptap/extensions'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { EditorContent, useEditor } from '@tiptap/react'
import { StarterKit } from '@tiptap/starter-kit'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { flushSave, queueSave } from '../../state/autosave'
import { SaveIndicator } from '../manuscript/SaveIndicator'
import { SizeLimit } from '../manuscript/sizeLimit'
import { suggestionsFor, WikiLinks, type Suggest } from './wikiLinks'

export const noteKey = (id: string) => `note:${id}`

interface Props {
  note: NoteDocument
  direction: 'ltr' | 'rtl'
  targets: LinkTarget[]
  onSaved(): void
  onOpen(id: string): void
}

export function NoteEditor({ note, direction, targets, onSaved, onOpen }: Props) {
  const { t } = useTranslation()
  const key = noteKey(note.id)
  const [suggest, setSuggest] = useState<Suggest | null>(null)
  const [active, setActive] = useState(0)
  const [tooLarge, setTooLarge] = useState(false)
  const latest = useRef({ targets, onOpen, onSaved, suggest, active })
  latest.current = { targets, onOpen, onSaved, suggest, active }

  const shown = useMemo(
    () => (suggest ? suggestionsFor(targets.filter((target) => target.id !== note.id), suggest.query) : []),
    [suggest, targets, note.id]
  )
  const shownRef = useRef(shown)
  shownRef.current = shown

  useEffect(() => setActive(0), [suggest?.query])

  const editorRef = useRef<Editor | null>(null)

  function choose(target: LinkTarget) {
    const editor = editorRef.current
    const range = latest.current.suggest
    if (!editor || !range) return
    editor
      .chain()
      .focus()
      .insertContentAt({ from: range.from, to: range.to }, [
        { type: 'wikiLink', attrs: { id: target.id, label: target.title } },
        { type: 'text', text: ' ' }
      ])
      .run()
    setSuggest(null)
  }

  const extensions = useMemo(
    () => [
      StarterKit.configure({ link: false, heading: { levels: [2, 3] } }),
      Placeholder.configure({ placeholder: () => t('bible.notePlaceholder') }),
      SizeLimit.configure({ onLimit: setTooLarge }),
      WikiLinks.configure({
        targets: () => latest.current.targets,
        onSuggest: setSuggest,
        onOpen: (id) => latest.current.onOpen(id),
        onKey: (event) => {
          const options = shownRef.current
          if (!latest.current.suggest || options.length === 0) return false
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            const step = event.key === 'ArrowDown' ? 1 : -1
            setActive((now) => (now + step + options.length) % options.length)
            return true
          }
          if (event.key === 'Enter' || event.key === 'Tab') {
            choose(options[Math.min(latest.current.active, options.length - 1)])
            return true
          }
          if (event.key === 'Escape') {
            setSuggest(null)
            return true
          }
          return false
        }
      })
    ],
    [t]
  )

  const editor = useEditor({
    extensions,
    content: note.body ?? '',
    injectCSS: false,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': t('bible.noteText', { name: note.title }),
        spellcheck: 'true',
        dir: direction
      }
    },
    onUpdate: ({ editor: current }) => {
      if (!current.isEditable) return
      queueSave(key, current.state.doc, (doc: DocumentNode) =>
        getApi()
          .notes.saveBody(note.id, doc.toJSON() as DocNode)
          .then(() => latest.current.onSaved())
      )
    }
  })
  editorRef.current = editor

  useEffect(() => {
    editor.view.dom.setAttribute('aria-label', t('bible.noteText', { name: note.title }))
  }, [editor, note.title, t])

  useEffect(
    () => () => {
      void flushSave(key).catch(() => undefined)
    },
    [key]
  )

  return (
    <div className="note-editor">
      <div className="note-page" dir={direction}>
        <EditorContent editor={editor} />
      </div>
      {tooLarge && (
        <p className="banner error" role="alert">
          {t('editor.tooLarge')}
        </p>
      )}
      {suggest && shown.length > 0 && (
        <ul className="wiki-suggestions" role="listbox" aria-label={t('bible.linkSuggestions')}>
          {shown.map((target, index) => (
            <li
              key={target.id}
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => {
                event.preventDefault()
                choose(target)
              }}
            >
              <bdi>{target.title}</bdi>
              <span className="muted">
                {target.typeKey === 'note'
                  ? t('bible.noteOf', { name: target.ownerTitle })
                  : t(`bible.kind.${target.typeKey}`)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <SaveIndicator saveKey={key} />
    </div>
  )
}
