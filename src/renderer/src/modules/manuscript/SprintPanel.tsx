import { SPRINT_LIMITS } from '@shared/sprints'
import type { Sprint } from '@shared/types'
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { ErrorBanner } from '../../components/ErrorBanner'
import { useSingleFlight } from '../../components/useSingleFlight'
import { errorKey } from '../../errors'
import { count, wholeNumber } from '../../screens/library/format'
import { retrySaves } from '../../state/autosave'
import { useSprintStore } from '../../state/sprintStore'
import { sprintWords } from './sprintText'

function Field(props: {
  label: string
  placeholder?: string
  value: string
  onChange(value: string): void
}) {
  const id = useId()
  return (
    <div className="sprint-field">
      <label htmlFor={id}>{props.label}</label>
      <input
        id={id}
        type="text"
        className="panel-input"
        inputMode="numeric"
        dir="auto"
        maxLength={7}
        placeholder={props.placeholder}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </div>
  )
}

function Result({ sprint }: { sprint: Sprint }) {
  const { t, i18n } = useTranslation()
  const key = sprint.targetWords ? 'sprint.wordsOfTarget' : 'sprint.words'
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <li className="sprint-result">
      <span>{sprintWords(t, i18n.language, key, sprint)}</span>
      <span className="muted">
        {t('sprint.length', { number: count(sprint.seconds / 60, i18n.language) })}
      </span>
      <span className="muted">{date.format(new Date(sprint.startedAt))}</span>
    </li>
  )
}

function Start({ projectId, onStarted }: { projectId: string; onStarted(): void }) {
  const { t } = useTranslation()
  const [minutes, setMinutes] = useState(String(SPRINT_LIMITS.minutes.initial))
  const [target, setTarget] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const starting = useSingleFlight()

  async function start() {
    const length = wholeNumber(minutes)
    const words = wholeNumber(target)
    const { min, max } = SPRINT_LIMITS.minutes
    if (length === null || length < min || length > max) return setProblem('sprint.minutesProblem')
    if (words === null || words > SPRINT_LIMITS.targetWords) {
      return setProblem('sprint.targetProblem')
    }
    if (!(await retrySaves())) return setProblem('sprint.notStarted')
    const { start: begin, load } = useSprintStore.getState()
    try {
      await begin(projectId, { minutes: length, targetWords: words })
    } catch (error) {
      void load()
      throw error
    }
    onStarted()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    setProblem(null)
    void starting.run(start)
  }

  const failure = problem ?? starting.failure

  return (
    <>
      <form className="sprint-form" onSubmit={submit}>
        <Field label={t('sprint.minutes')} value={minutes} onChange={setMinutes} />
        <Field
          label={t('sprint.target')}
          placeholder={t('sprint.optional')}
          value={target}
          onChange={setTarget}
        />
        <button type="submit" disabled={starting.busy}>
          {t('sprint.start')}
        </button>
      </form>
      {failure && (
        <p className="banner error" role="alert">
          {t(failure)}
        </p>
      )}
    </>
  )
}

export function SprintPanel({ projectId, onStarted }: { projectId: string; onStarted(): void }) {
  const { t } = useTranslation()
  const running = useSprintStore((state) => state.sprint !== null)
  const ended = useSprintStore((state) => state.ended)
  const [list, setList] = useState<Sprint[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<string | null>(null)
  const asked = useRef(0)

  const load = useCallback(async () => {
    const turn = ++asked.current
    try {
      const found = await getApi().sprints.list(projectId)
      if (turn !== asked.current) return
      setList(found)
      setLoadFailure(null)
    } catch (error) {
      if (turn === asked.current) setLoadFailure(errorKey(error))
    }
  }, [projectId])

  useEffect(() => {
    void load()
  }, [load, ended])

  return (
    <aside className="side-panel" aria-label={t('sprint.title')}>
      <h2>{t('sprint.title')}</h2>
      {running ? (
        <p className="muted">{t('sprint.running')}</p>
      ) : (
        <Start projectId={projectId} onStarted={onStarted} />
      )}
      <h3>{t('sprint.recent')}</h3>
      {loadFailure && (
        <ErrorBanner titleKey="sprint.loadFailed" reasonKey={loadFailure} onRetry={() => void load()} />
      )}
      {list?.length === 0 && <p className="muted">{t('sprint.none')}</p>}
      {list && list.length > 0 && (
        <ul className="sprint-list">
          {list.map((sprint) => (
            <Result key={sprint.id} sprint={sprint} />
          ))}
        </ul>
      )}
    </aside>
  )
}
