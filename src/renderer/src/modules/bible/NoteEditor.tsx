import type { DocNode, LinkTarget, NoteDocument } from '@shared/types'
import type { Editor } from '@tiptap/core'
import { Placeholder } from '@tiptap/extensions'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { EditorContent, useEditor } from '@tiptap/react'
import { StarterKit } from '@tiptap/starter-kit'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { Icon } from '../../components/Icon'
import { flushSave, queueSave } from '../../state/autosave'
import { SizeLimit } from '../manuscript/sizeLimit'
import { TextDirection } from './textDirection'
import { suggestionsFor, WikiLinks, type Suggest } from './wikiLinks'
import { loadedBody, savedBody } from './wikiSource'

const TOOLS = [
  { id: 'bold', icon: 'bold', run: (editor: Editor) => editor.chain().focus().toggleBold().run(), active: (editor: Editor) => editor.isActive('bold') },
  { id: 'italic', icon: 'italic', run: (editor: Editor) => editor.chain().focus().toggleItalic().run(), active: (editor: Editor) => editor.isActive('italic') },
  { id: 'underline', icon: 'underline', run: (editor: Editor) => editor.chain().focus().toggleUnderline().run(), active: (editor: Editor) => editor.isActive('underline') },
  { id: 'heading2', text: 'H2', run: (editor: Editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(), active: (editor: Editor) => editor.isActive('heading', { level: 2 }) },
  { id: 'heading3', text: 'H3', run: (editor: Editor) => editor.chain().focus().toggleHeading({ level: 3 }).run(), active: (editor: Editor) => editor.isActive('heading', { level: 3 }) },
  { id: 'bulletList', icon: 'list', run: (editor: Editor) => editor.chain().focus().toggleBulletList().run(), active: (editor: Editor) => editor.isActive('bulletList') }
] as const

function Toolbar({ editor }: { editor: Editor }) {
  const { t } = useTranslation()
  const [, refresh] = useState(0)
  useEffect(() => {
    const update = () => refresh((now) => now + 1)
    editor.on('transaction', update)
    return () => {
      editor.off('transaction', update)
    }
  }, [editor])
  return (
    <div className="bw-toolbar" role="toolbar" aria-label={t('bible.formatting')}>
      {TOOLS.map((tool) => (
        <button
          key={tool.id}
          type="button"
          className={tool.active(editor) ? 'bw-tb active' : 'bw-tb'}
          aria-label={t(`bible.tb.${tool.id}`)}
          title={t(`bible.tb.${tool.id}`)}
          aria-pressed={tool.active(editor)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => tool.run(editor)}
        >
          {'icon' in tool ? <Icon name={tool.icon} size={14} /> : tool.text}
        </button>
      ))}
    </div>
  )
}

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
  const wrapper = useRef<HTMLDivElement>(null)
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null)

  function choose(target: LinkTarget) {
    const editor = editorRef.current
    const range = latest.current.suggest
    if (!editor || !range) return
    editor
      .chain()
      .focus()
      .insertContentAt({ from: range.from, to: range.to }, [
        {
          type: 'wikiLink',
          attrs: { id: target.id, label: target.title },
          content: [{ type: 'text', text: target.title }]
        },
        ...(/^[\s\p{P}]/u.test(
          editor.state.doc.textBetween(range.to, Math.min(range.to + 1, editor.state.doc.content.size))
        )
          ? []
          : [{ type: 'text', text: ' ' }])
      ])
      .run()
    setSuggest(null)
  }

  const extensions = useMemo(
    () => [
      StarterKit.configure({ link: false, heading: { levels: [2, 3] } }),
      Placeholder.configure({ placeholder: () => t('bible.notePlaceholder') }),
      SizeLimit.configure({ onLimit: setTooLarge }),
      TextDirection,
      WikiLinks.configure({
        targets: () => latest.current.targets,
        onSuggest: (next) =>
          setSuggest((now) =>
            now === next ||
            (now && next && now.from === next.from && now.to === next.to && now.query === next.query)
              ? now
              : next
          ),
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
    content: note.body ? loadedBody(note.body) : '',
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
    onUpdate: ({ editor: current, transaction }) => {
      if (!current.isEditable) return
      const doc = current.state.doc
      const stored = (node: DocumentNode) =>
        savedBody(node.toJSON() as DocNode, latest.current.targets)
      if (JSON.stringify(stored(transaction.before)) === JSON.stringify(stored(doc))) return
      queueSave(key, { toJSON: () => stored(doc) }, (value) =>
        getApi()
          .notes.saveBody(note.id, value.toJSON())
          .then(() => latest.current.onSaved())
      )
    }
  })
  editorRef.current = editor

  useLayoutEffect(() => {
    if (!suggest || !wrapper.current) {
      setSpot(null)
      return
    }
    try {
      const caret = editor.view.coordsAtPos(suggest.to)
      const box = wrapper.current.getBoundingClientRect()
      const x = Math.max(0, caret.left - box.left)
      const y = caret.bottom - box.top + 4
      setSpot((now) => (now && now.x === x && now.y === y ? now : { x, y }))
    } catch {
      setSpot(null)
    }
  }, [editor, suggest])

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
    <div className="bw-editor" ref={wrapper}>
      <Toolbar editor={editor} />
      <div className="bw-editor-area note-page" dir={direction}>
        <EditorContent editor={editor} />
      </div>
      {tooLarge && (
        <p className="banner error" role="alert">
          {t('editor.tooLarge')}
        </p>
      )}
      {suggest && shown.length > 0 && (
        <ul
          className="wiki-suggestions"
          role="listbox"
          aria-label={t('bible.linkSuggestions')}
          style={spot ? ({ '--pop-x': `${spot.x}px`, '--pop-y': `${spot.y}px` } as CSSProperties) : undefined}
        >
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
    </div>
  )
}
