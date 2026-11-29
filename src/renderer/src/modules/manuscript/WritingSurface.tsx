import { countWords, plainText } from '@shared/text'
import type { Direction, DocNode, ManuscriptItem } from '@shared/types'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { Icon } from '../../components/Icon'
import { flushSave, queueSave, useSaveStatus } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useWritingModes } from '../../state/writingModes'
import { bodyKey } from './ChapterEditor'
import { editorExtensions } from './editorExtensions'
import { FindPanel } from './FindPanel'
import { matchState } from './findReplace'
import { FormatToolbar } from './FormatToolbar'
import { useTypewriter } from './useTypewriter'
import { cleanPastedHtml } from './pastedHtml'

const DIRECTIONS: { id: Direction; label: string; text: string }[] = [
  { id: 'ltr', label: 'editor.leftToRight', text: 'LTR' },
  { id: 'rtl', label: 'editor.rightToLeft', text: 'RTL' }
]
const ignore = () => undefined

export function saveBody(id: string, doc: DocumentNode): Promise<void> {
  return getApi()
    .manuscript.saveBody(id, doc.toJSON() as DocNode)
    .then((saved) => useManuscriptStore.getState().bodySaved(id, saved))
}

function SaveIndicator({ saveKey }: { saveKey: string }) {
  const { t } = useTranslation()
  const state = useSaveStatus((status) => status.states[saveKey])
  if (state === 'failed') {
    return (
      <span className="save-state error">
        <span>{t('editor.notSaved')}</span>
        <button type="button" onClick={() => void flushSave(saveKey).catch(ignore)}>
          {t('saving.retryNow')}
        </button>
      </span>
    )
  }
  return <span className="save-state muted">{t(state ? 'editor.saving' : 'editor.saved')}</span>
}

export function WritingSurface(props: {
  item: ManuscriptItem
  body: DocNode | null
  header: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const { id, title, direction } = props.item
  const key = bodyKey(id)
  const update = useManuscriptStore((state) => state.update)
  const [tooLarge, setTooLarge] = useState(false)
  const extensions = useMemo(
    () => editorExtensions(() => i18n.t('editor.placeholder'), setTooLarge),
    [i18n]
  )
  const label = t('editor.text', { name: title })
  const { typewriter, focus, toggleTypewriter, setFocus } = useWritingModes()
  const [findRequest, setFindRequest] = useState(0)
  const finding = findRequest > 0

  const editor = useEditor({
    extensions,
    content: props.body ?? '',
    injectCSS: false,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        spellcheck: 'true'
      },
      transformPastedHTML: cleanPastedHtml
    },
    onUpdate: ({ editor: current }) => {
      queueSave(key, current.state.doc, (doc) => saveBody(id, doc))
    }
  })

  const words = useEditorState({
    editor,
    selector: ({ editor: current }) => current.state.doc,
    equalityFn: (first, second) => first === second
  })
  const count = useMemo(
    () => countWords(plainText(words.toJSON() as DocNode)),
    [words]
  )

  useEffect(() => {
    editor.view.dom.setAttribute('aria-label', label)
  }, [editor, label])

  useTypewriter(editor, typewriter)

  const closeFind = useCallback(() => {
    const { matches, current } = matchState(editor.state)
    setFindRequest(0)
    if (matches[current]) editor.commands.setTextSelection(matches[current])
    editor.commands.focus()
  }, [editor])

  function leaveFocus() {
    setFocus(false)
    editor.commands.focus()
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return
      if (event.key === 'Escape') {
        if (document.querySelector('[role="dialog"]')) return
        if (finding) closeFind()
        else setFocus(false)
        return
      }
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      if (event.code === 'KeyS') {
        event.preventDefault()
        void flushSave(key).catch(ignore)
      } else if (event.code === 'KeyF' || event.code === 'KeyH') {
        if (document.querySelector('[role="dialog"]')) return
        event.preventDefault()
        setFindRequest((request) => request + 1)
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [editor, key, finding, setFocus, closeFind])

  useEffect(
    () => () => {
      void flushSave(key).catch(ignore)
    },
    [key]
  )

  useEffect(() => () => setFocus(false), [setFocus])


  function enterFocus() {
    setFocus(true)
    editor.commands.focus()
  }

  const toggle = (name: string, icon: string, pressed: boolean | undefined, onClick: () => void) => (
    <button
      type="button"
      aria-label={name}
      title={name}
      aria-pressed={pressed}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      <Icon name={icon} size={16} />
    </button>
  )
  const classes = ['writing', typewriter && 'typewriter', focus && 'focused']

  return (
    <section className={classes.filter(Boolean).join(' ')}>
      {!focus && props.header}
      <div className="writing-tools">
        <div className="writing-bar" hidden={focus}>
          <FormatToolbar editor={editor} direction={direction} />
          <span className="format-group">
            {toggle(t('editor.findAndReplace'), 'search', finding, () =>
              finding ? closeFind() : setFindRequest(1)
            )}
            {toggle(t('editor.typewriter'), 'typewriter', typewriter, toggleTypewriter)}
            {toggle(t('editor.focusMode'), 'focus', undefined, enterFocus)}
          </span>
          <span className="format-group" role="group" aria-label={t('editor.direction')}>
            {DIRECTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-label={t(option.label)}
                title={t(option.label)}
                aria-pressed={direction === option.id}
                onClick={() => void update(id, { direction: option.id }).catch(ignore)}
              >
                {option.text}
              </button>
            ))}
          </span>
        </div>
        {focus && (
          <button type="button" className="leave-focus" onClick={leaveFocus}>
            {t('editor.leaveFocusMode')}
          </button>
        )}
        {finding && <FindPanel editor={editor} request={findRequest} onClose={closeFind} />}
        {tooLarge && (
          <p className="banner error" role="alert">
            {t('editor.tooLarge')}
          </p>
        )}
      </div>
      <div className="writing-page" dir={direction}>
        <EditorContent editor={editor} />
      </div>
      <footer className="writing-footer">
        <span className="muted">
          {t('manuscript.words', { number: count.toLocaleString(i18n.language) })}
        </span>
        <SaveIndicator saveKey={key} />
      </footer>
    </section>
  )
}
