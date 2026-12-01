import type { Project } from '@shared/types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ErrorBanner } from '../components/ErrorBanner'
import { Frame } from '../components/Frame'
import { Icon } from '../components/Icon'
import { NewProjectDialog } from '../components/NewProjectDialog'
import { ProjectCard } from '../components/ProjectCard'
import { StartupWarnings } from '../components/StartupWarnings'
import { errorKey } from '../errors'
import { useProjectsStore } from '../state/projectsStore'

export function LibraryScreen() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const projects = useProjectsStore((state) => state.projects)
  const loaded = useProjectsStore((state) => state.loaded)
  const load = useProjectsStore((state) => state.load)
  const remove = useProjectsStore((state) => state.remove)
  const [loadFailure, setLoadFailure] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [doomed, setDoomed] = useState<Project | null>(null)
  const [refocus, setRefocus] = useState(false)
  const createButton = useRef<HTMLButtonElement>(null)
  const empty = loaded && projects.length === 0

  const reload = useCallback(async () => {
    try {
      await load()
      setLoadFailure(null)
    } catch (error) {
      setLoadFailure(errorKey(error))
    }
  }, [load])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (!refocus) return
    createButton.current?.focus()
    setRefocus(false)
  }, [refocus])

  async function confirmDelete(id: string) {
    await remove(id)
    setDoomed(null)
    setRefocus(true)
  }

  return (
    <Frame
      crumbs={[]}
      menu={(close) => (
        <nav aria-label={t('frame.menu')}>
          <ul className="nav-list">
            <li>
              <Link className="nav-link" to="/settings" onClick={close}>
                <Icon name="settings" size={18} />
                {t('settings.title')}
              </Link>
            </li>
          </ul>
        </nav>
      )}
    >
    <div className="screen">
      <header className="screen-header">
        <h1>{t('library.title')}</h1>
        <div className="toolbar">
          {loaded && !empty && (
            <button
              type="button"
              className="primary"
              ref={createButton}
              onClick={() => setCreating(true)}
            >
              <Icon name="plus" size={16} />
              {t('library.newProject')}
            </button>
          )}
        </div>
      </header>
      <StartupWarnings />
      {loadFailure && (
        <ErrorBanner
          titleKey="library.loadFailed"
          reasonKey={loadFailure}
          onRetry={() => void reload()}
        />
      )}
      {!loaded && !loadFailure && <p role="status">{t('common.loading')}</p>}
      {empty && (
        <section className="empty">
          <h2>{t('library.emptyTitle')}</h2>
          <p className="muted">{t('library.emptyHint')}</p>
          <button
            type="button"
            className="primary"
            ref={createButton}
            onClick={() => setCreating(true)}
          >
            <Icon name="plus" size={16} />
            {t('library.createFirst')}
          </button>
        </section>
      )}
      {projects.length > 0 && (
        <ul className="cards">
          {projects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              onOpen={() => void navigate(`/project/${project.id}`)}
              onDelete={() => setDoomed(project)}
            />
          ))}
        </ul>
      )}
      {creating && (
        <NewProjectDialog
          onCreated={(project) => void navigate(`/project/${project.id}`)}
          onCancel={() => setCreating(false)}
        />
      )}
      {doomed && (
        <ConfirmDialog
          title={t('deleteProject.heading')}
          confirmLabel={t('deleteProject.confirm')}
          onConfirm={() => confirmDelete(doomed.id)}
          onCancel={() => setDoomed(null)}
        >
          <p>
            <strong>
              <bdi>{doomed.title}</bdi>
            </strong>
          </p>
          <p>{t('deleteProject.warning')}</p>
        </ConfirmDialog>
      )}
    </div>
    </Frame>
  )
}
