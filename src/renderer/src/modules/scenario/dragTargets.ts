import { childrenOf, dropPlace, type DropZone, type Place } from '@shared/outline'
import type { ManuscriptItem } from '@shared/types'

const MARKS = ['data-end', 'data-head', 'data-tail', 'data-card', 'data-label'] as const

const share = (element: Element, y: number): number => {
  const box = element.getBoundingClientRect()
  return (y - box.top) / box.height
}

const beside = (element: Element, y: number): DropZone =>
  share(element, y) < 0.5 ? 'before' : 'after'

export const isSettling = (element: Element): boolean =>
  (element.closest('[data-card], [data-label]')?.getAnimations?.().length ?? 0) > 0

export function placeUnder(
  items: readonly ManuscriptItem[],
  id: string,
  pointed: Element,
  y: number
): Place | null {
  const dragged = items.find((item) => item.id === id)
  if (!dragged) return null
  const label = dragged.typeKey === 'scenegroup'
  const selector = label
    ? '[data-end], [data-label], [data-card]'
    : MARKS.map((mark) => `[${mark}]`).join(', ')
  const target = pointed.closest(selector)
  if (!target) return null
  if (target.hasAttribute('data-end')) {
    const others = childrenOf(items, null).filter((item) => item.id !== id)
    return { parentId: null, index: others.length }
  }
  const group = target.getAttribute('data-head') ?? target.getAttribute('data-tail')
  if (group !== null && !label) {
    if (target.hasAttribute('data-tail')) {
      const others = childrenOf(items, group).filter((item) => item.id !== id)
      return { parentId: group, index: others.length }
    }
    if (share(target, y) < 1 / 3) return dropPlace(items, id, group, 'before')
    return { parentId: group, index: 0 }
  }
  const other = target.getAttribute('data-label') ?? target.getAttribute('data-card')
  return other === null ? null : dropPlace(items, id, other, beside(target, y))
}
