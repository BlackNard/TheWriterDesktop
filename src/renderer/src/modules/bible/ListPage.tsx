import { BIBLE_TYPES } from '@shared/bible'
import type { BibleEntry, BibleType } from '@shared/types'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { errorKey } from '../../errors'
import { useBibleStore } from '../../state/bibleStore'
import { Glossary } from './Glossary'
import { rowsOf, sorted } from './order'
import { useFound } from './useFound'
import { useGlide } from './useGlide'
import { VaultImport } from './VaultImport'

const ICONS: Record<BibleType, string> = {
  character: 'user-round',
  location: 'map-pin',
  term: 'book-a'
}

const initial = (title: string) => [...title.trim()][0]?.toLocaleUpperCase() ?? '?'

export function ListPage(props: {
  projectId: string
  title: ReactNode
  entries: BibleEntry[]
  kind: BibleType
  onKind(kind: BibleType): void
  onImported(): void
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
  const kindList = useRef<HTMLDivElement>(null)
  useGlide(kindList, kind)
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

  function card(entry: BibleEntry, regions: BibleEntry[] = []) {
    return (
      <li key={entry.id} className="bw-card-item">
        <Link to={`/project/${projectId}/bible/${entry.id}`} className="bw-card" aria-label={entry.title}>
          <span className="bw-avatar" aria-hidden="true">
            {initial(entry.title)}
          </span>
          <span className="bw-card-body">
            <bdi className="bw-card-title">{entry.title}</bdi>
            <span className="bw-card-kind">
              <Icon name={ICONS[entry.typeKey]} size={13} />
              {t(`bible.kind.${entry.typeKey}`)}
            </span>
          </span>
        </Link>
        {regions.length > 0 && (
          <ul className="bw-regions">
            {regions.map((region) => (
              <li key={region.id}>
                <Link to={`/project/${projectId}/bible/${region.id}`} className="bw-region">
                  <Icon name="map-pin" size={13} />
                  <bdi>{region.title}</bdi>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </li>
    )
  }

  const matches =
    found && found !== 'failed'
      ? sorted(
          entries.filter((entry) => found.has(entry.id)),
          i18n.language
        )
      : []
  const rows = rowsOf(entries, kind, i18n.language)
  const terms = sorted(
    entries.filter((entry) => entry.typeKey === 'term'),
    i18n.language
  )
  const total = entries.filter((entry) => entry.typeKey === kind).length

  return (
    <div className="bw-page">
      <header className="bw-head">
        <div className="bw-head-title">
          <Icon name="book-marked" size={22} />
          <h1>{props.title}</h1>
          <span className="bw-count">{total}</span>
        </div>
        <div className="bw-head-actions">
          <VaultImport projectId={projectId} entries={entries} onDone={props.onImported} />
          <Link className="wbtn wbtn-secondary wbtn-md" to={`/project/${projectId}/bible/map`}>
            <Icon name="users" size={16} />
            {t('bible.openMap')}
          </Link>
          <Link className="wbtn wbtn-secondary wbtn-md" to={`/project/${projectId}/bible/graph`}>
            <Icon name="network" size={16} />
            {t('bible.openGraph')}
          </Link>
          {!adding && (
            <Button variant="primary" onClick={() => setAdding(true)}>
              <Icon name="plus" size={16} />
              {t(`bible.new.${kind}`)}
            </Button>
          )}
        </div>
      </header>
      <div
        ref={kindList}
        role="tablist"
        aria-label={t('bible.kinds')}
        className="bw-kinds"
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
          const rtl = document.documentElement.dir === 'rtl'
          const at = BIBLE_TYPES.indexOf(kind)
          let next = at
          if (event.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) next = (at + 1) % BIBLE_TYPES.length
          else if (event.key === (rtl ? 'ArrowRight' : 'ArrowLeft'))
            next = (at - 1 + BIBLE_TYPES.length) % BIBLE_TYPES.length
          else if (event.key === 'Home') next = 0
          else if (event.key === 'End') next = BIBLE_TYPES.length - 1
          else return
          event.preventDefault()
          setAdding(false)
          setName('')
          props.onKind(BIBLE_TYPES[next])
          document.getElementById(`bw-kind-${BIBLE_TYPES[next]}`)?.focus()
        }}
      >
        {BIBLE_TYPES.map((type) => (
          <button
            key={type}
            id={`bw-kind-${type}`}
            type="button"
            role="tab"
            tabIndex={kind === type ? 0 : -1}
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
      <div className="bw-search">
        <Icon name="search" size={16} />
        <input
          type="search"
          aria-label={t('bible.search')}
          placeholder={t('bible.search')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {adding && (
        <form className="bw-add" onSubmit={(event) => void add(event)}>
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
          <Button type="submit" variant="primary" disabled={busy || name.trim() === ''}>
            {t('bible.add')}
          </Button>
          <Button
            onClick={() => {
              setAdding(false)
              setName('')
            }}
          >
            {t('common.cancel')}
          </Button>
        </form>
      )}
      {failure && (
        <p className="bw-error" role="alert">
          {t(failure)}
        </p>
      )}
      {found === 'failed' && (
        <p className="bw-error" role="alert">
          {t('bible.searchFailed')}
        </p>
      )}
      {found && found !== 'failed' ? (
        matches.length === 0 ? (
          <p className="muted bw-empty" role="status">
            {t('bible.noMatches')}
          </p>
        ) : (
          <ul className="bw-grid" aria-label={t('bible.results')}>
            {matches.map((entry) => card(entry))}
          </ul>
        )
      ) : rows.length === 0 ? (
        <div className="bw-empty">
          <Icon name={ICONS[kind]} size={36} />
          <p>{t(`bible.empty.${kind}`)}</p>
        </div>
      ) : kind === 'term' ? (
        <Glossary entries={terms} label={t('bible.tab.term')} />
      ) : (
        <ul className="bw-grid" aria-label={t(`bible.tab.${kind}`)}>
          {rows.map(({ entry, regions }) => card(entry, regions))}
        </ul>
      )}
    </div>
  )
}
