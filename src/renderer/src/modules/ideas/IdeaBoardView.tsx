import { autoSpots, BOARD_CARD as CARD, type Spot } from '@shared/boardLayout'
import { BOARD_LIMITS, type CardPatch, type IdeaBoard, type IdeaCard } from '@shared/ideaBoard'
import type { BibleEntry } from '@shared/types'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent
} from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getApi } from '../../api'
import { ErrorBanner } from '../../components/ErrorBanner'
import { Icon } from '../../components/Icon'
import { errorKey } from '../../errors'
import { useCommands } from '../../state/commandStore'
import { trackSave } from '../../state/flush'
import { useIdeasStore } from '../../state/ideasStore'
import { ColourSelect } from '../scenario/ColourSelect'

const MIN_BOARD = 460
const STEP = 20
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-STEP, 0],
  ArrowRight: [STEP, 0],
  ArrowUp: [0, -STEP],
  ArrowDown: [0, STEP]
}

const short = (text: string) => [...text.replace(/\s+/g, ' ').trim()].slice(0, 40).join('')

const clamp = (value: number) => Math.min(BOARD_LIMITS.reach, Math.max(0, Math.round(value)))

export function IdeaBoardView({ projectId }: { projectId: string }) {
  const { t } = useTranslation()
  const ideas = useIdeasStore((state) => state.ideas)
  const capture = useCommands((state) => state.capture)
  const [board, setBoard] = useState<IdeaBoard | null>(null)
  const [profiles, setProfiles] = useState<BibleEntry[]>([])
  const [loadFailure, setLoadFailure] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [dragged, setDragged] = useState<(Spot & { id: string }) | null>(null)
  const grip = useRef<Spot>({ x: 0, y: 0 })
  const [heights, setHeights] = useState<Record<string, number>>({})
  const measure = useCallback((id: string, height: number) => {
    setHeights((now) => (height > 0 && now[id] !== height ? { ...now, [id]: height } : now))
  }, [])

  const reload = useCallback(async () => {
    try {
      const [loaded, entries] = await Promise.all([
        getApi().board.get(projectId),
        getApi().bible.list(projectId)
      ])
      setBoard(loaded)
      setProfiles(entries.filter((entry) => entry.typeKey !== 'term'))
      setLoadFailure(null)
    } catch (error) {
      setLoadFailure(errorKey(error))
    }
  }, [projectId])

  useEffect(() => {
    void reload()
  }, [reload, ideas])

  async function change(action: Promise<IdeaBoard>) {
    setFailure(null)
    try {
      setBoard(await trackSave(action))
    } catch (error) {
      setFailure(errorKey(error))
    }
  }

  if (loadFailure) {
    return (
      <ErrorBanner
        titleKey="board.loadFailed"
        reasonKey={loadFailure}
        onRetry={() => void reload()}
      />
    )
  }
  if (!board) return <p role="status">{t('common.loading')}</p>
  if (board.cards.length === 0) return <p className="muted">{t('inbox.novelEmpty')}</p>

  const sizes = board.cards.map((card) => heights[card.id] ?? CARD.height)
  const auto = autoSpots(sizes)
  const placed = board.cards.map((card, index) => ({
    card,
    height: sizes[index],
    ...(dragged?.id === card.id
      ? { x: dragged.x, y: dragged.y }
      : { x: card.x ?? auto[index].x, y: card.y ?? auto[index].y })
  }))
  const byId = new Map(placed.map((entry) => [entry.card.id, entry]))
  const width = Math.max(...placed.map((entry) => entry.x)) + CARD.width + CARD.gap
  const height = Math.max(MIN_BOARD, ...placed.map((entry) => entry.y + entry.height + CARD.gap))
  const groups = [...new Set(board.cards.map((card) => card.group).filter(Boolean))].map((name) => {
    const members = placed.filter((entry) => entry.card.group === name)
    const left = Math.min(...members.map((entry) => entry.x)) - 12
    const top = Math.min(...members.map((entry) => entry.y)) - 28
    return {
      name,
      left,
      top,
      width: Math.max(...members.map((entry) => entry.x)) + CARD.width + 12 - left,
      height: Math.max(...members.map((entry) => entry.y + entry.height)) + 12 - top
    }
  })

  const move = (id: string, patch: CardPatch) => void change(getApi().board.place(id, patch))

  function onKeyDown(event: KeyboardEvent, id: string, from: Spot) {
    const step = ARROWS[event.key]
    if (!step) return
    event.preventDefault()
    move(id, { x: clamp(from.x + step[0]), y: clamp(from.y + step[1]) })
  }

  function onPointerDown(event: PointerEvent<HTMLElement>, id: string, from: Spot) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    grip.current = { x: event.clientX - from.x, y: event.clientY - from.y }
    setDragged({ id, x: from.x, y: from.y })
  }

  function onPointerMove(event: PointerEvent) {
    if (!dragged) return
    setDragged({
      id: dragged.id,
      x: clamp(event.clientX - grip.current.x),
      y: clamp(event.clientY - grip.current.y)
    })
  }

  function onPointerUp() {
    if (!dragged) return
    const { id, x, y } = dragged
    const before = byId.get(id)!.card
    setBoard({
      ...board!,
      cards: board!.cards.map((card) => (card.id === id ? { ...card, x, y } : card))
    })
    setDragged(null)
    if (before.x !== x || before.y !== y) move(id, { x, y })
  }

  return (
    <>
      <p className="muted">{t('board.hint')}</p>
      {failure && (
        <p className="banner error" role="alert">
          {t('workspace.saveFailed')} {t(failure)}
        </p>
      )}
      <div className="board-scroll" dir="ltr">
        <svg width={width} height={height} role="group" aria-label={t('board.title')}>
          {groups.map((group) => (
            <g key={group.name}>
              <rect
                className="board-group"
                x={group.left}
                y={group.top}
                width={group.width}
                height={group.height}
                rx={10}
              />
              <text className="board-group-name" x={group.left + 8} y={group.top + 18}>
                {group.name}
              </text>
            </g>
          ))}
          {board.links.map(([first, second]) => {
            const a = byId.get(first)
            const b = byId.get(second)
            if (!a || !b) return null
            return (
              <line
                key={`${first}:${second}`}
                className="board-link"
                x1={a.x + CARD.width / 2}
                y1={a.y + a.height / 2}
                x2={b.x + CARD.width / 2}
                y2={b.y + b.height / 2}
              />
            )
          })}
          {placed.map(({ card, x, y, height: tall }) => (
            <foreignObject
              key={card.id}
              className="board-slot"
              x={x - CARD.bleed}
              y={y - CARD.bleed}
              width={CARD.width + CARD.bleed * 2}
              height={tall + CARD.bleed * 2}
            >
              <Card
                card={card}
                dragging={dragged?.id === card.id}
                onHeight={measure}
                board={board}
                profiles={profiles}
                projectId={projectId}
                onEdit={() => {
                  const idea = ideas?.find((candidate) => candidate.id === card.id)
                  if (idea) capture(idea)
                }}
                onColour={(colour) => move(card.id, { colour })}
                onGroup={(group) => move(card.id, { group })}
                onLink={(other, on) => void change(getApi().board.link(card.id, other, on))}
                onTurn={(kind, owner) => void change(getApi().board.turn(card.id, kind, owner))}
                handle={{
                  onKeyDown: (event: KeyboardEvent) => onKeyDown(event, card.id, { x, y }),
                  onPointerDown: (event: PointerEvent<HTMLElement>) =>
                    onPointerDown(event, card.id, { x, y }),
                  onPointerMove,
                  onPointerUp
                }}
              />
            </foreignObject>
          ))}
        </svg>
      </div>
    </>
  )
}

