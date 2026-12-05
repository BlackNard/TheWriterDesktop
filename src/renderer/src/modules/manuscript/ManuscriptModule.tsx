import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'
import { ErrorBanner } from '../../components/ErrorBanner'
import { BookView } from './BookView'
import { ChapterEditor } from './ChapterEditor'
import { FreeWriting } from './FreeWriting'
import { Outline } from './Outline'
import { useManuscript } from './useManuscript'

export function ManuscriptModule({ projectId, itemId }: { projectId: string; itemId?: string }) {
  const { t } = useTranslation()
  const { items, failure, loadFailure, reload } = useManuscript(projectId)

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

  const page = itemId === 'book' || itemId === 'free' ? itemId : undefined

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
      ) : page === 'free' ? (
        <FreeWriting projectId={projectId} items={items} />
      ) : itemId ? (
        <ChapterEditor
          key={itemId}
          item={writable[index]}
          number={index + 1}
          previous={writable[index - 1]}
          next={writable[index + 1]}
        />
      ) : (
        <Outline projectId={projectId} items={items} />
      )}
    </>
  )
}
