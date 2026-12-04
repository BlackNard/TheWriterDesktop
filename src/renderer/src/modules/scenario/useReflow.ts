import { useLayoutEffect, useRef } from 'react'

const MOVING = '[data-flow]'
const TIMING = { duration: 160, easing: 'ease-out' }

type Tops = Map<string, number>

function measure(): { element: HTMLElement; key: string; top: number }[] {
  return [...document.querySelectorAll<HTMLElement>(MOVING)].map((element) => ({
    element,
    key: element.dataset.flow!,
    top: element.getBoundingClientRect().top
  }))
}

export function finishReflow(): void {
  for (const { element } of measure()) {
    element.getAnimations?.().forEach((animation) => animation.finish())
  }
}

const stillPreferred = (): boolean =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

export function useReflow(order: string): () => void {
  const before = useRef<Tops | null>(null)

  useLayoutEffect(() => {
    const tops = before.current
    before.current = null
    if (!tops || stillPreferred()) return
    const now = measure()
    const shift = new Map<Element, number>()
    for (const { element, key, top } of now) {
      const old = tops.get(key)
      if (old !== undefined) shift.set(element, old - top)
    }
    for (const [element, distance] of shift) {
      const outer = element.parentElement?.closest(MOVING)
      const own = distance - (outer ? (shift.get(outer) ?? 0) : 0)
      if (Math.abs(own) < 1) continue
      element.animate?.([{ transform: `translateY(${own}px)` }, { transform: 'none' }], TIMING)
    }
  }, [order])

  return () => {
    before.current = new Map(measure().map(({ key, top }) => [key, top]))
  }
}
