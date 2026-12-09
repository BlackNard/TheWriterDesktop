import type { BibleType } from '@shared/types'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'
import { ErrorBanner } from '../../components/ErrorBanner'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { moduleLabel } from '../label'
import { BibleGraphView } from './BibleGraphView'
import { ListPage } from './ListPage'
import { ProfilePage } from './ProfilePage'
import { useBible } from './useBible'

export function BibleModule({ projectId, itemId }: { projectId: string; itemId?: string }) {
  const { t } = useTranslation()
  const { entries, loadFailure, reload } = useBible(projectId)
  const [chosen, setChosen] = useState<BibleType>('character')
  const [imports, setImports] = useState(0)
  const selectedType = entries?.find((candidate) => candidate.id === itemId)?.typeKey
  useEffect(() => {
    if (selectedType) setChosen(selectedType)
  }, [selectedType, itemId])
  const entry = useWorkspaceStore((state) =>
    state.projectId === projectId
      ? state.layout?.modules.find((candidate) => candidate.moduleId === 'bible')
      : undefined
  )

  if (loadFailure) {
    return (
      <ErrorBanner titleKey="bible.loadFailed" reasonKey={loadFailure} onRetry={() => void reload()} />
    )
  }
  if (!entries) return <p role="status">{t('common.loading')}</p>

  const view = itemId === 'map' || itemId === 'graph' ? itemId : null
  const selected = entries.find((candidate) => candidate.id === itemId)
  if (itemId && !selected && !view) return <Navigate to={`/project/${projectId}/bible`} replace />

  const title = <bdi>{entry ? moduleLabel(entry, t) : t('module.bible.title')}</bdi>

  return (
    <section className="module bible web-scope bw-root">
      {view ? (
        <div className="bw-page">
          <BibleGraphView projectId={projectId} mode={view} entries={entries} />
        </div>
      ) : selected ? (
        <ProfilePage key={selected.id} entry={selected} entries={entries} />
      ) : (
        <ListPage
          key={imports}
          projectId={projectId}
          title={title}
          entries={entries}
          kind={chosen}
          onKind={setChosen}
          onImported={() => {
            setImports((count) => count + 1)
            void reload()
          }}
        />
      )}
    </section>
  )
}
