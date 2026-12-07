import { PLOT_LIMITS, scenesInOrder, type PlotMark } from '@shared/plot'
import type { ManuscriptItem } from '@shared/types'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Icon } from '../../components/Icon'
import { ColourSelect } from './ColourSelect'
import { useItemName, usePlotField, type Plot } from './usePlot'

function Thread(props: { thread: PlotMark; plot: Plot; count: number; onRemove(): void }) {
  const { t, i18n } = useTranslation()
  const { thread, plot } = props
  const title = usePlotField(
    `${thread.id}:title`,
    thread.title,
    (value) => getApi().plot.update(thread.id, { title: value }),
    plot.setBoard,
    true
  )
  const labels = { name: thread.title }
  return (
    <li className="plot-row">
      <input
        type="text"
        dir="auto"
        aria-label={t('plot.threadName', labels)}
        maxLength={PLOT_LIMITS.title}
        {...title}
      />
      <ColourSelect
        label={t('plot.threadColour', labels)}
        value={thread.colour}
        onChange={(colour) => void plot.change(() => getApi().plot.update(thread.id, { colour }))}
      />
      <span className="muted">
        {t('plot.sceneCount', { number: props.count.toLocaleString(i18n.language) })}
      </span>
      <button
        type="button"
        className="quiet"
        aria-label={t('plot.remove', labels)}
        title={t('plot.remove', labels)}
        onClick={props.onRemove}
      >
        <Icon name="trash-2" size={14} />
      </button>
    </li>
  )
}

export function ThreadsView(props: { projectId: string; items: ManuscriptItem[]; plot: Plot }) {
  const { t } = useTranslation()
  const { projectId, plot } = props
  const [name, setName] = useState('')
  const [only, setOnly] = useState('')
  const [doomed, setDoomed] = useState<PlotMark | null>(null)
  const threads = plot.board?.threads ?? []
  const scenes = scenesInOrder(props.items)
  const sceneName = useItemName(scenes)
  const chosen = threads.find((thread) => thread.id === only)
  const rows = chosen ? scenes.filter((scene) => chosen.itemIds.includes(scene.id)) : scenes

  function submit(event: FormEvent) {
    event.preventDefault()
    const title = name.trim()
    if (!title) return
    void plot
      .change(() => getApi().plot.add(projectId, 'thread', [title]))
      .then((added) => {
        if (added) setName((now) => (now.trim() === title ? '' : now))
      })
  }

  return (
    <div className="plot-view">
      <form className="plot-row" onSubmit={submit}>
        <input
          type="text"
          dir="auto"
          aria-label={t('plot.newThread')}
          placeholder={t('plot.newThread')}
          maxLength={PLOT_LIMITS.title}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit">{t('plot.addThread')}</button>
      </form>
      {threads.length === 0 && <p className="muted">{t('plot.noThreads')}</p>}
      <ul className="plot-list">
        {threads.map((thread) => (
          <Thread
            key={thread.id}
            thread={thread}
            plot={plot}
            count={scenes.filter((scene) => thread.itemIds.includes(scene.id)).length}
            onRemove={() => setDoomed(thread)}
          />
        ))}
      </ul>
      {threads.length > 0 && scenes.length === 0 && <p className="muted">{t('plot.noScenes')}</p>}
      {threads.length > 0 && scenes.length > 0 && (
        <>
          <select
            aria-label={t('plot.show')}
            value={only}
            onChange={(event) => setOnly(event.target.value)}
          >
            <option value="">{t('plot.everyScene')}</option>
            {threads.map((thread) => (
              <option key={thread.id} value={thread.id}>
                {thread.title}
              </option>
            ))}
          </select>
          <div className="plot-scroll">
            <table className="plot-table">
              <thead>
                <tr>
                  <th scope="col">{t('plot.sceneColumn')}</th>
                  {threads.map((thread) => (
                    <th key={thread.id} scope="col" dir="auto">
                      {thread.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((scene) => (
                  <tr key={scene.id}>
                    <th scope="row" dir="auto">
                      {sceneName(scene)}
                    </th>
                    {threads.map((thread) => (
                      <td key={thread.id}>
                        <input
                          type="checkbox"
                          aria-label={t('plot.inThread', {
                            scene: sceneName(scene),
                            thread: thread.title
                          })}
                          checked={thread.itemIds.includes(scene.id)}
                          onChange={(event) => {
                            const on = event.target.checked
                            void plot.change(() => getApi().plot.assign(thread.id, scene.id, on))
                          }}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {doomed && (
        <ConfirmDialog
          title={t('plot.remove', { name: doomed.title })}
          confirmLabel={t('common.delete')}
          onConfirm={async () => {
            await plot.change(() => getApi().plot.remove(doomed.id))
            setDoomed(null)
            setOnly('')
          }}
          onCancel={() => setDoomed(null)}
        >
          <p>{t('plot.removeBody')}</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
