import { eventsOf, stepPlace } from '@shared/outline'
import type { ManuscriptItem } from '@shared/types'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { EventsBoard } from './EventsBoard'
import { IconButton, PlanCard } from './PlanCard'
import { matches } from './planNotes'
import { SearchResults } from './SearchResults'
import { useCards } from './useCards'
import { usePlanDrag } from './usePlanDrag'

type Mode = 'sequence' | 'board'

const MODE_KEY = 'scenario.events'
const MODES: { id: Mode; icon: string }[] = [
  { id: 'sequence', icon: 'list' },
  { id: 'board', icon: 'layout-grid' }
]

function storedMode(): Mode {
  try {
    return localStorage.getItem(MODE_KEY) === 'board' ? 'board' : 'sequence'
  } catch {
    return 'sequence'
  }
}

function rememberMode(mode: Mode): void {
  try {
    localStorage.setItem(MODE_KEY, mode)
  } catch {
    return
  }
}

export function EventsView(props: { items: ManuscriptItem[] }) {
  const { t } = useTranslation()
  const { items, dragging } = usePlanDrag(props.items)
  const cards = useCards('events', items)
  const [mode, setMode] = useState<Mode>(storedMode)
  const [query, setQuery] = useState('')
  const events = eventsOf(items)

  const found = events
    .map((card, index) => ({ card, where: t('events.result', { number: index + 1 }) }))
    .filter(({ card }) => matches(card, query))

  function add() {
    setQuery('')
    const title = t('manuscript.defaultTitle.event', { number: events.length + 1 })
    cards.add({ typeKey: 'event', parentId: null, title })
  }

  return (
    <div className="plan">
      <div className="plan-toolbar">
        <button type="button" className="primary" onClick={add}>
          <Icon name="plus" size={16} />
          {t('events.add')}
        </button>
        <div className="view-switch" role="radiogroup" aria-label={t('events.mode')}>
          {MODES.map(({ id, icon }) => (
            <label key={id} title={t(`events.${id}`)}>
              <input
                type="radio"
                name="events-mode"
                className="visually-hidden"
                checked={mode === id}
                onChange={() => {
                  setMode(id)
                  rememberMode(id)
                }}
              />
              <Icon name={icon} size={16} />
              <span className="visually-hidden">{t(`events.${id}`)}</span>
            </label>
          ))}
        </div>
        <span className="plan-space" />
        <input
          type="search"
          dir="auto"
          aria-label={t('events.search')}
          placeholder={t('events.search')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {events.length === 0 && <p className="muted">{t('events.empty')}</p>}
      {query.trim() ? (
        <SearchResults
          found={found}
          onOpen={(id) => {
            setQuery('')
            cards.want(id)
          }}
        />
      ) : mode === 'board' ? (
        <EventsBoard events={events} cards={cards} />
      ) : (
        <ol className="plan-cards timeline" aria-label={t('events.list')}>
          {events.map((event, index) => {
            const number = index + 1
            return (
              <PlanCard
                key={event.id}
                kind="events"
                card={event}
                number={number}
                fresh={cards.added === event.id}
                wanted={cards.wanted === event.id}
                onFocused={cards.settle}
                onDelete={() => cards.discard(event, number)}
                dragging={dragging(event)}
                actions={
                  <>
                    <IconButton
                      label={t('events.moveUp', { number })}
                      icon="arrow-up"
                      disabled={!stepPlace(items, event.id, -1)}
                      onClick={() => cards.step(event.id, -1)}
                    />
                    <IconButton
                      label={t('events.moveDown', { number })}
                      icon="arrow-down"
                      disabled={!stepPlace(items, event.id, 1)}
                      onClick={() => cards.step(event.id, 1)}
                    />
                  </>
                }
              />
            )
          })}
        </ol>
      )}
      {cards.confirmation}
    </div>
  )
}
