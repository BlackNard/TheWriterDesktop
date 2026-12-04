import { IDEA_LIMIT } from '@shared/ideas'
import type { Novel } from '@shared/types'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useSingleFlight } from '../../components/useSingleFlight'
import { IdeaList, useIdeas } from '../../ideas/IdeaList'
import { newDraft, useIdeaDraft, type IdeaDraft } from '../../ideas/useIdeaDraft'

function Line(props: { initial: IdeaDraft; again: boolean; onSaved(): void }) {
  const { t } = useTranslation()
  const draft = useIdeaDraft(props.initial)
  const request = useSingleFlight()
  const input = useRef<HTMLInputElement>(null)
  const id = useId()

  useEffect(() => {
    if (props.again) input.current?.focus()
  }, [props.again])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!draft.text.trim()) return
    void request.run(async () => {
      await draft.finish()
      props.onSaved()
    })
  }

  return (
    <form className="capture-line" onSubmit={submit}>
      <label className="visually-hidden" htmlFor={id}>
        {t('capture.text')}
      </label>
      <input
        id={id}
        ref={input}
        type="text"
        dir="auto"
        maxLength={IDEA_LIMIT}
        placeholder={t('capture.placeholder')}
        value={draft.text}
        readOnly={request.busy}
        onChange={(event) => draft.change({ text: event.target.value })}
        onBlur={() => void draft.finish().catch(() => undefined)}
      />
      <button type="submit" disabled={request.busy}>
        {t('capture.save')}
      </button>
      {request.failure && (
        <p className="error" role="alert">
          {t(request.failure)}
        </p>
      )}
    </form>
  )
}

export function useCaptureLine() {
  const [line, setLine] = useState(() => ({ draft: newDraft(null), again: false }))
  return {
    ...line,
    next: () => setLine({ draft: newDraft(null), again: true })
  }
}

export function CaptureLine({ line }: { line: ReturnType<typeof useCaptureLine> }) {
  return <Line key={line.draft.id} initial={line.draft} again={line.again} onSaved={line.next} />
}

export function Inbox({ novels, typing }: { novels: Novel[]; typing: string }) {
  const { t } = useTranslation()
  const source = useIdeas()
  const id = useId()

  return (
    <aside className="inbox" aria-labelledby={id}>
      <h2 id={id}>{t('inbox.title')}</h2>
      <IdeaList
        source={source}
        shown={(idea) => idea.id !== typing}
        empty={t('inbox.empty')}
        where={(idea) =>
          novels.find((novel) => novel.id === idea.projectId)?.title ?? t('inbox.general')
        }
      />
      <p className="muted inbox-hint">{t('inbox.hint')}</p>
    </aside>
  )
}
