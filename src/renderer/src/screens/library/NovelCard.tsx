import { chaptersOf } from '@shared/outline'
import type { Novel } from '@shared/types'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { getApi } from '../../api'
import type { Arrival } from '../../commands/arrival'
import { Icon } from '../../components/Icon'
import { useSingleFlight } from '../../components/useSingleFlight'
import { trackSave } from '../../state/flush'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { count, note } from './format'
import { NovelEditor } from './NovelEditor'

const WRITE: Arrival = { write: true }

function Continue({ novel }: { novel: Novel }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const request = useSingleFlight()
  const base = `/project/${novel.id}/manuscript`

  if (novel.continueAt) {
    const { id, title, number } = novel.continueAt
    return (
      <Link className="novel-continue" to={`${base}/${id}`} state={WRITE}>
        {t('library.continue', { number, title })}
      </Link>
    )
  }

  async function writeFirst() {
    const { manuscript } = getApi()
    const existing = chaptersOf(await manuscript.list(novel.id))[0]
    const title = t('manuscript.defaultTitle.chapter', { number: 1 })
    const chapter =
      existing ??
      (await trackSave(manuscript.create(novel.id, { typeKey: 'chapter', parentId: null, title })))
    await useManuscriptStore.getState().load(novel.id)
    void navigate(`${base}/${chapter.id}`, { state: WRITE })
  }

  return (
    <>
      <button
        type="button"
        className="quiet novel-continue"
        disabled={request.busy}
        onClick={() => void request.run(writeFirst)}
      >
        {t('library.first')}
      </button>
      {request.failure && (
        <p className="error" role="alert">
          {t(request.failure)}
        </p>
      )}
    </>
  )
}

export function NovelCard(props: {
  novel: Novel
  today: string
  onOpen(): void
  onDelete(): void
}) {
  const { t, i18n } = useTranslation()
  const { novel } = props
  const [editing, setEditing] = useState(false)
  const editButton = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(false)
  const about = [novel.genre, novel.period].filter(Boolean)
  const words = count(novel.words, i18n.language)

  useEffect(() => {
    if (wasEditing.current && !editing) editButton.current?.focus()
    wasEditing.current = editing
  }, [editing])

  if (editing) {
    return (
      <li className="card novel editing">
        <NovelEditor novel={novel} onDone={() => setEditing(false)} />
      </li>
    )
  }

  const action = (key: 'edit' | 'delete', icon: string, onClick: () => void) => {
    const name = t(`library.${key}`, { title: novel.title })
    return (
      <button
        type="button"
        className="quiet"
        ref={key === 'edit' ? editButton : undefined}
        aria-label={name}
        title={name}
        onClick={onClick}
      >
        <Icon name={icon} size={16} />
      </button>
    )
  }

  return (
    <li className="card novel">
      <button type="button" className="card-open" onClick={props.onOpen}>
        <span className="novel-cover" aria-hidden="true">
          {novel.cover ? <img src={novel.cover} alt="" /> : [...novel.title][0]}
        </span>
        <span className="novel-names">
          <strong className="card-title" dir="auto">
            {novel.title}
          </strong>
          {about.length > 0 && (
            <span className="muted" dir="auto">
              {about.join(i18n.language === 'ar' ? '، ' : ', ')}
            </span>
          )}
        </span>
      </button>
      <div className="novel-progress">
        {novel.targetWords > 0 && (
          <progress
            aria-label={t('library.progress', { title: novel.title })}
            value={Math.min(novel.words, novel.targetWords)}
            max={novel.targetWords}
          />
        )}
        <span className="muted">
          {novel.targetWords > 0
            ? t('library.wordsOfTarget', {
                number: words,
                target: count(novel.targetWords, i18n.language)
              })
            : t('library.words', { number: words })}
        </span>
      </div>
      <p className="muted novel-note">{note(novel, props.today, t, i18n.language)}</p>
      <Continue novel={novel} />
      <div className="actions">
        {action('edit', 'pencil', () => setEditing(true))}
        {action('delete', 'trash-2', props.onDelete)}
      </div>
    </li>
  )
}
