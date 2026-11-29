import { visibleModules } from '@shared/workspace'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useParams } from 'react-router'
import { ErrorBanner } from '../components/ErrorBanner'
import { Icon } from '../components/Icon'
import { errorKey } from '../errors'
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

function Workspace(props: {
  projectId: string
  moduleId: string | undefined
  itemId: string | undefined
}) {
  const { t } = useTranslation()
  const { projectId } = props
  const load = useWorkspaceStore((state) => state.load)
  const layout = useWorkspaceStore((state) =>
    state.projectId === projectId ? state.layout : null
  )
  const failure = useWorkspaceStore((state) => state.failure)
  const [loadFailure, setLoadFailure] = useState<string | null>(null)
  const [panel, setPanel] = useState<Panel | null>(null)
  const mounted = useRef(false)
  const focused = useWritingModes((state) => state.focus)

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

  const backLink = (
    <Link to="/" className="back-link">
      {t('nav.backToLibrary')}
    </Link>
  )

  if (loadFailure === 'error.not_found') return <Navigate to="/" replace />

  if (loadFailure || !layout) {
    return (
      <main className="screen">
        {loadFailure ? (
          <ErrorBanner
            titleKey="workspace.loadFailed"
            reasonKey={loadFailure}
            onRetry={() => void reload()}
          />
        ) : (
          <p role="status">{t('common.loading')}</p>
        )}
        {backLink}
      </main>
    )
  }

  const visible = visibleModules(layout)
  const active = visible.find((entry) => entry.moduleId === props.moduleId)
  const Active = active && MODULE_COMPONENTS[active.moduleId]

  return (
    <div className="workspace">
      <aside className="sidebar" hidden={focused}>
        {backLink}
        <Sidebar projectId={projectId} layout={layout} />
        <div className="sidebar-tools">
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
      </aside>
      <main className="workspace-main">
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
      </main>
      {panel && !focused && (
        <div className="workspace-panel">
          {panel === 'customize' ? <CustomizePanel layout={layout} /> : <TemplatesPanel />}
        </div>
      )}
    </div>
  )
}

export function WorkspaceScreen() {
  const { projectId = '', moduleId, itemId } = useParams()
  return (
    <Workspace key={projectId} projectId={projectId} moduleId={moduleId} itemId={itemId} />
  )
}
