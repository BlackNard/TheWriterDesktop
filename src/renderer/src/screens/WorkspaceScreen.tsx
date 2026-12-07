import { visibleModules } from '@shared/workspace'
import type { WorkspaceLayout } from '@shared/types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useParams } from 'react-router'
import { getApi } from '../api'
import { ErrorBanner } from '../components/ErrorBanner'
import { Frame, type Crumb } from '../components/Frame'
import { Icon } from '../components/Icon'
import { errorKey } from '../errors'
import { moduleLabel } from '../modules/label'
import { MODULE_COMPONENTS } from '../modules/registry'
import { useWorkspaceStore } from '../state/workspaceStore'
import { useWritingModes } from '../state/writingModes'
import { CustomizePanel } from '../workspace/CustomizePanel'
import { Sidebar } from '../workspace/Sidebar'
import { TemplatesPanel } from '../workspace/TemplatesPanel'

type Panel = 'customize' | 'templates'

const PANELS: { id: Panel; icon: string }[] = [
  { id: 'customize', icon: 'sliders-horizontal' },
  { id: 'templates', icon: 'layout-template' }
]

function WorkspaceMenu(props: { projectId: string; layout: WorkspaceLayout; close(): void }) {
  const { t } = useTranslation()
  const [panel, setPanel] = useState<Panel | null>(null)
  return (
    <>
      <Sidebar projectId={props.projectId} layout={props.layout} onNavigate={props.close} />
      <div className="menu-tools">
        {PANELS.map(({ id, icon }) => (
          <button
            key={id}
            type="button"
            aria-expanded={panel === id}
            onClick={() => setPanel(panel === id ? null : id)}
          >
            <Icon name={icon} size={16} />
            {t(`workspace.${id}`)}
          </button>
        ))}
      </div>
      {panel === 'customize' && <CustomizePanel layout={props.layout} />}
      {panel === 'templates' && <TemplatesPanel />}
      <Link className="nav-link" to="/settings" onClick={props.close}>
        <Icon name="settings" size={18} />
        {t('settings.title')}
      </Link>
    </>
  )
}

function useProjectTitle(projectId: string): string | null {
  const [title, setTitle] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    getApi()
      .projects.get(projectId)
      .then(
        (project) => current && setTitle(project.title),
        () => undefined
      )
    return () => {
      current = false
    }
  }, [projectId])
  return title
}

function Workspace(props: { projectId: string; moduleId: string | undefined; itemId: string | undefined }) {
  const { t } = useTranslation()
  const { projectId } = props
  const load = useWorkspaceStore((state) => state.load)
  const layout = useWorkspaceStore((state) =>
    state.projectId === projectId ? state.layout : null
  )
  const failure = useWorkspaceStore((state) => state.failure)
  const focused = useWritingModes((state) => state.focus)
  const [loadFailure, setLoadFailure] = useState<string | null>(null)
  const title = useProjectTitle(projectId)
  const mounted = useRef(false)

  const reload = useCallback(async () => {
    try {
      await load(projectId)
      if (mounted.current) setLoadFailure(null)
    } catch (error) {
      if (!mounted.current) return
      setLoadFailure(errorKey(error))
    }
  }, [load, projectId])

  useEffect(() => {
    mounted.current = true
    void reload()
    return () => {
      mounted.current = false
    }
  }, [reload])

  if (loadFailure === 'error.not_found') return <Navigate to="/" replace />

  const library: Crumb = { label: t('library.title'), to: '/' }
  const trail: Crumb[] = title
    ? [library, { label: title, to: `/project/${projectId}` }]
    : [library]

  if (loadFailure || !layout) {
    return (
      <Frame crumbs={trail} menu={() => null}>
        <div className="screen">
          {loadFailure ? (
            <ErrorBanner
              titleKey="workspace.loadFailed"
              reasonKey={loadFailure}
              onRetry={() => void reload()}
            />
          ) : (
            <p role="status">{t('common.loading')}</p>
          )}
        </div>
      </Frame>
    )
  }

  const visible = visibleModules(layout)
  const active = visible.find((entry) => entry.moduleId === props.moduleId)
  const Active = active && MODULE_COMPONENTS[active.moduleId]
  const crumbs = active ? [...trail, { label: moduleLabel(active, t) }] : trail

  return (
    <Frame
      crumbs={crumbs}
      hideChrome={focused}
      bodyClassName="workspace-main"
      menu={(close) => <WorkspaceMenu projectId={projectId} layout={layout} close={close} />}
    >
      {failure && (
        <p className="banner error" role="alert">
          {t('workspace.saveFailed')} {t(failure)}
        </p>
      )}
      {!active && visible.length > 0 && (
        <Navigate to={`/project/${projectId}/${visible[0].moduleId}`} replace />
      )}
      {Active && <Active projectId={projectId} itemId={props.itemId} />}
      {visible.length === 0 && (
        <section className="empty">
          <h1>{t('workspace.emptyTitle')}</h1>
          <p className="muted">{t('workspace.emptyHint')}</p>
        </section>
      )}
    </Frame>
  )
}

export function WorkspaceScreen() {
  const { projectId = '', moduleId, itemId } = useParams()
  return <Workspace key={projectId} projectId={projectId} moduleId={moduleId} itemId={itemId} />
}
