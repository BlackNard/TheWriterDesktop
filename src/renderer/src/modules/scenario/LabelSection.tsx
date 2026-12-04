import type { ManuscriptItem } from '@shared/types'
import { useEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { useSavedField } from '../manuscript/useSavedField'
import { IconButton, type Dragging } from './PlanCard'

export function LabelSection(props: {
  group: ManuscriptItem
  first: boolean
  last: boolean
  fresh: boolean
  empty: boolean
  dragging: Dragging
  onFocused(): void
  onStep(step: 1 | -1): void
  onRemove(): void
  onAdd(): void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const { group, dragging, fresh, onFocused } = props
  const title = useSavedField(group.id, 'title', group.title)
  const input = useRef<HTMLInputElement>(null)
  const name = group.title

  useEffect(() => {
    if (!fresh) return
    input.current?.focus()
    input.current?.select()
    onFocused()
  }, [fresh, onFocused])

  return (
    <li className="plan-label">
      <section aria-label={name}>
        <header
          data-drop-target
          data-drop={dragging.mark}
          onDragOver={dragging.onOver}
          onDrop={dragging.onDrop}
        >
          <span
            className="drag-handle"
            draggable
            title={t('scenes.dragLabel', { name })}
            onDragStart={dragging.onStart}
            onDragEnd={dragging.onEnd}
          >
            <Icon name="grip-vertical" size={16} />
          </span>
          <input
            ref={input}
            type="text"
            dir="auto"
            className="label-title"
            aria-label={t('scenes.labelTitle')}
            maxLength={200}
            {...title}
          />
          <IconButton
            label={t('scenes.labelUp', { name })}
            icon="arrow-up"
            disabled={props.first}
            onClick={() => props.onStep(-1)}
          />
          <IconButton
            label={t('scenes.labelDown', { name })}
            icon="arrow-down"
            disabled={props.last}
            onClick={() => props.onStep(1)}
          />
          <IconButton label={t('scenes.removeLabel', { name })} icon="x" onClick={props.onRemove} />
        </header>
        {props.empty && <p className="muted">{t('scenes.labelEmpty')}</p>}
        <ol className="plan-cards" aria-label={t('scenes.under', { name })}>
          {props.children}
        </ol>
        <button type="button" aria-label={t('scenes.addTo', { name })} onClick={props.onAdd}>
          <Icon name="plus" size={16} />
          {t('scenes.add')}
        </button>
      </section>
    </li>
  )
}
