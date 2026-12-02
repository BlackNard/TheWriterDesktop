import { COLOURS, READINESS, TEXT_LIMITS } from '@shared/manuscript'
import type { ManuscriptItem, ManuscriptPatch, SceneColour, SceneReadiness } from '@shared/types'
import { useEffect, useId, useRef, type DragEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { DETAIL_KEYS } from './sceneNotes'
import { ScenePoints } from './ScenePoints'
import { useSavedField } from './useSavedField'

const ignore = () => undefined
const SHORT: readonly string[] = ['characters', 'place', 'time']

export const UNPLACED = 'unplaced'

function Detail({ scene, name }: { scene: ManuscriptItem; name: (typeof DETAIL_KEYS)[number] }) {
  const { t } = useTranslation()
  const field = useSavedField(scene.id, name, scene[name])
  const id = useId()
  const shared = { id, dir: 'auto' as const, maxLength: TEXT_LIMITS[name], ...field }

  return (
    <div className="field">
      <label htmlFor={id}>{t(`scenes.fields.${name}`)}</label>
      {SHORT.includes(name) ? <input type="text" {...shared} /> : <textarea rows={1} {...shared} />}
    </div>
  )
}

export function SceneSheet(props: {
  scene: ManuscriptItem
  number: number
  last: boolean
  fresh: boolean
  onFocused(): void
  wanted: boolean
  chapters: ManuscriptItem[]
  drop: string | undefined
  onStep(step: 1 | -1): void
  onSend(target: string): void
  onDelete(): void
  onDragStart(event: DragEvent): void
  onDragOver(event: DragEvent): void
  onDrop(event: DragEvent): void
  onDragEnd(): void
}) {
  const { t } = useTranslation()
  const { scene, number } = props
  const update = useManuscriptStore((state) => state.update)
  const heading = useSavedField(scene.id, 'heading', scene.heading)
  const title = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (props.wanted) title.current?.focus()
  }, [props.wanted])

  const change = (patch: ManuscriptPatch) => void update(scene.id, patch).catch(ignore)
  const control = (key: string, icon: string, disabled: boolean, onClick: () => void) => (
    <button
      type="button"
      className="quiet"
      aria-label={t(key, { number })}
      title={t(key, { number })}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size={16} />
    </button>
  )

  return (
    <li
      className="scene-sheet"
      aria-label={t('scenes.card', { number })}
      data-colour={scene.colour}
      data-drop={props.drop}
      onDragOver={props.onDragOver}
      onDrop={props.onDrop}
    >
      <div className="scene-sheet-header">
        <span
          className="drag-handle"
          draggable
          title={t('scenes.drag', { number })}
          onDragStart={props.onDragStart}
          onDragEnd={props.onDragEnd}
        >
          <Icon name="grip-vertical" size={16} />
        </span>
        <span className="scene-number">{t('scenes.card', { number })}</span>
        <input
          ref={title}
          type="text"
          dir="auto"
          className="scene-heading"
          aria-label={t('scenes.headingOf', { number })}
          placeholder={t('scenes.headingHint')}
          maxLength={TEXT_LIMITS.heading}
          {...heading}
        />
        <select
          aria-label={t('scenes.readinessOf', { number })}
          data-readiness={scene.readiness}
          value={scene.readiness}
          onChange={(event) => change({ readiness: event.target.value as SceneReadiness })}
        >
          {READINESS.map((value) => (
            <option key={value} value={value}>
              {t(`scenes.readiness.${value}`)}
            </option>
          ))}
        </select>
        <select
          aria-label={t('scenes.colourOf', { number })}
          value={scene.colour}
          onChange={(event) => change({ colour: event.target.value as SceneColour })}
        >
          {COLOURS.map((value) => (
            <option key={value} value={value}>
              {t(`scenes.colours.${value}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="scene-sheet-body">
        <div>
          <p className="scene-label">{t('scenes.points')}</p>
          <ScenePoints
            scene={scene}
            number={number}
            fresh={props.fresh}
            onFocused={props.onFocused}
          />
        </div>
        <div className="scene-details">
          {DETAIL_KEYS.map((name) => (
            <Detail key={name} scene={scene} name={name} />
          ))}
        </div>
      </div>
      <div className="scene-sheet-actions">
        {control('scenes.moveUp', 'arrow-up', number === 1, () => props.onStep(-1))}
        {control('scenes.moveDown', 'arrow-down', props.last, () => props.onStep(1))}
        <select
          aria-label={t('scenes.moveTo', { number })}
          value=""
          onChange={(event) => props.onSend(event.target.value)}
        >
          <option value="" disabled>
            {t('scenes.moveToHint')}
          </option>
          {props.chapters
            .filter((chapter) => chapter.id !== scene.parentId)
            .map((chapter) => (
              <option key={chapter.id} value={chapter.id}>
                {chapter.title}
              </option>
            ))}
          {scene.parentId !== null && <option value={UNPLACED}>{t('scenes.unplaced')}</option>}
        </select>
        {control('scenes.delete', 'trash-2', false, props.onDelete)}
      </div>
    </li>
  )
}
