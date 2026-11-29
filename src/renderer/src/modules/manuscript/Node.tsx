import { holdsText, STATUSES } from '@shared/manuscript'
import { childrenOf, wordsWithin, type DropZone } from '@shared/outline'
import type { ManuscriptItem, ManuscriptStatus, ManuscriptType } from '@shared/types'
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
  addChild(parent: ManuscriptItem, typeKey: ManuscriptType): void
  step(id: string, step: 1 | -1): void
  dragStart(event: DragEvent, id: string): void
  dragOver(event: DragEvent, item: ManuscriptItem): void
  drop(event: DragEvent, item: ManuscriptItem): void
  dragEnd(): void
}

const CHILD_TYPE: Partial<Record<ManuscriptType, ManuscriptType>> = {
  part: 'chapter',
  chapter: 'scene'
}

const ADD_KEY = { chapter: 'manuscript.addChapterTo', scene: 'manuscript.addSceneTo' } as const

export function Nodes(props: { parentId: string | null; actions: NodeActions }) {
  const children = childrenOf(props.actions.items, props.parentId)
  return children.map((item) => <Node key={item.id} item={item} actions={props.actions} />)
}

function Node({ item, actions }: { item: ManuscriptItem; actions: NodeActions }) {
  const { t, i18n } = useTranslation()
  const update = useManuscriptStore((state) => state.update)
  const childType = CHILD_TYPE[item.typeKey]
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
      className={`node node-${item.typeKey}`}
      draggable
      onDragStart={(event) => actions.dragStart(event, item.id)}
      onDragEnd={actions.dragEnd}
    >
      <div
        className="node-row"
        data-drop-target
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
        <span className="muted node-type">{t(`manuscript.types.${item.typeKey}`)}</span>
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
          {holdsText(item.typeKey) && (
            <Link
              to={`/project/${item.projectId}/manuscript/${item.id}`}
              className="icon-link"
              draggable={false}
              aria-label={t('manuscript.write', { name: item.title })}
              title={t('manuscript.write', { name: item.title })}
            >
              <Icon name="pencil" size={16} />
            </Link>
          )}
          {childType && (
            <button
              type="button"
              aria-label={t(ADD_KEY[childType as 'chapter' | 'scene'], { name: item.title })}
              title={t(ADD_KEY[childType as 'chapter' | 'scene'], { name: item.title })}
              onClick={() => actions.addChild(item, childType)}
            >
              <Icon name="plus" size={16} />
            </button>
          )}
        </span>
      </div>
      {childrenOf(actions.items, item.id).length > 0 && (
        <ul className="node-children">
          <Nodes parentId={item.id} actions={actions} />
        </ul>
      )}
    </li>
  )
}
