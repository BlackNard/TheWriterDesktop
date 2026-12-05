import { childrenOf, movedItems, type Place } from '@shared/outline'
import type { ManuscriptItem } from '@shared/types'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { createFloat, scrollerOf, scrollNearEdge, type Float } from './dragFloat'
import { isSettling, placeUnder } from './dragTargets'
import { isField } from './grab'
import type { Dragging } from './PlanCard'
import { finishReflow, useReflow } from './useReflow'

const SLACK = 6
const ignore = () => undefined

interface Preview {
  id: string
  place: Place
}

const originOf = (items: readonly ManuscriptItem[], id: string): Place | null => {
  const item = items.find((candidate) => candidate.id === id)
  if (!item) return null
  const index = childrenOf(items, item.parentId).findIndex((other) => other.id === id)
  return { parentId: item.parentId, index }
}

const samePlace = (first: Place, second: Place): boolean =>
  first.parentId === second.parentId && first.index === second.index

const orderOf = (items: readonly ManuscriptItem[]): string =>
  items.map((item) => `${item.id}:${item.parentId}:${item.position}`).join()

export function usePlanDrag(stored: ManuscriptItem[]) {
  const move = useManuscriptStore((state) => state.move)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [carried, setCarried] = useState<string | null>(null)
  const shown = preview ? movedItems(stored, preview.id, preview.place) : stored
  const remember = useReflow(orderOf(shown))
  const live = useRef({ stored, shown, preview, remember })
  const cancel = useRef<(() => void) | null>(null)

  useEffect(() => {
    live.current = { stored, shown, preview, remember }
  })

  useEffect(() => () => cancel.current?.(), [])

  function show(next: Preview | null) {
    live.current.remember()
    live.current.preview = next
    live.current.shown = next
      ? movedItems(live.current.stored, next.id, next.place)
      : live.current.stored
    setPreview(next)
  }

  function start(id: string, source: HTMLElement, from: { x: number; y: number }) {
    let float: Float | null = null
    let scroller: Element | null = null
    let at = from
    let frame = 0
    let drawn = 0
    let waiting = false

    function aim() {
      const pointed = document.elementFromPoint(at.x, at.y)
      if (!pointed) return
      waiting = isSettling(pointed)
      if (waiting) return
      const place = placeUnder(live.current.shown, id, pointed, at.y)
      const current = originOf(live.current.shown, id)
      if (place && current && !samePlace(current, place)) show({ id, place })
    }

    function roll(now: number) {
      const elapsed = drawn ? now - drawn : 0
      drawn = now
      const scrolled = scroller !== null && scrollNearEdge(scroller, at.y, elapsed)
      if (scrolled || waiting) aim()
      frame = requestAnimationFrame(roll)
    }

    function pointerMoved(event: PointerEvent) {
      at = { x: event.clientX, y: event.clientY }
      if (!float) {
        if (Math.hypot(at.x - from.x, at.y - from.y) < SLACK) return
        scroller = scrollerOf(source)
        float = createFloat(source, from.x, from.y)
        window.getSelection()?.removeAllRanges()
        setCarried(id)
        frame = requestAnimationFrame(roll)
      }
      float.follow(at.x, at.y)
      aim()
    }

    function finish() {
      window.removeEventListener('pointermove', pointerMoved)
      window.removeEventListener('pointerup', dropped)
      window.removeEventListener('pointercancel', abandoned)
      window.removeEventListener('blur', abandoned)
      window.removeEventListener('keydown', pressed, true)
      window.removeEventListener('scroll', scrolled, true)
      cancelAnimationFrame(frame)
      float?.remove()
      cancel.current = null
      setCarried(null)
    }

    function dropped() {
      const lifted = float !== null
      if (lifted && waiting) {
        finishReflow()
        aim()
      }
      finish()
      const next = live.current.preview
      if (!lifted || !next) return
      const origin = originOf(live.current.stored, next.id)
      if (!origin || samePlace(origin, next.place)) {
        show(null)
        return
      }
      void move(next.id, next.place)
        .catch(ignore)
        .then(() => {
          if (live.current.preview === next) show(null)
        })
    }

    function abandoned() {
      finish()
      show(null)
    }

    function pressed(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !float) return
      event.preventDefault()
      event.stopPropagation()
      abandoned()
    }

    function scrolled() {
      if (float) aim()
    }

    window.addEventListener('pointermove', pointerMoved)
    window.addEventListener('pointerup', dropped)
    window.addEventListener('pointercancel', abandoned)
    window.addEventListener('blur', abandoned)
    window.addEventListener('keydown', pressed, true)
    window.addEventListener('scroll', scrolled, true)
    cancel.current = finish
  }

  function dragging(target: ManuscriptItem): Dragging {
    return {
      lifted: preview?.id === target.id || carried === target.id,
      onGrab(event: ReactPointerEvent<HTMLElement>) {
        if (event.button !== 0 || isField(event.target) || cancel.current) return
        const source = event.currentTarget.closest('li')
        if (source) start(target.id, source, { x: event.clientX, y: event.clientY })
      }
    }
  }

  return { items: shown, carried, dragging }
}
