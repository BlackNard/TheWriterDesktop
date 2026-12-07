import { PROFILE_FIELDS } from '@shared/profiles'
import { WRITING_PROMPTS } from '@shared/prompts'
import { foldForSearch } from '@shared/text'
import type { BibleEntry, BibleProfile, BibleType } from '@shared/types'
import { useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getApi } from '../../api'
import { errorKey } from '../../errors'
import { useIdeasStore } from '../../state/ideasStore'

type Shown = BibleType | 'ideas' | 'prompts'

const SHOWN: readonly Shown[] = ['character', 'location', 'term', 'ideas', 'prompts']

function Profile({ id }: { id: string }) {
  const { t } = useTranslation()
  const [profile, setProfile] = useState<BibleProfile | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    getApi()
      .bible.get(id)
      .then(
        (loaded) => current && setProfile(loaded),
        (error: unknown) => current && setFailure(errorKey(error))
      )
    return () => {
      current = false
    }
  }, [id])

  if (failure) return <p className="error">{t(failure)}</p>
  if (!profile) return <p role="status">{t('common.loading')}</p>
  const filled = PROFILE_FIELDS[profile.typeKey].filter((field) => (profile.fields[field.key] ?? '').trim() !== '')
  if (filled.length === 0) return <p className="muted">{t('biblePanel.empty')}</p>
  return (
    <dl className="panel-profile" dir={profile.direction}>
      {filled.map((field) => (
        <div key={field.key}>
          <dt>{t(`bible.field.${profile.typeKey}.${field.key}`)}</dt>
          <dd>{profile.fields[field.key]}</dd>
        </div>
      ))}
    </dl>
  )
}

function Profiles({ projectId, type }: { projectId: string; type: BibleType }) {
  const { t } = useTranslation()
  const [entries, setEntries] = useState<BibleEntry[] | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const searchId = useId()

  useEffect(() => {
    let current = true
    getApi()
      .bible.list(projectId)
      .then(
        (list) => current && setEntries(list),
        (error: unknown) => current && setFailure(errorKey(error))
      )
    return () => {
      current = false
    }
  }, [projectId])

  const shown = useMemo(() => {
    const wanted = foldForSearch(query.trim())
    return (entries ?? []).filter(
      (entry) => entry.typeKey === type && (wanted === '' || foldForSearch(entry.title).includes(wanted))
    )
  }, [entries, type, query])

  if (failure) return <p className="error">{t(failure)}</p>
  if (!entries) return <p role="status">{t('common.loading')}</p>
  return (
    <>
      <label htmlFor={searchId} className="visually-hidden">
        {t('biblePanel.filter')}
      </label>
      <input
        id={searchId}
        type="text"
        className="panel-input"
        dir="auto"
        placeholder={t('biblePanel.filter')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {shown.length === 0 && <p className="muted">{t('biblePanel.none')}</p>}
      <ul className="panel-list" aria-label={t(`bible.tab.${type}`)}>
        {shown.map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              aria-expanded={open === entry.id}
              onClick={() => setOpen(open === entry.id ? null : entry.id)}
            >
              <bdi>{entry.title}</bdi>
            </button>
            {open === entry.id && <Profile id={entry.id} />}
          </li>
        ))}
      </ul>
    </>
  )
}

function Ideas({ projectId }: { projectId: string }) {
  const { t } = useTranslation()
  const ideas = useIdeasStore((state) => state.ideas)
  const load = useIdeasStore((state) => state.load)
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => {
    load().catch((error: unknown) => setFailure(errorKey(error)))
  }, [load])

  if (failure) return <p className="error">{t(failure)}</p>
  if (!ideas) return <p role="status">{t('common.loading')}</p>
  const mine = ideas.filter((idea) => idea.text.trim() !== '' && (idea.projectId === projectId || idea.projectId === null))
  if (mine.length === 0) return <p className="muted">{t('biblePanel.noIdeas')}</p>
  return (
    <ul className="panel-list" aria-label={t('biblePanel.ideas')}>
      {mine.map((idea) => (
        <li key={idea.id}>
          <p dir="auto">{idea.text}</p>
        </li>
      ))}
    </ul>
  )
}

function Prompts() {
  const { t } = useTranslation()
  return (
    <ul className="panel-list" aria-label={t('biblePanel.prompts')}>
      {WRITING_PROMPTS.map((key) => (
        <li key={key}>
          <p>{t(`biblePanel.prompt.${key}`)}</p>
        </li>
      ))}
    </ul>
  )
}

export function BiblePanel({ projectId }: { projectId: string }) {
  const { t } = useTranslation()
  const [shown, setShown] = useState<Shown>('character')
  const selectId = useId()
  const label = (kind: Shown) =>
    kind === 'ideas' ? t('biblePanel.ideas') : kind === 'prompts' ? t('biblePanel.prompts') : t(`bible.tab.${kind}`)

  return (
    <aside className="side-panel" aria-label={t('biblePanel.title')}>
      <h2>{t('biblePanel.title')}</h2>
      <label htmlFor={selectId} className="visually-hidden">
        {t('biblePanel.show')}
      </label>
      <select id={selectId} value={shown} onChange={(event) => setShown(event.target.value as Shown)}>
        {SHOWN.map((kind) => (
          <option key={kind} value={kind}>
            {label(kind)}
          </option>
        ))}
      </select>
      {shown === 'ideas' ? (
        <Ideas projectId={projectId} />
      ) : shown === 'prompts' ? (
        <Prompts />
      ) : (
        <Profiles key={shown} projectId={projectId} type={shown} />
      )}
    </aside>
  )
}
