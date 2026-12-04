import { READINESS, TEXT_LIMITS } from '@shared/manuscript'
import type { ManuscriptItem, ManuscriptPatch, SceneReadiness } from '@shared/types'
import {
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type DragEvent,
  type HTMLAttributes,
  type PointerEvent,
  type ReactNode
} from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useSavedField } from '../manuscript/useSavedField'
import { CardPoints } from './CardPoints'
import { ColourSelect } from './ColourSelect'
import { DETAIL_KEYS } from './planNotes'

const ignore = () => undefined
const SHORT: readonly string[] = ['characters', 'place', 'time']

export type CardKind = 'scenes' | 'events'

function Detail({ card, name }: { card: ManuscriptItem; name: (typeof DETAIL_KEYS)[number] }) {
  const { t } = useTranslation()
  const field = useSavedField(card.id, name, card[name])
  const id = useId()
  const shared = { id, dir: 'auto' as const, maxLength: TEXT_LIMITS[name], ...field }

  return (
    <div className="field">
      <label htmlFor={id}>{t(`scenes.fields.${name}`)}</label>
      {SHORT.includes(name) ? <input type="text" {...shared} /> : <textarea rows={1} {...shared} />}
    </div>
  )
}

export interface Dragging {
  mark: string | undefined
  lifted: boolean
  onGrab(event: PointerEvent<HTMLElement>): void
  onStart(event: DragEvent): void
  onOver(event: DragEvent): void
  onDrop(event: DragEvent): void
  onEnd(): void
}

export function PlanCard(props: {
  kind: CardKind
  card: ManuscriptItem
  number: number
  fresh: boolean
  wanted: boolean
  onFocused(): void
  onDelete(): void
  dragging?: Dragging
  pointer?: Pick<
    HTMLAttributes<HTMLLIElement>,
    'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel'
  >
  handle?: ReactNode
  actions?: ReactNode
  select?: ReactNode
  style?: CSSProperties
}) {
  const { t } = useTranslation()
  const { kind, card, number, dragging, wanted, onFocused } = props
  const update = useManuscriptStore((state) => state.update)
  const heading = useSavedField(card.id, 'heading', card.heading)
  const title = useRef<HTMLInputElement>(null)
  const scene = kind === 'scenes'

  useEffect(() => {
    if (!wanted) return
    title.current?.focus()
    onFocused()
  }, [wanted, onFocused])

  const change = (patch: ManuscriptPatch) => void update(card.id, patch).catch(ignore)

  return (
    <li
      className="plan-card"
      aria-label={t(`${kind}.card`, { number })}
      data-colour={card.colour}
      data-drop={dragging?.mark}
      data-lifted={dragging?.lifted || undefined}
      style={props.style}
      onPointerDown={dragging?.onGrab}
      onDragStart={dragging?.onStart}
      onDragEnd={dragging?.onEnd}
      onDragOver={dragging?.onOver}
      onDrop={dragging?.onDrop}
      {...props.pointer}
    >
      <div className="plan-card-header">
        {props.handle ??
          (dragging && (
            <span className="drag-handle" title={t(`${kind}.drag`, { number })}>
              <Icon name="grip-vertical" size={16} />
            </span>
          ))}
        {props.select}
        <span className="card-number">{t(`${kind}.card`, { number })}</span>
        <input
          ref={title}
          type="text"
          dir="auto"
          className="card-heading"
          aria-label={t(`${kind}.headingOf`, { number })}
          placeholder={t(`${kind}.headingHint`)}
          maxLength={TEXT_LIMITS.heading}
          {...heading}
        />
        {scene && (
          <select
            aria-label={t('scenes.readinessOf', { number })}
            value={card.readiness}
            onChange={(event) => change({ readiness: event.target.value as SceneReadiness })}
          >
            {READINESS.map((value) => (
              <option key={value} value={value}>
                {t(`scenes.readiness.${value}`)}
              </option>
            ))}
          </select>
        )}
        <ColourSelect
          label={t(`${kind}.colourOf`, { number })}
          value={card.colour}
          onChange={(colour) => change({ colour })}
        />
      </div>
      <CardPoints
        card={card}
        label={(line) => t(`${kind}.point`, { [scene ? 'scene' : 'event']: number, number: line })}
        fresh={props.fresh}
        onFocused={onFocused}
      />
      {scene && (
        <div className="card-details">
          {DETAIL_KEYS.map((name) => (
            <Detail key={name} card={card} name={name} />
          ))}
        </div>
      )}
      <div className="plan-card-actions">
        {props.actions}
        <button
          type="button"
          className="quiet"
          aria-label={t(`${kind}.delete`, { number })}
          title={t(`${kind}.delete`, { number })}
          onClick={props.onDelete}
        >
          <Icon name="trash-2" size={16} />
        </button>
      </div>
    </li>
  )
}

export function IconButton(props: {
  label: string
  icon: string
  disabled?: boolean
  onClick(): void
}) {
  return (
    <button
      type="button"
      className="quiet"
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      <Icon name={props.icon} size={16} />
    </button>
  )
}
