import { getModule } from '@shared/modules'
import type { ModuleId } from '@shared/types'
import { useTranslation } from 'react-i18next'
import { useWorkspaceStore } from '../state/workspaceStore'
import { moduleLabel } from './label'

export function ModulePlaceholder(props: { projectId: string; moduleId: ModuleId }) {
  const { t } = useTranslation()
  const entry = useWorkspaceStore((state) =>
    state.projectId === props.projectId
      ? state.layout?.modules.find((candidate) => candidate.moduleId === props.moduleId)
      : undefined
  )
  return (
    <section className="module">
      <h1>
        <bdi>{entry ? moduleLabel(entry, t) : t(getModule(props.moduleId).titleKey)}</bdi>
      </h1>
      <p className="muted">{t('workspace.comingSoon')}</p>
    </section>
  )
}
