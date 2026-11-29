import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorBanner } from '../../components/ErrorBanner'
import { errorKey } from '../../errors'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { Outline } from './Outline'

export function ManuscriptModule({ projectId }: { projectId: string; itemId?: string }) {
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

  return (
    <>
      {failure && (
        <p className="banner error" role="alert">
          {t('workspace.saveFailed')} {t(failure)}
        </p>
      )}
      <Outline items={items} />
    </>
  )
}
