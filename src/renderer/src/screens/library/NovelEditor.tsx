import { NOVEL_LIMITS } from '@shared/novel'
import type { Novel } from '@shared/types'
import { useId, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { checkTitle } from '../../components/checkTitle'
import { useSingleFlight } from '../../components/useSingleFlight'
import { errorKey } from '../../errors'
import { useLibraryStore } from '../../state/libraryStore'
import { wholeNumber } from './format'

function Cover({ novel }: { novel: Novel }) {
  const { t } = useTranslation()
  const setCover = useLibraryStore((state) => state.setCover)
  const [problem, setProblem] = useState<string | null>(null)
  const request = useSingleFlight()
  const id = useId()

  function send(read: () => Promise<Uint8Array | null>) {
    setProblem(null)
    void request.run(async () => {
      try {
        await setCover(novel.id, await read())
      } catch (error) {
        const key = errorKey(error)
        setProblem(key === 'error.validation' ? 'library.coverProblem' : key)
      }
    })
  }

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > NOVEL_LIMITS.coverBytes) {
      setProblem('library.coverProblem')
      return
    }
    send(async () => new Uint8Array(await file.arrayBuffer()))
  }

  return (
    <div className="field">
      <label htmlFor={id}>{t('library.chooseCover')}</label>
      <input
        id={id}
        type="file"
        accept="image/png,image/jpeg"
        disabled={request.busy}
        onChange={choose}
      />
      {novel.cover && (
        <button type="button" disabled={request.busy} onClick={() => send(async () => null)}>
          {t('library.removeCover')}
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

export function NovelEditor({ novel, onDone }: { novel: Novel; onDone(): void }) {
  const { t } = useTranslation()
  const update = useLibraryStore((state) => state.update)
  const [form, setForm] = useState({
    title: novel.title,
    genre: novel.genre,
    period: novel.period,
    target: novel.targetWords ? String(novel.targetWords) : '',
    deadline: novel.deadline,
    summary: novel.summary
  })
  const [problem, setProblem] = useState<string | null>(null)
  const request = useSingleFlight()
  const prefix = useId()
  const message = problem ?? request.failure

  const bind = (name: keyof typeof form) => ({
    id: `${prefix}-${name}`,
    value: form[name],
    readOnly: request.busy,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { value } = event.target
      setForm((now) => ({ ...now, [name]: value }))
      setProblem(null)
    }
  })
  const label = (name: keyof typeof form, key: string) => (
    <label htmlFor={`${prefix}-${name}`}>{t(`library.${key}`)}</label>
  )

  function submit(event: FormEvent) {
    event.preventDefault()
    const title = checkTitle(form.title)
    if ('problemKey' in title) {
      setProblem(title.problemKey)
      return
    }
    const targetWords = wholeNumber(form.target)
    if (targetWords === null || targetWords > NOVEL_LIMITS.targetWords) {
      setProblem('library.targetProblem')
      return
    }
    setProblem(null)
    const { genre, period, deadline, summary } = form
    void request.run(async () => {
      await update(novel.id, { title: title.title, genre, period, targetWords, deadline, summary })
      onDone()
    })
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (!request.isRunning()) onDone()
  }

  return (
    <form
      className="novel-editor"
      aria-label={t('library.editing', { title: novel.title })}
      onSubmit={submit}
      onKeyDown={onKeyDown}
      noValidate
    >
      <div className="field">
        {label('title', 'titleLabel')}
        <input type="text" dir="auto" autoFocus {...bind('title')} />
      </div>
      <div className="novel-editor-pair">
        <div className="field">
          {label('genre', 'genre')}
          <input type="text" dir="auto" maxLength={NOVEL_LIMITS.genre} {...bind('genre')} />
        </div>
        <div className="field">
          {label('period', 'period')}
          <input type="text" dir="auto" maxLength={NOVEL_LIMITS.period} {...bind('period')} />
        </div>
        <div className="field">
          {label('target', 'target')}
          <input type="text" inputMode="numeric" {...bind('target')} />
        </div>
        <div className="field">
          {label('deadline', 'deadline')}
          <input type="date" {...bind('deadline')} />
        </div>
      </div>
      <div className="field">
        {label('summary', 'summary')}
        <textarea rows={3} dir="auto" maxLength={NOVEL_LIMITS.summary} {...bind('summary')} />
      </div>
      <Cover novel={novel} />
      {message && (
        <p className="error" role="alert">
          {t(message)}
        </p>
      )}
      <div className="actions">
        <button type="button" disabled={request.busy} onClick={onDone}>
          {t('common.cancel')}
        </button>
        <button type="submit" className="primary" disabled={request.busy}>
          {t('common.save')}
        </button>
      </div>
    </form>
  )
}