function Card(props: {
  card: IdeaCard
  board: IdeaBoard
  profiles: BibleEntry[]
  projectId: string
  handle: object
  dragging: boolean
  onHeight(id: string, height: number): void
  onEdit(): void
  onColour(colour: IdeaCard['colour']): void
  onGroup(group: string): void
  onLink(other: string, on: boolean): void
  onTurn(kind: 'chapter' | 'scene' | 'character' | 'location' | 'note', owner: string | null): void
}) {
  const { t, i18n } = useTranslation()
  const { card } = props
  const name = { name: short(card.text) }
  const [group, setGroup] = useState<string | null>(null)
  const box = useRef<HTMLElement>(null)
  const { onHeight } = props

  useLayoutEffect(() => {
    const element = box.current
    if (!element) return undefined
    const report = () => onHeight(card.id, element.offsetHeight)
    report()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(report)
    observer.observe(element)
    return () => observer.disconnect()
  }, [card.id, onHeight])
  const linked = props.board.links
    .flatMap(([first, second]) =>
      first === card.id ? [second] : second === card.id ? [first] : []
    )
    .map((id) => props.board.cards.find((other) => other.id === id)!)
    .filter(Boolean)
  const others = props.board.cards.filter(
    (other) => other.id !== card.id && !linked.includes(other)
  )

  function saveGroup() {
    if (group !== null && group.trim() !== card.group) props.onGroup(group)
    setGroup(null)
  }

  const opening = card.became
    ? {
        chapter: `manuscript/${card.became.id}`,
        scene: 'plot/scenes',
        character: `bible/${card.became.id}`,
        location: `bible/${card.became.id}`,
        note: `bible/${card.became.id}`
      }[card.became.kind]
    : null

  const groupInput = (
    <input
      type="text"
      dir="auto"
      className="board-group-input"
      aria-label={t('board.groupOf', name)}
      placeholder={t('board.group')}
      maxLength={BOARD_LIMITS.group}
      value={group ?? card.group}
      onChange={(event) => setGroup(event.target.value)}
      onBlur={saveGroup}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
      }}
    />
  )

  return (
    <article
      ref={box}
      className={props.dragging ? 'board-card dragging' : 'board-card'}
      data-colour={card.colour}
      dir={i18n.dir()}
    >
      <button
        type="button"
        className="quiet board-handle"
        aria-label={t('board.move', name)}
        title={t('board.move', name)}
        {...props.handle}
      >
        <Icon name="grip-vertical" size={14} />
      </button>
      <button type="button" className="quiet board-text" dir="auto" onClick={props.onEdit}>
        <span>{card.text}</span>
      </button>
      {(card.group || linked.length > 0 || (card.became && opening)) && (
        <div className="board-meta">
          {card.group && groupInput}
          {linked.length > 0 && (
            <ul className="board-links">
              {linked.map((other) => {
                const label = t('board.disconnect', {
                  name: short(card.text),
                  other: short(other.text)
                })
                return (
                  <li key={other.id}>
                    <button
                      type="button"
                      className="quiet board-chip"
                      aria-label={label}
                      title={label}
                      onClick={() => props.onLink(other.id, false)}
                    >
                      <Icon name="link" size={12} />
                      <bdi>{short(other.text).slice(0, 14)}</bdi>
                      <Icon name="x" size={12} />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {card.became && opening && (
            <Link className="board-chip" to={`/project/${props.projectId}/${opening}`}>
              {t(`board.open.${card.became.kind}`)}
            </Link>
          )}
        </div>
      )}
      <div className="board-tools">
        <span className="board-tool" title={t('board.colourOf', name)}>
          <span className="board-swatch" aria-hidden="true" />
          <ColourSelect
            label={t('board.colourOf', name)}
            value={card.colour}
            onChange={props.onColour}
          />
        </span>
        <span className="board-tool" title={t('board.connect', name)}>
          <Icon name="link" size={15} />
          <select
            aria-label={t('board.connect', name)}
            value=""
            disabled={others.length === 0}
            onChange={(event) => {
              if (event.target.value) props.onLink(event.target.value, true)
            }}
          >
            <option value="">{t('board.connectChoose')}</option>
            {others.map((other) => (
              <option key={other.id} value={other.id}>
                {short(other.text)}
              </option>
            ))}
          </select>
        </span>
        {!card.became && (
          <span className="board-tool" title={t('board.turn', name)}>
            <Icon name="file-output" size={15} />
            <select
              aria-label={t('board.turn', name)}
              value=""
              onChange={(event) => {
                const [kind, owner] = event.target.value.split(':')
                if (!kind) return
                props.onTurn(kind as 'note', owner ?? null)
              }}
            >
              <option value="">{t('board.turnChoose')}</option>
              {(['chapter', 'scene', 'character', 'location'] as const).map((kind) => (
                <option key={kind} value={kind}>
                  {t(`board.kind.${kind}`)}
                </option>
              ))}
              {props.profiles.map((profile) => (
                <option key={profile.id} value={`note:${profile.id}`}>
                  {t('board.kind.note', { name: profile.title })}
                </option>
              ))}
            </select>
          </span>
        )}
        {!card.group && groupInput}
      </div>
    </article>
  )
}
