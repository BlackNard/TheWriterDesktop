import { PLOT_LIMITS, scenesInOrder, type StoryPlace } from '@shared/plot'
import type { ManuscriptItem } from '@shared/types'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { Icon } from '../../components/Icon'
import { useItemName, usePlotField, type Plot } from './usePlot'

function Placed(props: {
  place: StoryPlace
  name: string
  plot: Plot
  first: boolean
  last: boolean
  onMove(step: 1 | -1): void
  onTakeOff(): void
}) {
  const { t } = useTranslation()
  const { place, plot } = props
  const moment = usePlotField(
    `${place.itemId}:moment`,
    place.moment,
    (value) => getApi().plot.moment(place.itemId, value),
    plot.setBoard
  )
  const labels = { name: props.name }
  const kept = place.moment !== ''
  const button = (label: string, icon: string, disabled: boolean, onClick: () => void) => (
    <button
      type="button"
      className="quiet"
      aria-label={t(label, labels)}
      title={t(label, labels)}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size={14} />
    </button>
  )
  return (
    <li className="plot-row">
      <input
        type="text"
        dir="auto"
        className="plot-moment"
        aria-label={t('plot.storyTime', labels)}
        placeholder={t('plot.storyTimePlaceholder')}
        maxLength={PLOT_LIMITS.moment}
        {...moment}
      />
      <span className="plot-name" dir="auto">
        {props.name}
      </span>
      {button('plot.earlier', 'chevron-up', props.first, () => props.onMove(-1))}
      {button('plot.later', 'chevron-down', props.last, () => props.onMove(1))}
      {button(kept ? 'plot.takeOffKept' : 'plot.takeOff', 'x', kept, props.onTakeOff)}
    </li>
  )
}

export function TimelineView(props: { projectId: string; items: ManuscriptItem[]; plot: Plot }) {
  const { t } = useTranslation()
  const { projectId, plot } = props
  const scenes = scenesInOrder(props.items)
  const sceneName = useItemName(scenes)
  const byId = new Map(scenes.map((scene) => [scene.id, scene]))
  const story = (plot.board?.story ?? []).filter((place) => byId.has(place.itemId))
  const order = story.map((place) => place.itemId)
  const waiting = scenes.filter((scene) => !order.includes(scene.id))
  const arrange = (ids: string[]) => void plot.change(() => getApi().plot.arrange(projectId, ids))

  function move(index: number, step: 1 | -1) {
    const next = [...order]
    const [id] = next.splice(index, 1)
    next.splice(index + step, 0, id)
    arrange(next)
  }

  if (scenes.length === 0) return <p className="muted">{t('plot.noScenes')}</p>

  return (
    <div className="plot-view">
      <h2>{t('plot.storyOrder')}</h2>
      {story.length === 0 && <p className="muted">{t('plot.noStory')}</p>}
      <ol className="plot-list" aria-label={t('plot.storyOrder')}>
        {story.map((place, index) => (
          <Placed
            key={place.itemId}
            place={place}
            name={sceneName(byId.get(place.itemId)!)}
            plot={plot}
            first={index === 0}
            last={index === story.length - 1}
            onMove={(step) => move(index, step)}
            onTakeOff={() => arrange(order.filter((id) => id !== place.itemId))}
          />
        ))}
      </ol>
      {waiting.length > 0 && (
        <>
          <div className="plot-row">
            <h2>{t('plot.notPlaced')}</h2>
            <button
              type="button"
              onClick={() => arrange([...order, ...waiting.map((scene) => scene.id)])}
            >
              {t('plot.placeAll')}
            </button>
          </div>
          <ul className="plot-list" aria-label={t('plot.notPlaced')}>
            {waiting.map((scene) => (
              <li key={scene.id} className="plot-row">
                <span className="plot-name" dir="auto">
                  {sceneName(scene)}
                </span>
                <button
                  type="button"
                  aria-label={t('plot.place', { name: sceneName(scene) })}
                  onClick={() => arrange([...order, scene.id])}
                >
                  {t('plot.placeShort')}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
