import { STATUSES } from '@shared/manuscript'
import { chaptersOf, childrenOf, wordsWithin, type DropZone } from '@shared/outline'
import type { ManuscriptItem, ManuscriptStatus } from '@shared/types'
import type { DragEvent, KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Icon } from '../../components/Icon'
import { useManuscriptStore } from '../../state/manuscriptStore'

export type View = 'list' | 'cards'

export interface DropMark {
  id: string
  zone: DropZone
}

export interface NodeActions {
  items: ManuscriptItem[]
  view: View
  selectedId: string | null
  mark: DropMark | null
  select(id: string): void
  step(id: string, step: 1 | -1): void
  dragStart(event: DragEvent, id: string): void
  dragOver(event: DragEvent, item: ManuscriptItem): void
  drop(event: DragEvent, item: ManuscriptItem): void
  dragEnd(): void
}

export function Nodes(props: { actions: NodeActions }) {
  const chapters = chaptersOf(props.actions.items)
  return chapters.map((item) => <Node key={item.id} item={item} actions={props.actions} />)
}

function Node({ item, actions }: { item: ManuscriptItem; actions: NodeActions }) {
  const { t, i18n } = useTranslation()
  const update = useManuscriptStore((state) => state.update)
  const scenes = childrenOf(actions.items, item.id).length
  const words = wordsWithin(actions.items, item.id).toLocaleString(i18n.language)
  const dropZone = actions.mark?.id === item.id ? actions.mark.zone : undefined

  function onKeyDown(event: KeyboardEvent) {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
    event.preventDefault()
    actions.step(item.id, event.key === 'ArrowUp' ? -1 : 1)
  }

  return (
    <li
      data-node={item.id}
      className="node"
    >
      <div
        className="node-row"
        data-drop-target
        draggable
        onDragStart={(event) => actions.dragStart(event, item.id)}
        onDragEnd={actions.dragEnd}
        data-drop={dropZone}
        data-selected={actions.selectedId === item.id || undefined}
        onDragOver={(event) => actions.dragOver(event, item)}
        onDrop={(event) => actions.drop(event, item)}
      >
        <span className="drag-handle" aria-hidden="true">
          <Icon name="grip-vertical" size={16} />
        </span>
        <button
          type="button"
          className="node-title"
          aria-label={t('manuscript.select', { name: item.title })}
          aria-pressed={actions.selectedId === item.id}
          aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
          onClick={() => actions.select(item.id)}
          onKeyDown={onKeyDown}
        >
          <bdi>{item.title}</bdi>
        </button>
        <Link
          to={`/project/${item.projectId}/manuscript/scenes?chapter=${item.id}`}
          className="node-scenes"
          draggable={false}
          aria-label={t('scenes.toggle', { name: item.title, count: scenes })}
        >
          {t('scenes.short', { count: scenes })}
        </Link>
        {actions.view === 'cards' && item.synopsis && (
          <p className="node-synopsis" dir="auto">
            {item.synopsis}
          </p>
        )}
        <select
          className="node-status"
          data-status={item.status}
          aria-label={t('manuscript.statusOf', { name: item.title })}
          value={item.status}
          onChange={(event) =>
            void update(item.id, { status: event.target.value as ManuscriptStatus }).catch(
              () => undefined
            )
          }
        >
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(`manuscript.statuses.${status}`)}
            </option>
          ))}
        </select>
        <span className="muted node-words">{t('manuscript.words', { number: words })}</span>
        <span className="node-actions">
          <Link
            to={`/project/${item.projectId}/manuscript/${item.id}`}
            className="icon-link"
            draggable={false}
            aria-label={t('manuscript.write', { name: item.title })}
            title={t('manuscript.write', { name: item.title })}
          >
            <Icon name="pencil" size={16} />
          </Link>
        </span>
      </div>
    </li>
  )
}
