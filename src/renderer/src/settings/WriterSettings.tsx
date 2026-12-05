import { NOVEL_LIMITS } from '@shared/novel'
import type { Writer } from '@shared/types'
import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorBanner } from '../components/ErrorBanner'
import { errorKey } from '../errors'
import { wholeNumber } from '../screens/library/format'
import { flushSave, pendingValue, queueSave, useSaveStatus } from '../state/autosave'
import { useWriterStore } from '../state/writerStore'

function Field(props: {
  name: 'name' | 'dailyGoal'
  stored: string
  maxLength?: number
  inputMode?: 'numeric'
  whenFinished?: boolean
  parse(text: string): Partial<Writer> | null
}) {
  const { t } = useTranslation()
  const key = `writer:${props.name}`
  const [draft, setDraft] = useState<string | null>(() => pendingValue<string>(key) ?? null)
  const failed = useSaveStatus((state) => state.states[key] === 'failed')
  const update = useWriterStore((state) => state.update)
  const invalid = draft !== null && props.parse(draft) === null
  const id = useId()

  const unfinished = useRef<string | null>(null)
  const leave = useRef<() => void>(() => undefined)

  const queue = (value: string) =>
    queueSave(key, value, (latest) => update(props.parse(latest)!))

  function commit(): Promise<void> {
    const value = unfinished.current
    if (value !== null && props.parse(value) !== null) {
      unfinished.current = null
      queue(value)
    }
    return flushSave(key)
  }

  useEffect(() => {
    leave.current = () => void commit().catch(() => undefined)
  })

  useEffect(() => () => leave.current(), [])

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const { value } = event.target
    setDraft(value)
    if (props.whenFinished) unfinished.current = value
    else if (props.parse(value) !== null) queue(value)
  }

  function finish() {
    if (invalid) return
    void commit().then(
      () => setDraft(null),
      () => undefined
    )
  }

  return (
    <div className="field">
      <label htmlFor={id}>{t(`settings.${props.name}`)}</label>
      <input
        id={id}
        type="text"
        className="settings-text"
        dir="auto"
        maxLength={props.maxLength}
        inputMode={props.inputMode}
        value={draft ?? props.stored}
        onChange={onChange}
        onBlur={finish}
        onKeyDown={(event) => {
          if (event.key === 'Enter') finish()
        }}
      />
      {invalid && (
        <p className="error" role="alert">
          {t('settings.goalProblem')}
        </p>
      )}
      {failed && (
        <p className="error" role="alert">
          {t('settings.saveFailed')}
        </p>
      )}
    </div>
  )
}

const asName = (text: string) => ({ name: text })

function asGoal(text: string) {
  const dailyGoal = wholeNumber(text)
  return dailyGoal === null || dailyGoal > NOVEL_LIMITS.dailyGoal ? null : { dailyGoal }
}

export function WriterSettings() {
  const { t } = useTranslation()
  const writer = useWriterStore((state) => state.writer)
  const load = useWriterStore((state) => state.load)
  const [failure, setFailure] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      await load()
      setFailure(null)
    } catch (error) {
      setFailure(errorKey(error))
    }
  }, [load])

  useEffect(() => {
    void reload()
  }, [reload])

  if (!writer) {
    return failure ? (
      <ErrorBanner
        titleKey="settings.writerLoadFailed"
        reasonKey={failure}
        onRetry={() => void reload()}
      />
    ) : (
      <p role="status">{t('common.loading')}</p>
    )
  }

  return (
    <>
      <Field name="name" stored={writer.name} maxLength={NOVEL_LIMITS.name} parse={asName} />
      <Field
        name="dailyGoal"
        stored={writer.dailyGoal ? String(writer.dailyGoal) : ''}
        inputMode="numeric"
        whenFinished
        parse={asGoal}
      />
    </>
  )
}
