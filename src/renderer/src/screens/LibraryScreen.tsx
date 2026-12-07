import { ImportNovel } from './library/ImportNovel'
import type { Novel } from '@shared/types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ErrorBanner } from '../components/ErrorBanner'
import { Frame } from '../components/Frame'
import { Icon } from '../components/Icon'
import { NewProjectDialog } from '../components/NewProjectDialog'
import { StartupWarnings } from '../components/StartupWarnings'
import { errorKey } from '../errors'
import { useLibraryStore } from '../state/libraryStore'
import { Dashboard } from './library/Dashboard'
import { CaptureLine, Inbox, useCaptureLine } from './library/Inbox'
import { NovelCard } from './library/NovelCard'
import { Resume } from './library/Resume'

export function LibraryScreen() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const overview = useLibraryStore((state) => state.overview)
  const load = useLibraryStore((state) => state.load)
  const remove = useLibraryStore((state) => state.remove)
  const [loadFailure, setLoadFailure] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [doomed, setDoomed] = useState<Novel | null>(null)
  const [refocus, setRefocus] = useState(false)
  const createButton = useRef<HTMLButtonElement>(null)
  const line = useCaptureLine()
  const loaded = overview !== null
  const novels = overview?.novels ?? []
  const empty = loaded && novels.length === 0

  const reload = useCallback(async () => {
    try {
      await load()
      setLoadFailure(null)
    } catch (error) {
      setLoadFailure(errorKey(error))
    }
  }, [load])

  useEffect(() => {
    const again = () => void reload()
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [reload])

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
    <div className="screen library">
      <h1 className="visually-hidden">{t('library.title')}</h1>
      <div className="desk-main">
        {overview && <Dashboard overview={overview} />}
        <StartupWarnings />
        {loadFailure && (
          <ErrorBanner
            titleKey="library.loadFailed"
            reasonKey={loadFailure}
            onRetry={() => void reload()}
          />
        )}
        {!loaded && !loadFailure && <p role="status">{t('common.loading')}</p>}
        <Resume novels={novels} />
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
            <ImportNovel onImported={reload} />
          </section>
        )}
        {overview && !empty && (
          <section className="novels">
            <header className="screen-header">
              <h2>{t('library.novels')}</h2>
              <span className="muted">{novels.length}</span>
              <ImportNovel onImported={reload} />
              <button
                type="button"
                className="primary"
                ref={createButton}
                onClick={() => setCreating(true)}
              >
                <Icon name="plus" size={16} />
                {t('library.newProject')}
              </button>
            </header>
            <ul className="cards">
              {novels.map((novel) => (
                <NovelCard
                  key={novel.id}
                  novel={novel}
                  today={overview.today}
                  onOpen={() => void navigate(`/project/${novel.id}`)}
                  onDelete={() => setDoomed(novel)}
                />
              ))}
            </ul>
          </section>
        )}
      </div>
      {overview && (
        <div className="desk-side">
          <CaptureLine line={line} />
          <Inbox novels={novels} typing={line.draft.id} />
        </div>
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
