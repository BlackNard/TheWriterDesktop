import { BLUEPRINTS } from '@shared/blueprints'
import type { Project } from '@shared/types'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectsStore } from '../state/projectsStore'
import { Icon } from './Icon'
import { checkTitle } from './checkTitle'
import { useSingleFlight } from './useSingleFlight'

function formatDate(value: string, language: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(date)
}

function RenameForm(props: { project: Project; onDone(): void }) {
  const { t } = useTranslation()
  const rename = useProjectsStore((state) => state.rename)
  const [title, setTitle] = useState(props.project.title)
  const [problem, setProblem] = useState<string | null>(null)
  const request = useSingleFlight()
  const field = useRef<HTMLInputElement>(null)
  const problemId = useId()
  const message = problem ?? request.failure

  useEffect(() => {
    field.current?.focus()
    field.current?.select()
  }, [])

  function submit(event: FormEvent) {
    event.preventDefault()
    const check = checkTitle(title)
    if ('problemKey' in check) {
      setProblem(check.problemKey)
      return
    }
    setProblem(null)
    if (check.title === props.project.title) {
      props.onDone()
      return
    }
    void request.run(async () => {
      await rename(props.project.id, check.title)
      props.onDone()
    })
  }

  function cancel() {
    if (!request.isRunning()) props.onDone()
  }

  return (
    <form
      className="rename"
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
        event.preventDefault()
        cancel()
      }}
      noValidate
    >
      <input
        type="text"
        dir="auto"
        ref={field}
        value={title}
        readOnly={request.busy}
        aria-label={t('library.renameLabel', { title: props.project.title })}
        aria-invalid={problem !== null}
        aria-describedby={message ? problemId : undefined}
        onChange={(event) => {
          setTitle(event.target.value)
          setProblem(null)
        }}
      />
      {message && (
        <p id={problemId} className="error" role="alert">
          {t(message)}
        </p>
      )}
      <div className="actions">
        <button type="button" onClick={cancel} disabled={request.busy}>
          {t('common.cancel')}
        </button>
        <button type="submit" className="primary" disabled={request.busy}>
          {t('common.save')}
        </button>
      </div>
    </form>
  )
}

export function ProjectCard(props: { project: Project; onOpen(): void; onDelete(): void }) {
  const { t, i18n } = useTranslation()
  const { project } = props
  const [renaming, setRenaming] = useState(false)
  const renameButton = useRef<HTMLButtonElement>(null)
  const wasRenaming = useRef(false)
  const icon = BLUEPRINTS.find((blueprint) => blueprint.id === project.blueprintId)?.icon ?? ''

  useEffect(() => {
    if (wasRenaming.current && !renaming) renameButton.current?.focus()
    wasRenaming.current = renaming
  }, [renaming])

  if (renaming) {
    return (
      <li className="card">
        <RenameForm project={project} onDone={() => setRenaming(false)} />
      </li>
    )
  }

  return (
    <li className="card">
      <button type="button" className="card-open" onClick={props.onOpen}>
        <Icon name={icon} size={28} />
        <strong className="card-title" dir="auto">
          {project.title}
        </strong>
        <span className="muted">{t(`blueprint.${project.blueprintId}.label`)}</span>
        <span className="muted">
          {t('library.updated', { date: formatDate(project.updatedAt, i18n.language) })}
        </span>
      </button>
      <div className="actions">
        <button
          type="button"
          ref={renameButton}
          aria-label={t('library.rename', { title: project.title })}
          title={t('library.rename', { title: project.title })}
          onClick={() => setRenaming(true)}
        >
          <Icon name="pencil" size={16} />
        </button>
        <button
          type="button"
          aria-label={t('library.delete', { title: project.title })}
          title={t('library.delete', { title: project.title })}
          onClick={props.onDelete}
        >
          <Icon name="trash-2" size={16} />
        </button>
      </div>
    </li>
  )
}
