import { STATUSES } from '@shared/manuscript'
import { chaptersOf, wordsWithin, type DropZone } from '@shared/outline'
import type { ManuscriptItem, ManuscriptStatus } from '@shared/types'
import { useId, useState, type DragEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Icon } from '../../components/Icon'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { ChapterExport } from './ChapterExport'
import { ChapterNumber } from './ChapterNumber'
import { RowSynopsis } from './RowSynopsis'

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
  return chapters.map((item, index) => (
    <Node key={item.id} item={item} number={index + 1} actions={props.actions} />
  ))
}

function Node(props: { item: ManuscriptItem; number: number; actions: NodeActions }) {
  const { item, actions } = props
  const { t, i18n } = useTranslation()
  const numberId = useId()
  const [writing, setWriting] = useState(false)
  const update = useManuscriptStore((state) => state.update)
  const words = wordsWithin(actions.items, item.id).toLocaleString(i18n.language)
  const dropZone = actions.mark?.id === item.id ? actions.mark.zone : undefined

  function onKeyDown(event: KeyboardEvent) {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
    event.preventDefault()
    actions.step(item.id, event.key === 'ArrowUp' ? -1 : 1)
  }

  return (
    <li data-node={item.id} className="node">
      <div
        className="node-row"
        data-drop-target
        draggable={!writing}
        onDragStart={(event) => actions.dragStart(event, item.id)}
        onDragEnd={actions.dragEnd}
        data-drop={dropZone}
        data-selected={actions.selectedId === item.id || undefined}
        onDragOver={(event) => actions.dragOver(event, item)}
        onDrop={(event) => actions.drop(event, item)}
      >
        <span className="node-lead">
          <span className="drag-handle" aria-hidden="true">
            <Icon name="grip-vertical" size={16} />
          </span>
          <ChapterNumber id={numberId} number={props.number} />
        </span>
        <button
          type="button"
          className="node-title"
          aria-label={t('manuscript.select', { name: item.title })}
          aria-pressed={actions.selectedId === item.id}
          aria-describedby={numberId}
          aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
          onClick={() => actions.select(item.id)}
          onKeyDown={onKeyDown}
        >
          <bdi>{item.title}</bdi>
        </button>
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
            className="square-link"
            draggable={false}
            aria-label={t('manuscript.write', { name: item.title })}
            title={t('manuscript.write', { name: item.title })}
          >
            <Icon name="pencil" size={16} />
          </Link>
          <ChapterExport item={item} />
        </span>
        <RowSynopsis item={item} editing={writing} onEditing={setWriting} />
      </div>
    </li>
  )
}
