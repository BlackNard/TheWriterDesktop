import type { LayoutTemplate } from '@shared/types'
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { checkTitle } from '../components/checkTitle'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ErrorBanner } from '../components/ErrorBanner'
import { Icon } from '../components/Icon'
import { useSingleFlight } from '../components/useSingleFlight'
import { errorKey } from '../errors'
import { useToasts } from '../state/toasts'
import { useWorkspaceStore } from '../state/workspaceStore'

const NAME_PROBLEMS: Record<string, string> = {
  'titleProblem.required': 'templates.nameRequired',
  'titleProblem.tooLong': 'templates.nameTooLong'
}

interface Pending {
  action: 'apply' | 'delete'
  template: LayoutTemplate
}

export function TemplatesPanel() {
  const { t } = useTranslation()
  const templates = useWorkspaceStore((state) => state.templates)
  const loadTemplates = useWorkspaceStore((state) => state.loadTemplates)
  const saveTemplate = useWorkspaceStore((state) => state.saveTemplate)
  const applyTemplate = useWorkspaceStore((state) => state.applyTemplate)
  const deleteTemplate = useWorkspaceStore((state) => state.deleteTemplate)
  const [loadFailure, setLoadFailure] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [refocus, setRefocus] = useState(false)
  const saving = useSingleFlight()
  const field = useRef<HTMLInputElement>(null)
  const headingId = useId()
  const problemId = useId()
  const message = problem ?? saving.failure

  const reload = useCallback(async () => {
    try {
      await loadTemplates()
      setLoadFailure(null)
    } catch (error) {
      setLoadFailure(errorKey(error))
    }
  }, [loadTemplates])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (!refocus) return
    field.current?.focus()
    setRefocus(false)
  }, [refocus])

  const nameOf = (template: LayoutTemplate) =>
    template.builtIn ? t(template.name) : template.name

  function submit(event: FormEvent) {
    event.preventDefault()
    const check = checkTitle(name)
    if ('problemKey' in check) {
      setProblem(NAME_PROBLEMS[check.problemKey])
      return
    }
    setProblem(null)
    void saving.run(async () => {
      await saveTemplate(check.title)
      setName('')
      useToasts.getState().show(t('templates.saved'))
    })
  }

  async function confirm({ action, template }: Pending) {
    if (action === 'apply') {
      await applyTemplate(template.id)
      setPending(null)
      return
    }
    await deleteTemplate(template.id)
    setPending(null)
    setRefocus(true)
  }

  return (
    <section className="panel" aria-labelledby={headingId}>
      <h2 id={headingId}>{t('templates.heading')}</h2>
      {loadFailure && (
        <ErrorBanner
          titleKey="templates.loadFailed"
          reasonKey={loadFailure}
          onRetry={() => void reload()}
        />
      )}
      <ul className="rows">
        {templates.map((template) => (
          <li key={template.id} className="template-row">
            <bdi>{nameOf(template)}</bdi>
            <div className="row-actions">
              <button
                type="button"
                aria-label={t('templates.apply', { name: nameOf(template) })}
                onClick={() => setPending({ action: 'apply', template })}
              >
                {t('templates.applyShort')}
              </button>
              {!template.builtIn && (
                <button
                  type="button"
                  aria-label={t('templates.delete', { name: template.name })}
                  title={t('templates.delete', { name: template.name })}
                  onClick={() => setPending({ action: 'delete', template })}
                >
                  <Icon name="trash-2" size={16} />
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <form className="inline-form" onSubmit={submit} noValidate>
        <input
          type="text"
          dir="auto"
          ref={field}
          value={name}
          readOnly={saving.busy}
          aria-label={t('templates.nameLabel')}
          placeholder={t('templates.nameLabel')}
          aria-invalid={problem !== null}
          aria-describedby={message ? problemId : undefined}
          onChange={(event) => {
            setName(event.target.value)
            setProblem(null)
          }}
        />
        <button type="submit" disabled={saving.busy}>
          {t('templates.save')}
        </button>
      </form>
      {message && (
        <p id={problemId} className="error" role="alert">
          {t(message)}
        </p>
      )}
      {pending && (
        <ConfirmDialog
          title={t(`templates.${pending.action}Heading`)}
          confirmLabel={t(`templates.${pending.action}Confirm`)}
          onConfirm={() => confirm(pending)}
          onCancel={() => setPending(null)}
        >
          <p>
            <strong>
              <bdi>{nameOf(pending.template)}</bdi>
            </strong>
          </p>
          <p>{t(`templates.${pending.action}Warning`)}</p>
        </ConfirmDialog>
      )}
    </section>
  )
}
