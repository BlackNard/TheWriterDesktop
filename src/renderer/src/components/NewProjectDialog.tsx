import { BLUEPRINTS } from '@shared/blueprints'
import type { BlueprintId, Project } from '@shared/types'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectsStore } from '../state/projectsStore'
import { Dialog } from './Dialog'
import { Icon } from './Icon'
import { checkTitle } from './checkTitle'
import { useSingleFlight } from './useSingleFlight'

export function NewProjectDialog(props: { onCreated(project: Project): void; onCancel(): void }) {
  const { t } = useTranslation()
  const create = useProjectsStore((state) => state.create)
  const [blueprintId, setBlueprintId] = useState<BlueprintId>('novel')
  const [title, setTitle] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const request = useSingleFlight()
  const problemId = useId()

  function submit(event: FormEvent) {
    event.preventDefault()
    const check = checkTitle(title)
    if ('problemKey' in check) {
      setProblem(check.problemKey)
      return
    }
    setProblem(null)
    void request.run(async () => props.onCreated(await create(check.title, blueprintId)))
  }

  function cancel() {
    if (!request.isRunning()) props.onCancel()
  }

  return (
    <Dialog title={t('newProject.heading')} onClose={cancel}>
      <form onSubmit={submit} noValidate>
        <fieldset className="choices" disabled={request.busy}>
          <legend className="visually-hidden">{t('newProject.typeLegend')}</legend>
          {BLUEPRINTS.map((blueprint) => (
            <label key={blueprint.id} className="choice">
              <input
                type="radio"
                name="blueprint"
                value={blueprint.id}
                checked={blueprintId === blueprint.id}
                onChange={() => setBlueprintId(blueprint.id)}
              />
              <Icon name={blueprint.icon} size={28} />
              <strong>{t(blueprint.labelKey)}</strong>
              <span className="muted">{t(blueprint.descriptionKey)}</span>
            </label>
          ))}
        </fieldset>
        <label className="field">
          <span>{t('newProject.titleLabel')}</span>
          <input
            type="text"
            dir="auto"
            value={title}
            readOnly={request.busy}
            data-autofocus
            aria-invalid={problem !== null}
            aria-describedby={problem ? problemId : undefined}
            onChange={(event) => {
              setTitle(event.target.value)
              setProblem(null)
            }}
          />
        </label>
        {problem && (
          <p id={problemId} className="error" role="alert">
            {t(problem)}
          </p>
        )}
        {request.failure && (
          <p className="error" role="alert">
            {t(request.failure)}
          </p>
        )}
        <div className="actions">
          <button type="button" onClick={cancel} disabled={request.busy}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="primary" disabled={request.busy}>
            {t('common.create')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
