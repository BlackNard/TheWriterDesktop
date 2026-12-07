import type { BibleType } from '@shared/types'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'
import { ErrorBanner } from '../../components/ErrorBanner'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { moduleLabel } from '../label'
import { BibleGraphView } from './BibleGraphView'
import { EntryList } from './EntryList'
import { ProfileBody } from './ProfileBody'
import { ProfileHeader } from './ProfileHeader'
import { useBible } from './useBible'
import { VaultImport } from './VaultImport'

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

  return (
    <section className="module bible">
      <header className="screen-header">
        <h1>
          <bdi>{entry ? moduleLabel(entry, t) : t('module.bible.title')}</bdi>
        </h1>
        <VaultImport projectId={projectId} entries={entries} onDone={() => {
            setImports((count) => count + 1)
            void reload()
          }} />
      </header>
      <div className="bible-layout">
        <EntryList
          projectId={projectId}
          entries={entries}
          selectedId={selected?.id}
          kind={chosen}
          onKind={setChosen}
        />
        <div className="bible-profile">
          {view ? (
            <BibleGraphView projectId={projectId} mode={view} entries={entries} />
          ) : selected ? (
            <>
              <ProfileHeader key={selected.id} entry={selected} entries={entries} />
              <ProfileBody key={`body-${selected.id}-${imports}`} entry={selected} />
            </>
          ) : (
            <p className="muted">{t('bible.choose')}</p>
          )}
        </div>
      </div>
    </section>
  )
}
