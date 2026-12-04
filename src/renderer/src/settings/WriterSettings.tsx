import { NOVEL_LIMITS } from '@shared/novel'
import type { Writer } from '@shared/types'
import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorBanner } from '../components/ErrorBanner'
import { useSingleFlight } from '../components/useSingleFlight'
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
  parse(text: string): Partial<Omit<Writer, 'photo'>> | null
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

function Photo({ photo }: { photo: string | null }) {
  const { t } = useTranslation()
  const setPhoto = useWriterStore((state) => state.setPhoto)
  const [problem, setProblem] = useState<string | null>(null)
  const request = useSingleFlight()
  const input = useRef<HTMLInputElement>(null)
  const id = useId()

  function send(file: File | null) {
    setProblem(null)
    if (file && file.size > NOVEL_LIMITS.coverBytes) {
      setProblem('settings.photoProblem')
      return
    }
    void request.run(async () => {
      try {
        await setPhoto(file && new Uint8Array(await file.arrayBuffer()))
      } catch (error) {
        const key = errorKey(error)
        setProblem(key === 'error.validation' ? 'settings.photoProblem' : key)
      }
    })
  }

  return (
    <div className="field photo-field">
      <label htmlFor={id}>{t('settings.photo')}</label>
      {photo && <img className="writer-photo" src={photo} alt={t('settings.photoShown')} />}
      <input
        id={id}
        ref={input}
        type="file"
        accept="image/png,image/jpeg"
        aria-disabled={request.busy}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) send(file)
        }}
      />
      {photo && (
        <button
          type="button"
          onClick={() => {
            input.current?.focus()
            send(null)
          }}
        >
          {t('settings.removePhoto')}
        </button>
      )}
      {problem && (
        <p className="error" role="alert">
          {t(problem)}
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
      <Photo photo={writer.photo} />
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
