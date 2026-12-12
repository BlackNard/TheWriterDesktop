import type { Spot } from '@shared/boardLayout'
import { BOARD_LIMITS } from '@shared/ideaBoard'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { glide } from './glide'

const THRESHOLD = 4
const EDGE = 40
const SCROLL_STEP = 14
const CONTROLS = 'input, select, a, .board-chip, .board-tool'

const clamp = (value: number) => Math.min(BOARD_LIMITS.reach, Math.max(0, Math.round(value)))

const reducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

export interface Carried {
  id: string
  at: Spot
  target: Spot
  held: boolean
}

function follow(move: (event: PointerEvent) => void, end: (event: PointerEvent) => void) {
  const stop = (event: PointerEvent) => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', stop)
    window.removeEventListener('pointercancel', stop)
    end(event)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', stop)
  window.addEventListener('pointercancel', stop)
  return () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', stop)
    window.removeEventListener('pointercancel', stop)
  }
}

function edgeStep(position: number, start: number, end: number): number {
  if (end - start <= EDGE * 2) return 0
  if (position > end - EDGE) return SCROLL_STEP
  return position < start + EDGE ? -SCROLL_STEP : 0
}

export function useBoardDrag(
  view: RefObject<HTMLDivElement | null>,
  drop: (id: string, spot: Spot) => void
) {
  const [carried, setCarried] = useState<Carried | null>(null)
  const [panning, setPanning] = useState(false)
  const release = useRef<() => void>(() => undefined)
  const suppressClick = useRef(false)
  const dropped = useRef(drop)
  dropped.current = drop

  useEffect(() => () => release.current(), [])

  useEffect(() => {
    if (!carried) return undefined
    if (carried.at === carried.target) {
      if (!carried.held) setCarried(null)
      return undefined
    }
    const frame = requestAnimationFrame(() =>
      setCarried(
        (now) => now && { ...now, at: reducedMotion() ? now.target : glide(now.at, now.target) }
      )
    )
    return () => cancelAnimationFrame(frame)
  }, [carried])

  function grab(event: ReactPointerEvent<HTMLElement>, id: string, from: Spot) {
    if (event.button !== 0 || (event.target as Element).closest(CONTROLS)) return
    release.current()
    suppressClick.current = false
    const origin = { x: event.clientX, y: event.clientY }
    const scrolled = { x: view.current?.scrollLeft ?? 0, y: view.current?.scrollTop ?? 0 }
    let pointer = origin
    let moved = false
    let target = from
    let scrolling = 0

    const aim = () => {
      const x = from.x + pointer.x - origin.x + (view.current?.scrollLeft ?? 0) - scrolled.x
      const y = from.y + pointer.y - origin.y + (view.current?.scrollTop ?? 0) - scrolled.y
      target = { x: clamp(x), y: clamp(y) }
      setCarried((now) => ({
        id,
        at: reducedMotion() ? target : now?.id === id ? now.at : from,
        target,
        held: true
      }))
    }

    const scrollAtEdges = () => {
      const element = view.current
      if (element) {
        const box = element.getBoundingClientRect()
        const across = edgeStep(pointer.x, box.left, box.right)
        const down = edgeStep(pointer.y, box.top, box.bottom)
        if (across || down) {
          element.scrollLeft += across
          element.scrollTop += down
          aim()
        }
      }
      scrolling = requestAnimationFrame(scrollAtEdges)
    }

    const stop = follow(
      (next) => {
        pointer = { x: next.clientX, y: next.clientY }
        if (!moved && Math.hypot(pointer.x - origin.x, pointer.y - origin.y) < THRESHOLD) return
        if (!moved) {
          moved = true
          scrolling = requestAnimationFrame(scrollAtEdges)
        }
        aim()
      },
      () => {
        cancelAnimationFrame(scrolling)
        if (!moved) return
        suppressClick.current = true
        setCarried((now) => now && { ...now, held: false })
        if (target.x !== from.x || target.y !== from.y) dropped.current(id, target)
      }
    )
    release.current = () => {
      cancelAnimationFrame(scrolling)
      stop()
    }
  }

  function pan(event: ReactPointerEvent<HTMLElement>) {
    const element = view.current
    if (!element || event.button !== 0 || (event.target as Element).closest('article')) return
    event.preventDefault()
    release.current()
    const origin = { x: event.clientX, y: event.clientY }
    const scrolled = { x: element.scrollLeft, y: element.scrollTop }
    setPanning(true)
    release.current = follow(
      (next) => {
        element.scrollLeft = scrolled.x - (next.clientX - origin.x)
        element.scrollTop = scrolled.y - (next.clientY - origin.y)
      },
      () => setPanning(false)
    )
  }

  function swallowClick(event: { preventDefault(): void; stopPropagation(): void }) {
    if (!suppressClick.current) return
    suppressClick.current = false
    event.preventDefault()
    event.stopPropagation()
  }

  return { carried, panning, grab, pan, swallowClick }
}
