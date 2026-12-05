import { IDEA_LIMIT } from '@shared/ideas'
import type { Project } from '@shared/types'
import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../api'
import { Dialog } from '../components/Dialog'
import { useSingleFlight } from '../components/useSingleFlight'
import { flushSave } from '../state/autosave'
import { useToasts } from '../state/toasts'
import { useIdeaDraft, useKeeping, type IdeaDraft } from './useIdeaDraft'

export function CaptureBox(props: { initial: IdeaDraft; existing: boolean; onClose(): void }) {
  const { t } = useTranslation()
  const draft = useIdeaDraft(props.initial)
  const queue = useKeeping(props.initial.id)
  const request = useSingleFlight()
  const [projects, setProjects] = useState<Project[]>([])
  const textId = useId()
  const whereId = useId()
  const toast = (key: string) => void useToasts.getState().show(t(key))

  useEffect(() => {
    let current = true
    getApi()
      .projects.list()
      .then(
        (list) => current && setProjects(list),
        () => undefined
      )
    return () => {
      current = false
    }
  }, [])

  function close() {
    if (request.isRunning()) return
    void draft.finish().catch(() => toast('capture.retrying'))
    props.onClose()
  }

  function save() {
    void request.run(async () => {
      await draft.finish()
      if (draft.text.trim()) toast('capture.saved')
      props.onClose()
    })
  }

  function discard() {
    queue({ projectId: null, text: '' })
    void flushSave(`idea:${draft.id}`).catch(() => toast('capture.discarding'))
    props.onClose()
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    save()
  }

  return (
    <Dialog title={t(props.existing ? 'capture.editTitle' : 'capture.title')} onClose={close}>
      <div className="field">
        <label htmlFor={textId}>{t('capture.text')}</label>
        <textarea
          id={textId}
          className="capture-text"
          rows={5}
          dir="auto"
          data-autofocus
          maxLength={IDEA_LIMIT}
          placeholder={t('capture.placeholder')}
          value={draft.text}
          readOnly={request.busy}
          onChange={(event) => draft.change({ text: event.target.value })}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className="field">
        <label htmlFor={whereId}>{t('capture.where')}</label>
        <select
          id={whereId}
          value={draft.projectId ?? ''}
          disabled={request.busy}
          onChange={(event) => draft.change({ projectId: event.target.value || null })}
        >
          <option value="">{t('capture.general')}</option>
          {draft.projectId && !projects.some((project) => project.id === draft.projectId) && (
            <option value={draft.projectId}>{t('common.loading')}</option>
          )}
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.title}
            </option>
          ))}
        </select>
      </div>
      <p className="muted capture-hint">{t('capture.hint')}</p>
      {request.failure && (
        <p className="error" role="alert">
          {t(request.failure)}
        </p>
      )}
      <div className="actions">
        {!props.existing && (
          <button type="button" disabled={request.busy} onClick={discard}>
            {t('capture.discard')}
          </button>
        )}
        <button type="button" className="primary" disabled={request.busy} onClick={save}>
          {t('capture.save')}
        </button>
      </div>
    </Dialog>
  )
}
