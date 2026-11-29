import { dropPlace, type DropZone, type Place } from '@shared/outline'
import type { ManuscriptItem } from '@shared/types'
import { useRef, useState, type DragEvent } from 'react'
import type { DropMark, View } from './Node'

const DRAG_TYPE = 'application/x-thewriter-item'

function zoneAt(
  event: DragEvent,
  items: ManuscriptItem[],
  draggedId: string,
  target: ManuscriptItem,
  view: View
): DropZone {
  const box = event.currentTarget.getBoundingClientRect()
  const sideways = view === 'cards' && target.typeKey === 'chapter'
  let ratio = sideways
    ? (event.clientX - box.left) / box.width
    : (event.clientY - box.top) / box.height
  if (sideways && document.documentElement.dir === 'rtl') ratio = 1 - ratio
  const nests = dropPlace(items, draggedId, target.id, 'inside') !== null
  const beside =
    dropPlace(items, draggedId, target.id, 'before') !== null ||
    dropPlace(items, draggedId, target.id, 'after') !== null
  if (nests && (!beside || (ratio > 0.25 && ratio < 0.75))) return 'inside'
  return ratio < 0.5 ? 'before' : 'after'
}

export function useDrag(items: ManuscriptItem[], view: View, move: (id: string, to: Place) => void) {
  const dragged = useRef<string | null>(null)
  const [mark, setMark] = useState<DropMark | null>(null)

  function placeFor(event: DragEvent, target: ManuscriptItem) {
    const id = dragged.current
    if (!id) return null
    const zone = zoneAt(event, items, id, target, view)
    const place = dropPlace(items, id, target.id, zone)
    return place && { id, zone, place }
  }

  function end() {
    dragged.current = null
    setMark(null)
  }

  return {
    mark,
    dragStart(event: DragEvent, id: string) {
      event.stopPropagation()
      dragged.current = id
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData(DRAG_TYPE, id)
    },
    dragOver(event: DragEvent, target: ManuscriptItem) {
      const found = placeFor(event, target)
      if (!found) {
        setMark(null)
        return
      }
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      if (mark?.id !== target.id || mark.zone !== found.zone) {
        setMark({ id: target.id, zone: found.zone })
      }
    },
    drop(event: DragEvent, target: ManuscriptItem) {
      const found = placeFor(event, target)
      event.preventDefault()
      end()
      if (found) move(found.id, found.place)
    },
    dragEnd: end
  }
}
