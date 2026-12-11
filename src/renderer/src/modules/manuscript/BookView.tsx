import type { DocNode, ManuscriptItem } from '@shared/types'
import type { Editor } from '@tiptap/core'
import { EditorContent } from '@tiptap/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Icon } from '../../components/Icon'
import { errorKey } from '../../errors'
import { retrySaves } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useSprintStore } from '../../state/sprintStore'
import { useWritingModes } from '../../state/writingModes'
import { loadBody } from './ChapterEditor'
import { ChapterNumber } from './ChapterNumber'
import { DirectionSwitch } from './DirectionSwitch'
import { FormatToolbar } from './FormatToolbar'
import { PageCount } from './pages/PageCount'
import { usePages } from './pages/usePages'
import { readable } from './readable'
import { SaveIndicator } from './SaveIndicator'
import { SprintStatus } from './SprintStatus'
import { useTextEditor } from './useTextEditor'
import { WritingNumbers } from './WritingNumbers'

type Loaded = { body: DocNode | null } | { failure: string } | null

interface Active {
  id: string
  editor: Editor
}

function Text(props: {
  item: ManuscriptItem
  body: DocNode | null
  onActive(active: Active): void
  onReady(active: Active): void
}) {
  const { t } = useTranslation()
  const { id, title, direction } = props.item
  const { controller, sheet } = usePages(props.item.projectId, direction, title)
  const { editor, key, tooLarge } = useTextEditor(id, title, props.body, controller)
  const { onActive, onReady } = props

  useEffect(() => {
    const activate = () => onActive({ id, editor })
    editor.on('focus', activate)
    onReady({ id, editor })
    return () => {
      editor.off('focus', activate)
    }
  }, [editor, id, onActive, onReady])

  return (
    <>
      {tooLarge && (
        <p className="banner error" role="alert">
          {t('editor.tooLarge')}
        </p>
      )}
      <div className="writing-page" dir={direction} ref={sheet}>
        <EditorContent editor={editor} />
      </div>
      <PageCount editor={editor} />
      <SaveIndicator saveKey={key} quiet />
    </>
  )
}

function BookChapter(props: {
  item: ManuscriptItem
  number: number
  onActive(active: Active): void
  onReady(active: Active): void
}) {
  const { t } = useTranslation()
  const { id, projectId, title } = props.item
  const [loaded, setLoaded] = useState<Loaded>(null)

  const load = useCallback(async () => {
    setLoaded(null)
    try {
      setLoaded({ body: await loadBody(id) })
    } catch (error) {
      setLoaded({ failure: errorKey(error) })
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  const opens = useMemo(
    () => loaded !== null && 'body' in loaded && readable(loaded.body),
    [loaded]
  )

  return (
    <article className="book-chapter">
      <ChapterNumber number={props.number} />
      <h2 dir="auto">
        <Link to={`/project/${projectId}/manuscript/${id}`}>{title}</Link>
      </h2>
      {!loaded && <p role="status">{t('common.loading')}</p>}
      {loaded && 'failure' in loaded && (
        <ErrorBanner
          titleKey="editor.loadFailed"
          reasonKey={loaded.failure}
          onRetry={() => void load()}
        />
      )}
      {loaded && 'body' in loaded && !opens && (
        <p className="banner error" role="alert">
          {t('editor.unreadable')}
        </p>
      )}
      {loaded && 'body' in loaded && opens && (
        <Text
          item={props.item}
          body={loaded.body}
          onActive={props.onActive}
          onReady={props.onReady}
        />
      )}
    </article>
  )
}

export function BookView({
  projectId,
  chapters
}: {
  projectId: string
  chapters: ManuscriptItem[]
}) {
  const { t, i18n } = useTranslation()
  const update = useManuscriptStore((state) => state.update)
  const { focus, setFocus } = useWritingModes()
  const [active, setActive] = useState<Active | null>(null)
  const sprinting = useSprintStore((state) => state.sprint !== null)
  const current = chapters.find((chapter) => chapter.id === active?.id)
  const offer = useCallback((ready: Active) => {
    setActive((now) => (now && !now.editor.isDestroyed ? now : ready))
  }, [])
  const words = chapters.reduce((total, chapter) => total + chapter.wordCount, 0)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return
      if (event.key === 'Escape') {
        if (!document.querySelector('[role="dialog"]')) setFocus(false)
        return
      }
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.code === 'KeyS') {
        event.preventDefault()
        void retrySaves()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [setFocus])

  useEffect(() => () => setFocus(false), [setFocus])

  return (
    <section className={focus ? 'writing book focused' : 'writing book'}>
      {!focus && (
        <header className="writing-header">
          <Link to={`/project/${projectId}/manuscript`} className="back-link">
            {t('editor.back')}
          </Link>
          <h1>{t('book.title')}</h1>
          <span className="muted">
            {t('manuscript.words', {
              number: words.toLocaleString(i18n.language)
            })}
          </span>
          <WritingNumbers />
          <button type="button" onClick={() => setFocus(true)}>
            <Icon name="focus" size={16} />
            {t('editor.focusMode')}
          </button>
        </header>
      )}
      {focus && (
        <button type="button" className="leave-focus" onClick={() => setFocus(false)}>
          {t('editor.leaveFocusMode')}
        </button>
      )}
      {!focus && active && current && !active.editor.isDestroyed && (
        <div className="writing-tools">
          <div className="writing-bar">
            <FormatToolbar key={active.id} editor={active.editor} direction={current.direction} />
            <DirectionSwitch
              value={current.direction}
              onChange={(direction) =>
                void update(current.id, { direction }).catch(() => undefined)
              }
            />
          </div>
        </div>
      )}
      {chapters.length === 0 && <p className="muted">{t('manuscript.empty')}</p>}
      {chapters.map((chapter, index) => (
        <BookChapter
          key={chapter.id}
          item={chapter}
          number={index + 1}
          onActive={setActive}
          onReady={offer}
        />
      ))}
      {sprinting && (
        <footer className="writing-footer">
          <SprintStatus />
        </footer>
      )}
    </section>
  )
}
