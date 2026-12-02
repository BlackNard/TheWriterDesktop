import { childrenOf, dropPlace, type Place } from '@shared/outline'
import type { ManuscriptItem } from '@shared/types'
import { useRef, useState, type DragEvent } from 'react'

const DRAG_TYPE = 'application/x-thewriter-scene'

export interface SceneMark {
  id: string
  zone: 'before' | 'after' | 'inside'
}

export function placeAtEnd(items: ManuscriptItem[], parentId: string | null): Place {
  return { parentId, index: childrenOf(items, parentId).length }
}

export function useSceneDrag(items: ManuscriptItem[], move: (id: string, to: Place) => void) {
  const dragged = useRef<string | null>(null)
  const [mark, setMark] = useState<SceneMark | null>(null)

  function end() {
    dragged.current = null
    setMark(null)
  }

  function beside(event: DragEvent, target: ManuscriptItem) {
    const id = dragged.current
    if (!id || id === target.id) return null
    const box = event.currentTarget.getBoundingClientRect()
    const zone = (event.clientY - box.top) / box.height < 0.5 ? 'before' : 'after'
    const place = dropPlace(items, id, target.id, zone)
    return place && { id, place, mark: { id: target.id, zone } as SceneMark }
  }

  function into(key: string, parentId: string | null) {
    const id = dragged.current
    const scene = items.find((item) => item.id === id)
    if (!id || !scene || scene.parentId === parentId) return null
    return { id, place: placeAtEnd(items, parentId), mark: { id: key, zone: 'inside' } as SceneMark }
  }

  function over(event: DragEvent, found: ReturnType<typeof into>) {
    if (!found) {
      setMark(null)
      return
    }
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    if (mark?.id !== found.mark.id || mark.zone !== found.mark.zone) setMark(found.mark)
  }

  function drop(event: DragEvent, found: ReturnType<typeof into>) {
    if (!dragged.current) return
    event.preventDefault()
    end()
    if (found) move(found.id, found.place)
  }

  return {
    mark,
    start(event: DragEvent, id: string) {
      dragged.current = id
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData(DRAG_TYPE, id)
    },
    end,
    overScene: (event: DragEvent, target: ManuscriptItem) => over(event, beside(event, target)),
    dropOnScene: (event: DragEvent, target: ManuscriptItem) => drop(event, beside(event, target)),
    overList: (event: DragEvent, key: string, parentId: string | null) =>
      over(event, into(key, parentId)),
    dropOnList: (event: DragEvent, key: string, parentId: string | null) =>
      drop(event, into(key, parentId))
  }
}
