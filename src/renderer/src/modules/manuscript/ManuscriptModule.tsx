import { holdsText } from '@shared/manuscript'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'
import { ErrorBanner } from '../../components/ErrorBanner'
import { errorKey } from '../../errors'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { ChapterEditor } from './ChapterEditor'
import { Outline } from './Outline'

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

  const writable = items.filter((item) => holdsText(item.typeKey))
  const index = writable.findIndex((item) => item.id === itemId)

  if (itemId && index === -1) return <Navigate to={`/project/${projectId}/manuscript`} replace />

  return (
    <>
      {failure && (
        <p className="banner error" role="alert">
          {t('workspace.saveFailed')} {t(failure)}
        </p>
      )}
      {itemId ? (
        <ChapterEditor
          key={itemId}
          item={writable[index]}
          previous={writable[index - 1]}
          next={writable[index + 1]}
        />
      ) : (
        <Outline items={items} />
      )}
    </>
  )
}
