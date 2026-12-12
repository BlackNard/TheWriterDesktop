import { NOVEL_LIMITS } from '@shared/novel'
import type { PageSize } from '@shared/pageSetup'
import type { Novel } from '@shared/types'
import { useId, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { checkTitle } from '../../components/checkTitle'
import { useSingleFlight } from '../../components/useSingleFlight'
import { errorKey } from '../../errors'
import { useLibraryStore } from '../../state/libraryStore'
import { wholeNumber } from './format'

type CoverDraft = File | null | undefined

function Cover(props: {
  novel: Novel
  draft: CoverDraft
  busy: boolean
  onDraft(draft: CoverDraft): void
  onProblem(problem: string | null): void
}) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const { draft } = props
  const removable = draft ? true : draft === undefined && props.novel.cover !== null

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    const tooBig = file !== undefined && file.size > NOVEL_LIMITS.coverBytes
    if (tooBig) event.target.value = ''
    props.onProblem(tooBig ? 'library.coverProblem' : null)
    props.onDraft(tooBig ? undefined : file)
  }

  function remove() {
    input.current!.value = ''
    input.current!.focus()
    props.onProblem(null)
    props.onDraft(draft ? undefined : null)
  }

  return (
    <div className="field">
      <label htmlFor={id}>{t('library.chooseCover')}</label>
      <input
        id={id}
        ref={input}
        type="file"
        accept="image/png,image/jpeg"
        disabled={props.busy}
        onChange={choose}
      />
      {removable && (
        <button type="button" disabled={props.busy} onClick={remove}>
          {t('library.removeCover')}
        </button>
      )}
      {draft === null && <p className="muted">{t('library.coverRemoved')}</p>}
    </div>
  )
}

export function NovelEditor({ novel, onDone }: { novel: Novel; onDone(): void }) {
  const { t } = useTranslation()
  const update = useLibraryStore((state) => state.update)
  const setCover = useLibraryStore((state) => state.setCover)
  const [cover, setDraft] = useState<CoverDraft>(undefined)
  const [form, setForm] = useState({
    title: novel.title,
    genre: novel.genre,
    period: novel.period,
    target: novel.targetWords ? String(novel.targetWords) : '',
    deadline: novel.deadline,
    summary: novel.summary,
    pageSize: novel.pageSize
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
    const { genre, period, deadline, summary, pageSize } = form
    void request.run(async () => {
      if (cover !== undefined) {
        try {
          await setCover(novel.id, cover && new Uint8Array(await cover.arrayBuffer()))
        } catch (error) {
          if (errorKey(error) !== 'error.validation') throw error
          setProblem('library.coverProblem')
          return
        }
      }
      await update(novel.id, { title: title.title, genre, period, targetWords, deadline, summary, pageSize })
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
        <div className="field">
          <label htmlFor={`${prefix}-pageSize`}>{t('library.pageSize')}</label>
          <select
            id={`${prefix}-pageSize`}
            value={form.pageSize}
            disabled={request.busy}
            onChange={(event) => setForm((now) => ({ ...now, pageSize: event.target.value as PageSize }))}
          >
            <option value="a4">{t('library.pageA4')}</option>
            <option value="letter">{t('library.pageLetter')}</option>
          </select>
        </div>
      </div>
      <div className="field">
        {label('summary', 'summary')}
        <textarea rows={3} dir="auto" maxLength={NOVEL_LIMITS.summary} {...bind('summary')} />
      </div>
      <Cover
        novel={novel}
        draft={cover}
        busy={request.busy}
        onDraft={setDraft}
        onProblem={setProblem}
      />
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
