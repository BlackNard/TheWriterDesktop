import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { IdeaList, useIdeas } from '../../ideas/IdeaList'
import { useCommands } from '../../state/commandStore'
import { useWorkspaceStore } from '../../state/workspaceStore'
import { moduleLabel } from '../label'

export function IdeasModule({ projectId }: { projectId: string }) {
  const { t } = useTranslation()
  const source = useIdeas()
  const capture = useCommands((state) => state.capture)
  const entry = useWorkspaceStore((state) =>
    state.projectId === projectId
      ? state.layout?.modules.find((candidate) => candidate.moduleId === 'ideas')
      : undefined
  )

  return (
    <section className="module ideas">
      <header className="screen-header">
        <h1>
          <bdi>{entry ? moduleLabel(entry, t) : t('module.ideas.title')}</bdi>
        </h1>
        <button type="button" className="primary" onClick={() => capture()}>
          <Icon name="plus" size={16} />
          {t('inbox.new')}
        </button>
      </header>
      <IdeaList
        source={source}
        shown={(idea) => idea.projectId === projectId}
        empty={t('inbox.novelEmpty')}
      />
    </section>
  )
}
