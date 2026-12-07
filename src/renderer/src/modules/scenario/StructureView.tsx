import { BEAT_TEMPLATES, PLOT_LIMITS, scenesInOrder } from '@shared/plot'
import type { BeatTemplate, PlotMark } from '@shared/plot'
import { chaptersOf } from '@shared/outline'
import type { ManuscriptItem } from '@shared/types'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Icon } from '../../components/Icon'
import { useItemName, usePlotField, type Plot } from './usePlot'

const TEMPLATES = ['three', 'hero', 'cat', 'custom'] as const

function Beat(props: {
  beat: PlotMark
  index: number
  count: number
  items: ManuscriptItem[]
  scenes: ManuscriptItem[]
  plot: Plot
  onRemove(): void
}) {
  const { t } = useTranslation()
  const { beat, plot, items } = props
  const name = useItemName(props.scenes)
  const title = usePlotField(
    `${beat.id}:title`,
    beat.title,
    (value) => getApi().plot.update(beat.id, { title: value }),
    plot.setBoard,
    true
  )
  const note = usePlotField(
    `${beat.id}:note`,
    beat.note,
    (value) => getApi().plot.update(beat.id, { note: value }),
    plot.setBoard
  )
  const linked = items.filter((item) => beat.itemIds.includes(item.id))
  const free = items.filter((item) => !beat.itemIds.includes(item.id))
  const labels = { name: beat.title }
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
  const move = (step: 1 | -1) => () => void plot.change(() => getApi().plot.move(beat.id, step))

  return (
    <li className="plot-card">
      <div className="plot-row">
        <input
          type="text"
          dir="auto"
          aria-label={t('plot.beatName', labels)}
          maxLength={PLOT_LIMITS.title}
          {...title}
        />
        {button('plot.moveUp', 'chevron-up', props.index === 0, move(-1))}
        {button('plot.moveDown', 'chevron-down', props.index === props.count - 1, move(1))}
        {button('plot.remove', 'trash-2', false, props.onRemove)}
      </div>
      <textarea
        dir="auto"
        rows={2}
        aria-label={t('plot.beatNote', labels)}
        placeholder={t('plot.notePlaceholder')}
        maxLength={PLOT_LIMITS.note}
        {...note}
      />
      <ul className="plot-chips">
        {linked.map((item) => {
          const label = t('plot.unlink', { name: name(item), beat: beat.title })
          return (
            <li key={item.id}>
              <span dir="auto">{name(item)}</span>
              <button
                type="button"
                className="quiet"
                aria-label={label}
                title={label}
                onClick={() =>
                  void plot.change(() => getApi().plot.assign(beat.id, item.id, false))
                }
              >
                <Icon name="x" size={12} />
              </button>
            </li>
          )
        })}
      </ul>
      <select
        aria-label={t('plot.link', labels)}
        value=""
        disabled={free.length === 0}
        onChange={(event) => {
          const itemId = event.target.value
          if (itemId) void plot.change(() => getApi().plot.assign(beat.id, itemId, true))
        }}
      >
        <option value="">{t('plot.linkChoose')}</option>
        {free.map((item) => (
          <option key={item.id} value={item.id}>
            {name(item)}
          </option>
        ))}
      </select>
    </li>
  )
}

export function StructureView(props: { projectId: string; items: ManuscriptItem[]; plot: Plot }) {
  const { t } = useTranslation()
  const { projectId, plot } = props
  const [template, setTemplate] = useState<BeatTemplate | 'custom'>('three')
  const [doomed, setDoomed] = useState<PlotMark | null>(null)
  const beats = plot.board?.beats ?? []
  const scenes = scenesInOrder(props.items)
  const items = [...chaptersOf(props.items), ...scenes]

  function add() {
    const titles =
      template === 'custom'
        ? [t('plot.newBeat')]
        : BEAT_TEMPLATES[template].map((key) => t(`plot.template.${template}.${key}`))
    void plot.change(() => getApi().plot.add(projectId, 'beat', titles))
  }

  return (
    <div className="plot-view">
      <div className="plot-row">
        <select
          aria-label={t('plot.structure')}
          value={template}
          onChange={(event) => setTemplate(event.target.value as BeatTemplate | 'custom')}
        >
          {TEMPLATES.map((value) => (
            <option key={value} value={value}>
              {t(`plot.templates.${value}`)}
            </option>
          ))}
        </select>
        <button type="button" disabled={plot.busy} onClick={add}>
          {t('plot.addBeats')}
        </button>
      </div>
      {beats.length === 0 && <p className="muted">{t('plot.noBeats')}</p>}
      <ol className="plot-list">
        {beats.map((beat, index) => (
          <Beat
            key={beat.id}
            beat={beat}
            index={index}
            count={beats.length}
            items={items}
            scenes={scenes}
            plot={plot}
            onRemove={() => setDoomed(beat)}
          />
        ))}
      </ol>
      {doomed && (
        <ConfirmDialog
          title={t('plot.remove', { name: doomed.title })}
          confirmLabel={t('common.delete')}
          onConfirm={async () => {
            await plot.change(() => getApi().plot.remove(doomed.id))
            setDoomed(null)
          }}
          onCancel={() => setDoomed(null)}
        >
          <p>{t('plot.removeBody')}</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
