import { TASK_LIMIT } from '@shared/tasks'
import type { Task } from '@shared/types'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Icon } from '../../components/Icon'
import { errorKey } from '../../errors'
import { useTasksStore } from '../../state/tasksStore'
import { useTaskText } from './useTaskText'

const short = (text: string) => [...text.replace(/\s+/g, ' ').trim()].slice(0, 40).join('')

function TaskRow(props: {
  task: Task
  number: number
  onTick(done: boolean): Promise<void>
  onDelete(): void
}) {
  const { t, i18n } = useTranslation()
  const { task } = props
  const field = useTaskText(task)
  const box = useRef<HTMLInputElement>(null)
  const name = { text: short(task.text) }
  const remove = t('tasks.delete', name)

  async function tick(done: boolean) {
    await props.onTick(done)
    if (document.activeElement === document.body) box.current?.focus()
  }

  return (
    <li className={task.done ? 'task done' : 'task'}>
      <input
        ref={box}
        type="checkbox"
        aria-label={t('tasks.done', name)}
        checked={task.done}
        onChange={(event) => void tick(event.target.checked)}
      />
      <textarea
        className="task-text"
        aria-label={t('tasks.edit', { number: props.number.toLocaleString(i18n.language) })}
        dir="auto"
        rows={1}
        maxLength={TASK_LIMIT}
        {...field}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
          event.preventDefault()
          event.currentTarget.blur()
        }}
      />
      <button
        type="button"
        className="quiet"
        aria-label={remove}
        title={remove}
        onClick={props.onDelete}
      >
        <Icon name="trash-2" size={14} />
      </button>
    </li>
  )
}

export function TasksPanel({ projectId }: { projectId: string }) {
  const { t } = useTranslation()
  const { load, setDraft, addDraft, update, remove } = useTasksStore.getState()
  const tasks = useTasksStore((state) => (state.projectId === projectId ? state.tasks : null))
  const draft = useTasksStore((state) => state.drafts[projectId] ?? '')
  const [loadFailure, setLoadFailure] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [doomed, setDoomed] = useState<Task | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const reload = useCallback(async () => {
    try {
      await load(projectId)
      setLoadFailure(null)
    } catch (error) {
      setLoadFailure(errorKey(error))
    }
  }, [load, projectId])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => input.current?.focus(), [])

  useEffect(() => {
    if (!draft) setFailure((shown) => (shown === 'tasks.notAdded' ? null : shown))
  }, [draft])

  async function attempt(action: Promise<void>, message: string) {
    setFailure(null)
    try {
      await action
    } catch {
      setFailure(message)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void attempt(addDraft(projectId), 'tasks.notAdded')
  }

  return (
    <aside className="side-panel" aria-label={t('tasks.title')}>
      <h2>{t('tasks.title')}</h2>
      <form onSubmit={submit}>
        <input
          ref={input}
          type="text"
          className="panel-input"
          dir="auto"
          maxLength={TASK_LIMIT}
          aria-label={t('tasks.new')}
          placeholder={t('tasks.new')}
          value={draft}
          onChange={(event) => setDraft(projectId, event.target.value)}
        />
      </form>
      {failure && (
        <p className="banner error" role="alert">
          {t(failure)}
        </p>
      )}
      {loadFailure && (
        <ErrorBanner
          titleKey="tasks.loadFailed"
          reasonKey={loadFailure}
          onRetry={() => void reload()}
        />
      )}
      {tasks?.length === 0 && <p className="muted">{t('tasks.none')}</p>}
      {tasks && tasks.length > 0 && (
        <ul className="task-list">
          {tasks.map((task, index) => (
            <TaskRow
              key={task.id}
              task={task}
              number={index + 1}
              onTick={(done) => attempt(update(task.id, { done }), 'tasks.failed')}
              onDelete={() => setDoomed(task)}
            />
          ))}
        </ul>
      )}
      {doomed && (
        <ConfirmDialog
          title={t('tasks.deleteTitle')}
          confirmLabel={t('common.delete')}
          onConfirm={async () => {
            await remove(doomed.id)
            setDoomed(null)
            input.current?.focus()
          }}
          onCancel={() => setDoomed(null)}
        >
          <p dir="auto">{short(doomed.text)}</p>
        </ConfirmDialog>
      )}
    </aside>
  )
}
