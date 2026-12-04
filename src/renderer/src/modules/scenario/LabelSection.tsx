import type { ManuscriptItem } from '@shared/types'
import { useEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useSavedField } from '../manuscript/useSavedField'
import { ColourSelect } from './ColourSelect'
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
  const update = useManuscriptStore((state) => state.update)
  const name = group.title

  useEffect(() => {
    if (!fresh) return
    input.current?.focus()
    input.current?.select()
    onFocused()
  }, [fresh, onFocused])

  return (
    <li className="plan-label" data-flow={group.id}>
      <section
        aria-label={name}
        data-colour={group.colour}
        data-label={group.id}
        data-lifted={dragging.lifted || undefined}
      >
        <header
          data-head={group.id}
          onPointerDown={dragging.onGrab}
        >
          <span className="drag-handle" title={t('scenes.dragLabel', { name })}>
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
          <ColourSelect
            label={t('scenes.labelColour', { name })}
            value={group.colour}
            onChange={(colour) => void update(group.id, { colour }).catch(() => undefined)}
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
        {props.empty && (
          <p className="muted" data-tail={group.id}>
            {t('scenes.labelEmpty')}
          </p>
        )}
        <ol className="plan-cards" aria-label={t('scenes.under', { name })}>
          {props.children}
        </ol>
        <button
          type="button"
          data-tail={group.id}
          aria-label={t('scenes.addTo', { name })}
          onClick={props.onAdd}
        >
          <Icon name="plus" size={16} />
          {t('scenes.add')}
        </button>
      </section>
    </li>
  )
}
