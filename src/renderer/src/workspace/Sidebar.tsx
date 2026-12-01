import { getModule } from '@shared/modules'
import type { ModuleEntry, WorkspaceLayout } from '@shared/types'
import { visibleModules } from '@shared/workspace'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router'
import { Icon } from '../components/Icon'
import { moduleLabel } from '../modules/label'

function sections(layout: WorkspaceLayout): [string | null, ModuleEntry[]][] {
  const grouped = new Map<string | null, ModuleEntry[]>()
  for (const entry of visibleModules(layout)) {
    grouped.set(entry.groupId, [...(grouped.get(entry.groupId) ?? []), entry])
  }
  return [...grouped]
}

function Section(props: {
  projectId: string
  heading?: string
  entries: ModuleEntry[]
  onNavigate?: () => void
}) {
  const { t } = useTranslation()
  const headingId = useId()
  return (
    <div className="nav-section">
      {props.heading !== undefined && (
        <h2 id={headingId} className="nav-heading">
          <bdi>{props.heading}</bdi>
        </h2>
      )}
      <ul
        className="nav-list"
        aria-labelledby={props.heading !== undefined ? headingId : undefined}
      >
        {props.entries.map((entry) => (
          <li key={entry.moduleId}>
            <NavLink
              className="nav-link"
              to={`/project/${props.projectId}/${entry.moduleId}`}
              onClick={props.onNavigate}
            >
              <Icon name={getModule(entry.moduleId).icon} size={18} />
              <bdi>{moduleLabel(entry, t)}</bdi>
            </NavLink>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Sidebar(props: {
  projectId: string
  layout: WorkspaceLayout
  onNavigate?: () => void
}) {
  const { t } = useTranslation()
  return (
    <nav aria-label={t('workspace.modules')}>
      {sections(props.layout).map(([groupId, entries]) => (
        <Section
          key={groupId ?? ''}
          projectId={props.projectId}
          heading={props.layout.groups.find((group) => group.id === groupId)?.label}
          entries={entries}
          onNavigate={props.onNavigate}
        />
      ))}
    </nav>
  )
}
