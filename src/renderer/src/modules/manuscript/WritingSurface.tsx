import type { Direction, DocNode, ManuscriptItem } from '@shared/types'
import type { Editor } from '@tiptap/core'
import { EditorContent } from '@tiptap/react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'
import { arrivalOf, type Arrival } from '../../commands/arrival'
import { Icon } from '../../components/Icon'
import { flushSave } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useWritingModes } from '../../state/writingModes'
import { DirectionSwitch } from './DirectionSwitch'
import { BiblePanel } from './BiblePanel'
import { FindPanel } from './FindPanel'
import { matchState } from './findReplace'
import { FormatToolbar } from './FormatToolbar'
import { selectFound } from './foundText'
import { OverusedPanel } from './OverusedPanel'
import { ReadabilityPanel } from './ReadabilityPanel'
import { rememberedPanel, rememberPanel, type SidePanel } from './readingChoices'
import { restoreSnapshot } from './restore'
import { PageCount } from './pages/PageCount'
import { usePages } from './pages/usePages'
import { SaveIndicator } from './SaveIndicator'
import { SnapshotsPanel } from './SnapshotsPanel'
import { SprintPanel } from './SprintPanel'
import { SprintStatus } from './SprintStatus'
import { useTextEditor } from './useTextEditor'
import { centreCaret, useTypewriter } from './useTypewriter'
import { WritingNumbers } from './WritingNumbers'

const ignore = () => undefined

interface Props {
  item: ManuscriptItem
  body: DocNode | null
  header: ReactNode
  onDirection?(direction: Direction): Promise<void>
  locked?: boolean
}

export function WritingSurface(props: Props) {
  const { id, direction } = props.item
  const [version, setVersion] = useState({ revision: 0, body: props.body })
  const [panel, setPanel] = useState<SidePanel | null>(rememberedPanel)
  const [undo, setUndo] = useState<string | null>(null)
  const focus = useWritingModes((modes) => modes.focus)
  const current = useRef<Editor | null>(null)
  const hold = useCallback((editor: Editor) => {
    current.current = editor
  }, [])
  const beside = focus ? null : panel

  function choose(chosen: SidePanel) {
    const closing = chosen === panel
    if (chosen === 'sprint') {
      setPanel(closing ? rememberedPanel() : chosen)
      return
    }
    const next = closing ? null : chosen
    setPanel(next)
    rememberPanel(next)
  }

  function started() {
    setPanel((now) => (now === 'sprint' ? rememberedPanel() : now))
    if (current.current && !current.current.isDestroyed) current.current.commands.focus()
  }

  async function restore(snapshotId: string) {
    const editor = current.current!
    editor.setEditable(false, false)
    try {
      const restored = await restoreSnapshot(id, snapshotId)
      setVersion((now) => ({
        revision: now.revision + 1,
        body: restored.body
      }))
      return restored
    } catch (error) {
      if (!editor.isDestroyed) editor.setEditable(true, false)
      throw error
    }
  }

  return (
    <div className={beside ? 'writing-desk with-side' : 'writing-desk'}>
      <Surface
        key={version.revision}
        {...props}
        body={version.body}
        restored={version.revision > 0}
        onEditor={hold}
        panel={panel}
        onPanel={choose}
      />
      {beside === 'snapshots' && (
        <SnapshotsPanel
          itemId={id}
          direction={direction}
          undo={undo}
          onUndo={setUndo}
          restore={restore}
        />
      )}
      {beside === 'bible' && <BiblePanel projectId={props.item.projectId} />}
      {beside === 'sprint' && <SprintPanel projectId={props.item.projectId} onStarted={started} />}
    </div>
  )
}

function Surface(
  props: Props & {
    restored: boolean
    onEditor(editor: Editor): void
    panel: SidePanel | null
    onPanel(panel: SidePanel): void
  }
) {
  const { t } = useTranslation()
  const { id, title, direction } = props.item
  const update = useManuscriptStore((state) => state.update)
  const { controller, sheet } = usePages(props.item.projectId, direction, title)
  const { editor, key, words, characters, tooLarge } = useTextEditor(
    id,
    title,
    props.body,
    controller
  )
  const setDirection = props.onDirection ?? ((next: Direction) => update(id, { direction: next }))
  const { typewriter, focus, toggleTypewriter, setFocus } = useWritingModes()
  const [findRequest, setFindRequest] = useState(0)
  const finding = findRequest > 0

  const location = useLocation()
  const navigate = useNavigate()
  const arrival = arrivalOf(location.state)
  const asked = !props.restored && arrival.write ? location.key : null
  const sought = props.restored ? undefined : arrival.find
  const { onEditor } = props

  useTypewriter(editor, typewriter)

  useEffect(() => onEditor(editor), [editor, onEditor])

  const locked = props.locked ?? false
  useEffect(() => {
    if (editor.isEditable === locked) editor.setEditable(!locked, false)
  }, [editor, locked])

  useEffect(() => {
    if (asked) editor.commands.focus('end')
  }, [editor, asked])

  useEffect(() => {
    if (!sought) return
    const { pathname, search, hash } = location
    const applied = () =>
      void navigate(
        { pathname, search, hash },
        {
          replace: true,
          state: { ...arrival, find: undefined } satisfies Arrival
        }
      )
    if (!selectFound(editor, sought)) {
      applied()
      return
    }
    editor.view.focus()
    const frame = requestAnimationFrame(() => {
      centreCaret(editor)
      applied()
    })
    return () => cancelAnimationFrame(frame)
  }, [editor, sought])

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

  const toggle = (
    name: string,
    icon: string,
    pressed: boolean | undefined,
    onClick: () => void
  ) => (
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
  const aside = (name: SidePanel, label: string, icon: string) =>
    toggle(t(label), icon, props.panel === name, () => props.onPanel(name))
  const classes = ['writing', typewriter && 'typewriter', focus && 'focused']

  return (
    <>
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
            <span className="format-group">
              {aside('readability', 'readability.title', 'chart-column')}
              {aside('overused', 'overused.title', 'highlighter')}
              {aside('snapshots', 'snapshots.title', 'history')}
              {aside('sprint', 'sprint.title', 'timer')}
              {aside('bible', 'biblePanel.title', 'book-open')}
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
        <div className="writing-page" dir={direction} ref={sheet}>
          <EditorContent editor={editor} />
        </div>
        <footer className="writing-footer">
          <WritingNumbers text={{ words, characters }} />
          <PageCount editor={editor} />
          <SprintStatus />
          <SaveIndicator saveKey={key} />
        </footer>
      </section>
      {!focus && props.panel === 'readability' && (
        <ReadabilityPanel editor={editor} direction={direction} />
      )}
      {!focus && props.panel === 'overused' && <OverusedPanel editor={editor} />}
    </>
  )
}
