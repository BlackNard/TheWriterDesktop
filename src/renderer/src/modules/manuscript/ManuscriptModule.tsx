import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'
import { ErrorBanner } from '../../components/ErrorBanner'
import { errorKey } from '../../errors'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { BookView } from './BookView'
import { ChapterEditor } from './ChapterEditor'
import { FreeWriting } from './FreeWriting'
import { Outline } from './Outline'
import { ScenesView } from './ScenesView'

export function ManuscriptModule({ projectId, itemId }: { projectId: string; itemId?: string }) {
  const { t } = useTranslation()
  const load = useManuscriptStore((state) => state.load)
  const items = useManuscriptStore((state) =>
    state.projectId === projectId ? state.items : null
  )
  const failure = useManuscriptStore((state) => state.failure)
  const [loadFailure, setLoadFailure] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoadFailure(null)
    try {
      await load(projectId)
    } catch (error) {
      setLoadFailure(errorKey(error))
    }
  }, [load, projectId])

  useEffect(() => {
    void reload()
  }, [reload])

  if (loadFailure) {
    return (
      <ErrorBanner
        titleKey="manuscript.loadFailed"
        reasonKey={loadFailure}
        onRetry={() => void reload()}
      />
    )
  }

  if (!items) return <p role="status">{t('common.loading')}</p>

  const writable = items.filter((item) => item.typeKey === 'chapter')
  const index = writable.findIndex((item) => item.id === itemId)

  const page = itemId === 'book' || itemId === 'free' || itemId === 'scenes' ? itemId : undefined

  if (itemId && !page && index === -1) return <Navigate to={`/project/${projectId}/manuscript`} replace />

  return (
    <>
      {failure && (
        <p className="banner error" role="alert">
          {t('workspace.saveFailed')} {t(failure)}
        </p>
      )}
      {page === 'book' ? (
        <BookView projectId={projectId} chapters={writable} />
      ) : page === 'scenes' ? (
        <ScenesView projectId={projectId} items={items} />
      ) : page === 'free' ? (
        <FreeWriting projectId={projectId} items={items} />
      ) : itemId ? (
        <ChapterEditor
          key={itemId}
          item={writable[index]}
          previous={writable[index - 1]}
          next={writable[index + 1]}
        />
      ) : (
        <Outline projectId={projectId} items={items} />
      )}
    </>
  )
}
