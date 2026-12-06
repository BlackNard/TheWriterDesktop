import type { BibleEntry, BibleType } from '@shared/types'
import { BIBLE_TYPES } from '@shared/bible'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { getApi } from '../../api'
import { Icon } from '../../components/Icon'
import { errorKey } from '../../errors'
import { useBibleStore } from '../../state/bibleStore'
import { rowsOf, sorted } from './order'

const PAUSE_MS = 250
const ICONS: Record<BibleType, string> = {
  character: 'user-round',
  location: 'map-pin',
  term: 'book-a'
}

function useFound(projectId: string, query: string): Set<string> | null | 'failed' {
  const [answer, setAnswer] = useState<{ query: string; ids: Set<string> | 'failed' } | null>(null)
  const typed = query.trim()
  useEffect(() => {
    if (typed === '') return
    let current = true
    const timer = setTimeout(() => {
      getApi()
        .bible.search(projectId, typed)
        .then(
          (ids) => current && setAnswer({ query: typed, ids: new Set(ids) }),
          () => current && setAnswer({ query: typed, ids: 'failed' })
        )
    }, PAUSE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [projectId, typed])
  if (typed === '') return null
  return answer?.query === typed ? answer.ids : new Set()
}

export function EntryList(props: {
  projectId: string
  entries: BibleEntry[]
  selectedId: string | undefined
  kind: BibleType
  onKind(kind: BibleType): void
}) {
  const { t, i18n } = useTranslation()
  const { projectId, entries, kind } = props
  const create = useBibleStore((state) => state.create)
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const nameBox = useRef<HTMLInputElement>(null)
  const found = useFound(projectId, query)

  useEffect(() => {
    if (adding) nameBox.current?.focus()
  }, [adding])

  async function add(event: FormEvent) {
    event.preventDefault()
    if (busy || name.trim() === '') return
    setBusy(true)
    setFailure(null)
    try {
      const id = await create({ typeKey: kind, parentId: null, title: name })
      setName('')
      setAdding(false)
      void navigate(`/project/${projectId}/bible/${id}`)
    } catch (error) {
      setFailure(errorKey(error))
    } finally {
      setBusy(false)
    }
  }

  function entryLink(entry: BibleEntry, regions: BibleEntry[] = []) {
    const selected = entry.id === props.selectedId
    return (
      <li key={entry.id}>
        <Link
          to={`/project/${projectId}/bible/${entry.id}`}
          aria-current={selected ? 'page' : undefined}
          className="bible-entry"
        >
          <Icon name={ICONS[entry.typeKey]} size={16} />
          <bdi>{entry.title}</bdi>
        </Link>
        {regions.length > 0 && (
          <ul className="bible-entries bible-regions">
            {regions.map((region) => entryLink(region))}
          </ul>
        )}
      </li>
    )
  }

  const matches =
    found && found !== 'failed' ? sorted(entries.filter((entry) => found.has(entry.id)), i18n.language) : []
  const rows = rowsOf(entries, kind, i18n.language)

  return (
    <aside className="bible-list" aria-label={t('bible.profiles')}>
      <div role="tablist" aria-label={t('bible.kinds')} className="bible-tabs">
        {BIBLE_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            role="tab"
            aria-selected={kind === type}
            onClick={() => {
              setAdding(false)
              setName('')
              props.onKind(type)
            }}
          >
            {t(`bible.tab.${type}`)}
          </button>
        ))}
      </div>
      <input
        type="search"
        aria-label={t('bible.search')}
        placeholder={t('bible.search')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {adding ? (
        <form className="inline-form" onSubmit={(event) => void add(event)}>
          <input
            ref={nameBox}
            type="text"
            aria-label={t('bible.newName')}
            value={name}
            maxLength={200}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation()
                setAdding(false)
                setName('')
              }
            }}
          />
          <button type="submit" className="primary" disabled={busy || name.trim() === ''}>
            {t('bible.add')}
          </button>
        </form>
      ) : (
        <button type="button" className="primary" onClick={() => setAdding(true)}>
          <Icon name="plus" size={16} />
          {t(`bible.new.${kind}`)}
        </button>
      )}
      {failure && (
        <p className="error" role="alert">
          {t(failure)}
        </p>
      )}
      {found === 'failed' && (
        <p className="error" role="alert">
          {t('bible.searchFailed')}
        </p>
      )}
      {found && found !== 'failed' ? (
        matches.length === 0 ? (
          <p className="muted" role="status">
            {t('bible.noMatches')}
          </p>
        ) : (
          <ul className="bible-entries" aria-label={t('bible.results')}>
            {matches.map((entry) => entryLink(entry))}
          </ul>
        )
      ) : rows.length === 0 ? (
        <p className="muted">{t(`bible.empty.${kind}`)}</p>
      ) : (
        <ul className="bible-entries" aria-label={t(`bible.tab.${kind}`)}>
          {rows.map(({ entry, regions }) => entryLink(entry, regions))}
        </ul>
      )}
    </aside>
  )
}
