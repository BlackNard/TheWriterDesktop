import { chaptersOf } from '@shared/outline'
import type { DocNode, ManuscriptDocument, ManuscriptItem } from '@shared/types'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { getApi } from '../../api'
import { ErrorBanner } from '../../components/ErrorBanner'
import { useSingleFlight } from '../../components/useSingleFlight'
import { errorKey } from '../../errors'
import { flushSave } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useToasts } from '../../state/toasts'
import { loadBody } from './ChapterEditor'
import { readable } from './readable'
import { bodyKey } from './useTextEditor'
import { WritingSurface } from './WritingSurface'

type Loaded = { page: ManuscriptDocument; body: DocNode | null } | { failure: string } | null

export function FreeWriting({ projectId, items }: { projectId: string; items: ManuscriptItem[] }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const update = useManuscriptStore((state) => state.update)
  const makeChapter = useManuscriptStore((state) => state.makeChapter)
  const [loaded, setLoaded] = useState<Loaded>(null)
  const [failed, setFailed] = useState(false)
  const moving = useSingleFlight()
  const base = `/project/${projectId}/manuscript`

  const load = useCallback(async () => {
    setLoaded(null)
    try {
      const page = await getApi().manuscript.freePage(projectId)
      setLoaded({ page, body: await loadBody(page.id) })
    } catch (error) {
      setLoaded({ failure: errorKey(error) })
    }
  }, [projectId])

  useEffect(() => {
    void load()
  }, [load])

  if (!loaded || 'failure' in loaded) {
    return loaded ? (
      <ErrorBanner titleKey="editor.loadFailed" reasonKey={loaded.failure} onRetry={() => void load()} />
    ) : (
      <p role="status">{t('common.loading')}</p>
    )
  }

  const { page, body } = loaded

  async function move() {
    setFailed(false)
    const title = t('manuscript.defaultTitle.chapter', { number: chaptersOf(items).length + 1 })
    try {
      await flushSave(bodyKey(page.id))
      const id = await makeChapter(title)
      useToasts.getState().show(t('free.moved', { name: title }))
      void navigate(`${base}/${id}`)
    } catch (error) {
      if (errorKey(error) === 'error.validation') useToasts.getState().show(t('free.empty'))
      else setFailed(true)
    }
  }

  const header = (
    <>
      <header className="writing-header">
        <Link to={base} className="back-link">
          {t('editor.back')}
        </Link>
        <h1>{t('free.title')}</h1>
        <button type="button" disabled={moving.busy} onClick={() => void moving.run(move)}>
          {t('free.makeChapter')}
        </button>
      </header>
      <p className="muted">{t('free.hint')}</p>
      {failed && (
        <p className="banner error" role="alert">
          {t('free.failed')}
        </p>
      )}
    </>
  )

  if (!readable(body)) {
    return (
      <section className="writing">
        {header}
        <p className="banner error" role="alert">
          {t('editor.unreadable')}
        </p>
      </section>
    )
  }

  return (
    <WritingSurface
      item={{ ...page, title: t('free.title') }}
      body={body}
      header={header}
      locked={moving.busy}
      onDirection={async (direction) => {
        await update(page.id, { direction })
        setLoaded((now) =>
          now && 'page' in now ? { ...now, page: { ...now.page, direction } } : now
        )
      }}
    />
  )
}
