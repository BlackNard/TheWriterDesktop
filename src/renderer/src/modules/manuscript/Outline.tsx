import { chaptersOf, stepPlace, wordsWithin, type Place } from '@shared/outline'
import type { ManuscriptItem } from '@shared/types'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DetailsPanel } from './DetailsPanel'
import { Nodes, type View } from './Node'
import { SearchPanel } from './SearchPanel'
import { TasksPanel } from './TasksPanel'
import { useDrag } from './useDrag'
import { Icon } from '../../components/Icon'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useOutlineStore, type OutlinePanel } from '../../state/outlineStore'

const VIEW_KEY = 'manuscript.view'
const VIEWS: { id: View; icon: string }[] = [
  { id: 'list', icon: 'list' },
  { id: 'cards', icon: 'layout-grid' }
]
const PANELS: { id: OutlinePanel; icon: string; label: string }[] = [
  { id: 'search', icon: 'search', label: 'search.title' },
  { id: 'tasks', icon: 'list-todo', label: 'tasks.title' }
]
const ignore = () => undefined

function storedView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'cards' ? 'cards' : 'list'
  } catch {
    return 'list'
  }
}

function rememberView(view: View): void {
  try {
    localStorage.setItem(VIEW_KEY, view)
  } catch {
    return
  }
}

export function Outline({ projectId, items }: { projectId: string; items: ManuscriptItem[] }) {
  const { t, i18n } = useTranslation()
  const create = useManuscriptStore((state) => state.create)
  const move = useManuscriptStore((state) => state.move)
  const [view, setView] = useState<View>(storedView)
  const [selection, setSelection] = useState<{ id: string; fresh: boolean } | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const panel = useOutlineStore((state) => state.panels[projectId] ?? null)
  const showPanel = useOutlineStore((state) => state.showPanel)
  const [refocus, setRefocus] = useState<{ id: string } | null>(null)
  const tree = useRef<HTMLUListElement>(null)
  const newChapter = useRef<HTMLButtonElement>(null)
  const selected = items.find((item) => item.id === selection?.id)

  useEffect(() => {
    if (!refocus) return
    const selector = `[data-node="${refocus.id}"] .node-title`
    const row = tree.current?.querySelector<HTMLElement>(selector)
    ;(row ?? newChapter.current)?.focus()
  }, [refocus])

  function select(id: string, fresh: boolean) {
    showPanel(projectId, null)
    setSelection({ id, fresh })
  }

  async function moveTo(id: string, place: Place) {
    await move(id, place)
    const now = useManuscriptStore.getState().items ?? []
    const moved = now.find((item) => item.id === id)
    if (!moved) return
    const chapters = chaptersOf(now)
    setAnnouncement(
      t('manuscript.moved', {
        name: moved.title,
        position: chapters.findIndex((chapter) => chapter.id === id) + 1,
        total: chapters.length
      })
    )
  }

  const drag = useDrag(items, view, (id, place) => void moveTo(id, place).catch(ignore))

  async function addChapter() {
    const number = chaptersOf(items).length + 1
    const title = t('manuscript.defaultTitle.chapter', { number })
    const id = await create({ typeKey: 'chapter', parentId: null, title })
    select(id, true)
  }

  const total = wordsWithin(items, null).toLocaleString(i18n.language)

  return (
    <div className="manuscript">
      <section className="module">
        <header className="screen-header">
          <h1>{t('module.manuscript.title')}</h1>
          <div className="toolbar">
            <span className="muted">{t('manuscript.words', { number: total })}</span>
            <div className="view-switch" role="radiogroup" aria-label={t('manuscript.view')}>
              {VIEWS.map(({ id, icon }) => (
                <label key={id} title={t(`manuscript.${id}`)}>
                  <input
                    type="radio"
                    name="manuscript-view"
                    className="visually-hidden"
                    checked={view === id}
                    onChange={() => {
                      setView(id)
                      rememberView(id)
                    }}
                  />
                  <Icon name={icon} size={16} />
                  <span className="visually-hidden">{t(`manuscript.${id}`)}</span>
                </label>
              ))}
            </div>
            {PANELS.map(({ id, icon, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={panel === id}
                onClick={() => {
                  setSelection(null)
                  showPanel(projectId, panel === id ? null : id)
                }}
              >
                <Icon name={icon} size={16} />
                {t(label)}
              </button>
            ))}
            <Link to={`/project/${projectId}/manuscript/book`} className="button-link">
              {t('book.open')}
            </Link>
            <Link to={`/project/${projectId}/manuscript/free`} className="button-link">
              {t('free.open')}
            </Link>
            <button
              ref={newChapter}
              type="button"
              className="primary"
              onClick={() => void addChapter().catch(ignore)}
            >
              {t('manuscript.newChapter')}
            </button>
          </div>
        </header>
        {chaptersOf(items).length === 0 && <p className="muted">{t('manuscript.empty')}</p>}
        <ul ref={tree} className={`outline outline-${view}`} aria-label={t('manuscript.outline')}>
          <Nodes
            actions={{
              items,
              view,
              selectedId: selected?.id ?? null,
              mark: drag.mark,
              select: (id) => select(id, false),
              step: (id, step) => {
                const place = stepPlace(items, id, step)
                if (!place) return
                void moveTo(id, place).then(() => setRefocus({ id }), ignore)
              },
              dragStart: drag.dragStart,
              dragOver: drag.dragOver,
              drop: drag.drop,
              dragEnd: drag.dragEnd
            }}
          />
        </ul>
        <p role="status" className="visually-hidden">
          {announcement}
        </p>
      </section>
      {panel === 'search' && <SearchPanel projectId={projectId} items={items} />}
      {panel === 'tasks' && <TasksPanel projectId={projectId} />}
      {selected && (
        <DetailsPanel
          key={selected.id}
          item={selected}
          items={items}
          focusTitle={selection?.fresh ?? false}
          onMove={(id, place) => void moveTo(id, place).catch(ignore)}
          onClose={() => {
            setSelection(null)
            setRefocus({ id: selected.id })
          }}
        />
      )}
    </div>
  )
}
