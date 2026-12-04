import { canContain } from './manuscript'
import type { ManuscriptItem } from './types'

export interface Place {
  parentId: string | null
  index: number
}

export type DropZone = 'before' | 'inside' | 'after'

export function childrenOf(
  items: readonly ManuscriptItem[],
  parentId: string | null
): ManuscriptItem[] {
  return items
    .filter((item) => item.parentId === parentId)
    .sort((first, second) => first.position - second.position)
}

export function chaptersOf(items: readonly ManuscriptItem[]): ManuscriptItem[] {
  return childrenOf(items, null).filter((item) => item.typeKey === 'chapter')
}

export function eventsOf(items: readonly ManuscriptItem[]): ManuscriptItem[] {
  return childrenOf(items, null).filter((item) => item.typeKey === 'event')
}

export function sequenceOf(items: readonly ManuscriptItem[]): ManuscriptItem[] {
  return childrenOf(items, null).filter((item) => family(item) === 'sequence')
}

export function groupsOf(items: readonly ManuscriptItem[]): ManuscriptItem[] {
  return childrenOf(items, null).filter((item) => item.typeKey === 'scenegroup')
}

function family(item: ManuscriptItem): string {
  return item.typeKey === 'scene' || item.typeKey === 'scenegroup' ? 'sequence' : item.typeKey
}

export function branchIds(items: readonly ManuscriptItem[], id: string): string[] {
  return [id, ...childrenOf(items, id).flatMap((child) => branchIds(items, child.id))]
}

export function wordsWithin(items: readonly ManuscriptItem[], id: string | null): number {
  const own = items.find((item) => item.id === id)?.wordCount ?? 0
  return childrenOf(items, id).reduce((total, child) => total + wordsWithin(items, child.id), own)
}

function find(items: readonly ManuscriptItem[], id: string | null): ManuscriptItem | undefined {
  return items.find((item) => item.id === id)
}

export function dropPlace(
  items: readonly ManuscriptItem[],
  draggedId: string,
  targetId: string,
  zone: DropZone
): Place | null {
  const dragged = find(items, draggedId)
  const target = find(items, targetId)
  if (!dragged || !target || branchIds(items, draggedId).includes(targetId)) return null
  const parentId = zone === 'inside' ? target.id : target.parentId
  if (!canContain(find(items, parentId)?.typeKey ?? null, dragged.typeKey)) return null
  const siblings = childrenOf(items, parentId).filter((item) => item.id !== draggedId)
  let index = siblings.length
  if (zone !== 'inside') {
    index = siblings.findIndex((item) => item.id === targetId) + (zone === 'after' ? 1 : 0)
  }
  const unchanged =
    parentId === dragged.parentId &&
    index === childrenOf(items, parentId).findIndex((item) => item.id === draggedId)
  return unchanged ? null : { parentId, index }
}

export function movedItems(
  items: readonly ManuscriptItem[],
  id: string,
  place: Place
): ManuscriptItem[] {
  const moved = find(items, id)
  if (!moved) return [...items]
  const siblings = childrenOf(items, place.parentId).filter((item) => item.id !== id)
  siblings.splice(place.index, 0, { ...moved, parentId: place.parentId })
  const placed = new Map(siblings.map((item, position) => [item.id, { ...item, position }]))
  return items.map((item) => placed.get(item.id) ?? item)
}

export function stepPlace(
  items: readonly ManuscriptItem[],
  id: string,
  step: 1 | -1
): Place | null {
  const item = find(items, id)
  if (!item) return null
  const siblings = childrenOf(items, item.parentId)
  const alike = siblings.filter((sibling) => family(sibling) === family(item))
  const neighbour = alike[alike.findIndex((sibling) => sibling.id === id) + step]
  if (!neighbour) return null
  return { parentId: item.parentId, index: siblings.indexOf(neighbour) }
}

