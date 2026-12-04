import { dropPlace, type DropZone, type Place } from '@shared/outline'
import type { ManuscriptItem } from '@shared/types'
import { useRef, useState, type DragEvent } from 'react'
import { useManuscriptStore } from '../../state/manuscriptStore'
import type { Dragging } from './PlanCard'

const DRAG_TYPE = 'application/x-thewriter-card'
const ignore = () => undefined

export function usePlanDrag(items: ManuscriptItem[]) {
  const move = useManuscriptStore((state) => state.move)
  const dragged = useRef<string | null>(null)
  const [mark, setMark] = useState<{ id: string; zone: DropZone } | null>(null)

  function end() {
    dragged.current = null
    setMark(null)
  }

  function found(event: DragEvent, target: ManuscriptItem) {
    const id = dragged.current
    const item = items.find((candidate) => candidate.id === id)
    if (!id || !item) return null
    const box = event.currentTarget.getBoundingClientRect()
    let zone: DropZone = (event.clientY - box.top) / box.height < 0.5 ? 'before' : 'after'
    if (target.typeKey === 'scenegroup' && item.typeKey === 'scene') zone = 'inside'
    const place: Place | null = dropPlace(items, id, target.id, zone)
    return place && { id, zone, place }
  }

  return function dragging(target: ManuscriptItem): Dragging {
    return {
      mark: mark?.id === target.id ? mark.zone : undefined,
      onStart(event) {
        event.stopPropagation()
        dragged.current = target.id
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData(DRAG_TYPE, target.id)
      },
      onOver(event) {
        if (!dragged.current) return
        event.stopPropagation()
        const result = found(event, target)
        if (!result) {
          setMark(null)
          return
        }
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        if (mark?.id !== target.id || mark.zone !== result.zone) {
          setMark({ id: target.id, zone: result.zone })
        }
      },
      onDrop(event) {
        if (!dragged.current) return
        event.stopPropagation()
        event.preventDefault()
        const result = found(event, target)
        end()
        if (result) void move(result.id, result.place).catch(ignore)
      },
      onEnd: end
    }
  }
}
