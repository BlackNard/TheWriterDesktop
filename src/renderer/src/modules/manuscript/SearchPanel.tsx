import { findFolded, SEARCH_LIMITS } from '@shared/find'
import { chaptersOf } from '@shared/outline'
import type { ChapterMatches, ManuscriptItem } from '@shared/types'
import { Fragment, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getApi } from '../../api'
import { ErrorBanner } from '../../components/ErrorBanner'
import { errorKey } from '../../errors'
import { retrySaves } from '../../state/autosave'
import { useOutlineStore } from '../../state/outlineStore'
import type { Arrival } from '../../commands/arrival'
import { ChapterNumber } from './ChapterNumber'

const PAUSE_MS = 400

type Answer =
  | { query: string; hits: ChapterMatches[]; behind: boolean }
  | { query: string; failure: string }

function Marked({ text, query }: { text: string; query: string }) {
  const ranges = findFolded(text, query)
  const after = (index: number) => text.slice(ranges[index - 1]?.end ?? 0, ranges[index]?.start)
  return (
    <span>
      {ranges.map(({ start, end }, index) => (
        <Fragment key={start}>
          {after(index)}
          <mark>{text.slice(start, end)}</mark>
        </Fragment>
      ))}
      {after(ranges.length)}
    </span>
  )
}

function Hit(props: { hit: ChapterMatches; query: string; item: ManuscriptItem | undefined }) {
  const { t, i18n } = useTranslation()
  const { hit, query, item } = props
  if (!item) return null
  const to = `/project/${item.projectId}/manuscript/${hit.chapterId}`
  const hidden = hit.count - hit.matches.length
  const number = (value: number) => value.toLocaleString(i18n.language)
  return (
    <li className="search-hit">
      <Link to={to} className="search-chapter">
        <ChapterNumber number={hit.number} />{' '}
        <bdi>{hit.inTitle ? <Marked text={hit.title} query={query} /> : hit.title}</bdi>
      </Link>
      {hit.count > 0 && (
        <span className="muted">{t('search.matches', { number: number(hit.count) })}</span>
      )}
      {hit.matches.length > 0 && (
        <ul>
          {hit.matches.map(({ occurrence, before, match, after }) => (
            <li key={occurrence}>
              <Link
                to={to}
                state={{ find: { query, occurrence } } satisfies Arrival}
                className="search-snippet"
                dir={item.direction}
              >
                <span>
                  {before}
                  <mark>{match}</mark>
                  {after}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {hidden > 0 && <span className="muted">{t('search.more', { number: number(hidden) })}</span>}
    </li>
  )
}

export function SearchPanel({ projectId, items }: { projectId: string; items: ManuscriptItem[] }) {
  const { t } = useTranslation()
  const typed = useOutlineStore((state) => state.queries[projectId] ?? '')
  const setQuery = useOutlineStore((state) => state.setQuery)
  const [attempt, setAttempt] = useState(0)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const query = typed.trim()
  const chapters = chaptersOf(items)
    .map((chapter) => `${chapter.id} ${chapter.title}`)
    .join('\n')

  useEffect(() => input.current?.focus(), [])

  useEffect(() => {
    if (!query) {
      setAnswer(null)
      return
    }
    let current = true
    const look = async () => {
      const saved = await retrySaves()
      if (!current) return
      try {
        const hits = await getApi().manuscript.search(projectId, query)
        if (current) setAnswer({ query, hits, behind: !saved })
      } catch (error) {
        if (current) setAnswer({ query, failure: errorKey(error) })
      }
    }
    const timer = setTimeout(() => void look(), PAUSE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [projectId, query, attempt, chapters])

  const waiting = query !== '' && answer?.query !== query

  return (
    <aside className="side-panel" aria-label={t('search.title')}>
      <h2>{t('search.title')}</h2>
      <input
        ref={input}
        type="search"
        className="panel-input"
        dir="auto"
        maxLength={SEARCH_LIMITS.query}
        aria-label={t('search.input')}
        placeholder={t('search.input')}
        value={typed}
        onChange={(event) => setQuery(projectId, event.target.value)}
      />
      <p role="status" className="muted">
        {waiting
          ? t('search.searching')
          : answer && 'hits' in answer && answer.hits.length === 0 && t('search.none')}
      </p>
      {answer && 'behind' in answer && answer.behind && !waiting && (
        <p className="banner warning" role="alert">
          {t('search.behind')}
        </p>
      )}
      {answer && 'failure' in answer && !waiting && (
        <ErrorBanner
          titleKey="search.failed"
          reasonKey={answer.failure}
          onRetry={() => {
            setAnswer(null)
            setAttempt(attempt + 1)
          }}
        />
      )}
      {answer && 'hits' in answer && answer.hits.length > 0 && (
        <ul className="search-results" aria-label={t('search.results')}>
          {answer.hits.map((hit) => (
            <Hit
              key={hit.chapterId}
              hit={hit}
              query={answer.query}
              item={items.find((item) => item.id === hit.chapterId)}
            />
          ))}
        </ul>
      )}
    </aside>
  )
}
