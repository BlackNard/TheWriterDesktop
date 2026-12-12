import type { ManuscriptItem } from '@shared/types'
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { boardSpots, CARD, isPlaced, NUDGE, onBoard, type Spot } from './boardLayout'
import { EventArrows } from './EventArrows'
import { isField } from './grab'
import { PlanCard } from './PlanCard'
import type { useCards } from './useCards'

const ARROWS: Record<string, Spot> = {
  ArrowLeft: { x: -NUDGE, y: 0 },
  ArrowRight: { x: NUDGE, y: 0 },
  ArrowUp: { x: 0, y: -NUDGE },
  ArrowDown: { x: 0, y: NUDGE }
}

const BOARD_UNITS_PER_REM = 16

const ignore = () => undefined
const inRem = (units: number) => `${units / BOARD_UNITS_PER_REM}rem`
const unitsPerPixel = () =>
  BOARD_UNITS_PER_REM /
  (parseFloat(getComputedStyle(document.documentElement).fontSize) || BOARD_UNITS_PER_REM)
const rightToLeft = () => document.documentElement.dir === 'rtl'

interface Moving extends Spot {
  id: string
}

interface Grip {
  id: string
  pointer: Spot
  from: Spot
}

export function EventsBoard(props: { events: ManuscriptItem[]; cards: ReturnType<typeof useCards> }) {
  const { t } = useTranslation()
  const { events, cards } = props
  const update = useManuscriptStore((state) => state.update)
  const [moving, setMoving] = useState<Moving | null>(null)
  const [carried, setCarried] = useState<string | null>(null)
  const latest = useRef<Moving | null>(null)
  const grip = useRef<Grip | null>(null)
  const settling = useRef(new Set<string>())
  const spots = boardSpots(events)

  useEffect(() => {
    for (const event of events) {
      if (isPlaced(event) || settling.current.has(event.id)) continue
      settling.current.add(event.id)
      const spot = boardSpots(events).get(event.id)!
      void update(event.id, { boardX: spot.x, boardY: spot.y }).catch(ignore)
    }
  }, [events, update])

  const shown = (id: string): Spot => (moving?.id === id ? moving : spots.get(id)!)
  const current = (id: string): Spot => (latest.current?.id === id ? latest.current : spots.get(id)!)

  function show(next: Moving | null) {
    latest.current = next
    setMoving(next)
  }

  function keep(next: Moving) {
    void update(next.id, { boardX: next.x, boardY: next.y })
      .catch(ignore)
      .then(() => {
        if (latest.current === next) show(null)
      })
  }

  function shifted(id: string, from: Spot, by: Spot): Moving {
    return { id, x: onBoard(from.x + by.x), y: onBoard(from.y + by.y) }
  }

  function onKeyDown(event: KeyboardEvent, id: string) {
    const arrow = ARROWS[event.key]
    if (!arrow) return
    event.preventDefault()
    const from = current(id)
    const next = shifted(id, from, { x: rightToLeft() ? -arrow.x : arrow.x, y: arrow.y })
    if (next.x === from.x && next.y === from.y) return
    show(next)
    keep(next)
  }

  function onPointerDown(event: PointerEvent, id: string) {
    if (event.button !== 0 || isField(event.target)) return
    event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    grip.current = { id, pointer: { x: event.clientX, y: event.clientY }, from: current(id) }
  }

  function dragged(event: PointerEvent): Moving | null {
    const held = grip.current
    if (!held) return null
    const scale = unitsPerPixel()
    const across = (event.clientX - held.pointer.x) * scale
    return shifted(held.id, held.from, {
      x: rightToLeft() ? -across : across,
      y: (event.clientY - held.pointer.y) * scale
    })
  }

  function onPointerMove(event: PointerEvent) {
    const next = dragged(event)
    if (!next) return
    setCarried(next.id)
    show(next)
  }

  function onPointerUp(event: PointerEvent) {
    const next = dragged(event)
    const held = grip.current
    grip.current = null
    setCarried(null)
    if (!next || !held) return
    if (next.x === held.from.x && next.y === held.from.y) {
      show(null)
      return
    }
    show(next)
    keep(next)
  }

  const all = events.map((event) => shown(event.id))
  const size = {
    '--board-width': inRem(Math.max(0, ...all.map((spot) => spot.x)) + CARD.width * 2),
    '--board-height': inRem(Math.max(0, ...all.map((spot) => spot.y)) + CARD.height * 2)
  } as CSSProperties

  return (
    <div className="events-board">
      <ol aria-label={t('events.board')} style={size}>
        {events.map((event, index) => {
          const number = index + 1
          const spot = shown(event.id)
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
              carried={carried === event.id}
              style={{ '--card-x': inRem(spot.x), '--card-y': inRem(spot.y) } as CSSProperties}
              pointer={{
                onPointerDown: (pressed) => onPointerDown(pressed, event.id),
                onPointerMove,
                onPointerUp,
                onPointerCancel: () => {
                  grip.current = null
                  setCarried(null)
                  show(null)
                }
              }}
              handle={
                <button
                  type="button"
                  className="quiet board-handle"
                  aria-label={t('events.boardMove', { number })}
                  title={t('events.boardMove', { number })}
                  onKeyDown={(pressed) => onKeyDown(pressed, event.id)}
                >
                  <Icon name="grip-vertical" size={16} />
                </button>
              }
            />
          )
        })}
        <EventArrows />
      </ol>
    </div>
  )
}
