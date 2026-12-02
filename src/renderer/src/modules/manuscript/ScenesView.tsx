import { READINESS } from '@shared/manuscript'
import { chaptersOf, type Place } from '@shared/outline'
import type { ManuscriptItem, SceneReadiness } from '@shared/types'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { Icon } from '../../components/Icon'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { matches, sceneText } from './sceneNotes'
import { SceneSheet, UNPLACED } from './SceneSheet'
import { placeAtEnd, useSceneDrag } from './useSceneDrag'
import { scenesIn, useSceneList } from './useSceneList'

const ignore = () => undefined

interface Shelf {
  key: string
  parentId: string | null
  name: string
}

export function ScenesView({ projectId, items }: { projectId: string; items: ManuscriptItem[] }) {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const move = useManuscriptStore((state) => state.move)
  const [query, setQuery] = useState('')
  const [readiness, setReadiness] = useState<SceneReadiness | ''>('')
  const chapters = chaptersOf(items)
  const shelves: Shelf[] = [
    ...chapters.map((chapter) => ({ key: chapter.id, parentId: chapter.id, name: chapter.title })),
    { key: UNPLACED, parentId: null, name: t('scenes.unplaced') }
  ]
  const asked = params.get('chapter')
  const index = Math.max(0, shelves.findIndex((shelf) => shelf.key === asked))
  const shown = shelves[index]
  const list = useSceneList(shown.parentId)
  const base = `/project/${projectId}/manuscript`
  const to = (key: string) => `${base}/scenes?chapter=${key}`

  const send = (id: string, place: Place) => void move(id, place).catch(ignore)
  const drag = useSceneDrag(items, send)
  const searching = query.trim() !== '' || readiness !== ''

  const found = searching
    ? shelves.flatMap((shelf) =>
        scenesIn(items, shelf.parentId)
          .map((scene, position) => ({ scene, shelf, number: position + 1 }))
          .filter(({ scene }) => !readiness || scene.readiness === readiness)
          .filter(({ scene }) => !query.trim() || matches(scene, query))
      )
    : []

  function leaveSearch() {
    setQuery('')
    setReadiness('')
  }

  function arrow(target: Shelf | undefined, label: string, icon: string) {
    return (
      target && (
        <Link to={to(target.key)} className="icon-link" aria-label={label} title={label}>
          <Icon name={icon} size={16} />
        </Link>
      )
    )
  }

  return (
    <section className="scene-view">
      <header className="writing-header">
        <Link to={base} className="back-link">
          {t('editor.back')}
        </Link>
        <h1>{t('scenes.view')}</h1>
        <input
          type="search"
          dir="auto"
          aria-label={t('scenes.search')}
          placeholder={t('scenes.search')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          aria-label={t('scenes.filter')}
          value={readiness}
          onChange={(event) => setReadiness(event.target.value as SceneReadiness | '')}
        >
          <option value="">{t('scenes.anyStatus')}</option>
          {READINESS.map((value) => (
            <option key={value} value={value}>
              {t(`scenes.readiness.${value}`)}
            </option>
          ))}
        </select>
      </header>
      <div className="scene-view-body">
        <nav className="scene-rail" aria-label={t('scenes.rail')}>
          <ul>
            {shelves.map((shelf, position) => {
              const count = scenesIn(items, shelf.parentId).length
              return (
                <li key={shelf.key}>
                  <Link
                    to={to(shelf.key)}
                    draggable={false}
                    aria-current={!searching && shelf === shown ? 'page' : undefined}
                    aria-label={t('scenes.railEntry', { name: shelf.name, count })}
                    data-unplaced={shelf.parentId === null || undefined}
                    data-drop={drag.mark?.id === shelf.key ? drag.mark.zone : undefined}
                    onClick={leaveSearch}
                    onDragOver={(event) => drag.overList(event, shelf.key, shelf.parentId)}
                    onDrop={(event) => drag.dropOnList(event, shelf.key, shelf.parentId)}
                  >
                    <span className="muted">{shelf.parentId === null ? '' : position + 1}</span>
                    <bdi>{shelf.name}</bdi>
                    <span className="muted">{count}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
        {searching ? (
          <div className="scene-main">
            {found.length === 0 && <p className="muted">{t('scenes.noResults')}</p>}
            <ul className="scene-results" aria-label={t('scenes.results')}>
              {found.map(({ scene, shelf, number }) => (
                <li key={scene.id}>
                  <Link
                    to={`${to(shelf.key)}&scene=${scene.id}`}
                    data-colour={scene.colour}
                    onClick={leaveSearch}
                  >
                    <span className="muted">{t('scenes.result', { place: shelf.name, number })}</span>
                    <bdi>
                      {sceneText(scene, 'heading') || sceneText(scene, 'synopsis').split('\n')[0]}
                    </bdi>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="scene-main">
            <div className="scene-main-header">
              {arrow(shelves[index - 1], t('scenes.previousChapter'), 'chevron-up')}
              {arrow(
                shown.parentId === null ? undefined : chapters[index + 1] && shelves[index + 1],
                t('scenes.nextChapter'),
                'chevron-down'
              )}
              <h2 dir="auto">{shown.name}</h2>
              {shown.parentId !== null && (
                <Link to={`${base}/${shown.key}`} className="button-link">
                  {t('scenes.openChapter')}
                </Link>
              )}
            </div>
            {list.scenes.length === 0 && (
              <p className="muted">
                {t(shown.parentId === null ? 'scenes.unplacedEmpty' : 'scenes.empty')}
              </p>
            )}
            <ol className="scene-sheets" aria-label={t('scenes.list', { name: shown.name })}>
              {list.scenes.map((scene, position) => (
                <SceneSheet
                  key={scene.id}
                  scene={scene}
                  number={position + 1}
                  last={position === list.scenes.length - 1}
                  fresh={list.added === scene.id}
                  onFocused={list.settle}
                  wanted={params.get('scene') === scene.id}
                  chapters={chapters}
                  drop={drag.mark?.id === scene.id ? drag.mark.zone : undefined}
                  onStep={(step) => list.step(scene.id, step)}
                  onSend={(target) =>
                    send(scene.id, placeAtEnd(items, target === UNPLACED ? null : target))
                  }
                  onDelete={() => list.discard(scene, position + 1)}
                  onDragStart={(event) => drag.start(event, scene.id)}
                  onDragOver={(event) => drag.overScene(event, scene)}
                  onDrop={(event) => drag.dropOnScene(event, scene)}
                  onDragEnd={drag.end}
                />
              ))}
            </ol>
            <button type="button" className="primary" onClick={list.add}>
              <Icon name="plus" size={16} />
              {t('scenes.add')}
            </button>
            {list.confirmation}
          </div>
        )}
      </div>
    </section>
  )
}
