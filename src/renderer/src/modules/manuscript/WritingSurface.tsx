import type { Direction, DocNode, ManuscriptItem } from '@shared/types'
import { EditorContent } from '@tiptap/react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { arrivalOf } from '../../commands/arrival'
import { Icon } from '../../components/Icon'
import { flushSave } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useWritingModes } from '../../state/writingModes'
import { DirectionSwitch } from './DirectionSwitch'
import { FindPanel } from './FindPanel'
import { matchState } from './findReplace'
import { FormatToolbar } from './FormatToolbar'
import { SaveIndicator } from './SaveIndicator'
import { useTextEditor } from './useTextEditor'
import { useTypewriter } from './useTypewriter'

const ignore = () => undefined

export function WritingSurface(props: {
  item: ManuscriptItem
  body: DocNode | null
  header: ReactNode
  onDirection?(direction: Direction): Promise<void>
}) {
  const { t, i18n } = useTranslation()
  const { id, title, direction } = props.item
  const update = useManuscriptStore((state) => state.update)
  const { editor, key, count, tooLarge } = useTextEditor(id, title, props.body)
  const setDirection = props.onDirection ?? ((next: Direction) => update(id, { direction: next }))
  const { typewriter, focus, toggleTypewriter, setFocus } = useWritingModes()
  const [findRequest, setFindRequest] = useState(0)
  const finding = findRequest > 0

  const location = useLocation()
  const asked = arrivalOf(location.state).write ? location.key : null

  useTypewriter(editor, typewriter)

  useEffect(() => {
    if (asked) editor.commands.focus('end')
  }, [editor, asked])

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
          <DirectionSwitch
            value={direction}
            onChange={(next) => void setDirection(next).catch(ignore)}
          />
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
