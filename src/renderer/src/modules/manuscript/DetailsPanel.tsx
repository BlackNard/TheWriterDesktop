import { STATUSES, TEXT_LIMITS } from '@shared/manuscript'
import { childrenOf, stepPlace, type Place } from '@shared/outline'
import type { ManuscriptItem, ManuscriptStatus } from '@shared/types'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Icon } from '../../components/Icon'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { useSavedField } from './useSavedField'

const ignore = () => undefined

export function DetailsPanel(props: {
  item: ManuscriptItem
  items: ManuscriptItem[]
  focusTitle: boolean
  onMove(id: string, place: Place): void
  onClose(): void
}) {
  const { t } = useTranslation()
  const { item, items } = props
  const update = useManuscriptStore((state) => state.update)
  const remove = useManuscriptStore((state) => state.remove)
  const [confirming, setConfirming] = useState(false)
  const title = useSavedField(item.id, 'title', item.title)
  const synopsis = useSavedField(item.id, 'synopsis', item.synopsis)
  const purpose = useSavedField(item.id, 'purpose', item.purpose)
  const emotionalGoal = useSavedField(item.id, 'emotionalGoal', item.emotionalGoal)
  const titleInput = useRef<HTMLInputElement>(null)
  const prefix = useId()
  const up = stepPlace(items, item.id, -1)
  const down = stepPlace(items, item.id, 1)
  const scenes = childrenOf(items, item.id).length

  useEffect(() => {
    if (!props.focusTitle) return
    titleInput.current?.focus()
    titleInput.current?.select()
  }, [props.focusTitle])

  return (
    <aside className="details" aria-label={t('manuscript.details')}>
      <div className="details-header">
        <span className="muted">{t(`manuscript.types.${item.typeKey}`)}</span>
        <button type="button" aria-label={t('manuscript.closeDetails')} onClick={props.onClose}>
          <Icon name="x" size={16} />
        </button>
      </div>
      <div className="field">
        <label htmlFor={`${prefix}title`}>{t('manuscript.title')}</label>
        <input
          id={`${prefix}title`}
          ref={titleInput}
          type="text"
          dir="auto"
          maxLength={200}
          {...title}
        />
      </div>
      <div className="field">
        <label htmlFor={`${prefix}status`}>{t('manuscript.status')}</label>
        <select
          id={`${prefix}status`}
          value={item.status}
          onChange={(event) =>
            void update(item.id, { status: event.target.value as ManuscriptStatus }).catch(ignore)
          }
        >
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(`manuscript.statuses.${status}`)}
            </option>
          ))}
        </select>
      </div>
      {(
        [
          ['synopsis', synopsis],
          ['purpose', purpose],
          ['emotionalGoal', emotionalGoal]
        ] as const
      ).map(([key, bound]) => (
        <div className="field" key={key}>
          <label htmlFor={`${prefix}${key}`}>{t(`manuscript.${key}`)}</label>
          <textarea
            id={`${prefix}${key}`}
            dir="auto"
            rows={key === 'synopsis' ? 4 : 2}
            maxLength={TEXT_LIMITS[key]}
            {...bound}
          />
        </div>
      ))}
      <div className="toolbar">
        <button type="button" disabled={!up} onClick={() => up && props.onMove(item.id, up)}>
          <Icon name="arrow-up" size={16} />
          {t('manuscript.moveUp')}
        </button>
        <button type="button" disabled={!down} onClick={() => down && props.onMove(item.id, down)}>
          <Icon name="arrow-down" size={16} />
          {t('manuscript.moveDown')}
        </button>
        <button type="button" onClick={() => setConfirming(true)}>
          <Icon name="trash-2" size={16} />
          {t('manuscript.delete')}
        </button>
      </div>
      {confirming && (
        <ConfirmDialog
          title={t('manuscript.deleteHeading', { title: item.title })}
          confirmLabel={t('manuscript.deleteConfirm')}
          onCancel={() => setConfirming(false)}
          onConfirm={async () => {
            await remove(item.id)
            props.onClose()
          }}
        >
          <p>{t('manuscript.deleteWarning')}</p>
          {scenes > 0 && <p>{t('manuscript.deleteScenes', { number: scenes })}</p>}
        </ConfirmDialog>
      )}
    </aside>
  )
}
