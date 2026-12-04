import { childrenOf, dropPlace, type DropZone, type Place } from '@shared/outline'
import type { ManuscriptItem } from '@shared/types'
import { useRef, useState, type DragEvent, type PointerEvent } from 'react'
import { useManuscriptStore } from '../../state/manuscriptStore'
import { isField } from './grab'
import type { Dragging } from './PlanCard'

const DRAG_TYPE = 'application/x-thewriter-card'
const END = 'end'
const ignore = () => undefined

export interface Ending {
  active: boolean
  marked: boolean
  onOver(event: DragEvent): void
  onDrop(event: DragEvent): void
}

export function usePlanDrag(items: ManuscriptItem[]) {
  const move = useManuscriptStore((state) => state.move)
  const dragged = useRef<string | null>(null)
  const [lifted, setLifted] = useState<string | null>(null)
  const [mark, setMark] = useState<{ id: string; zone: DropZone } | null>(null)

  function end() {
    dragged.current = null
    setLifted(null)
    setMark(null)
  }

  function found(event: DragEvent, target: ManuscriptItem) {
    const id = dragged.current
    const item = items.find((candidate) => candidate.id === id)
    if (!id || !item) return null
    const box = event.currentTarget.getBoundingClientRect()
    const share = (event.clientY - box.top) / box.height
    let zone: DropZone = share < 0.5 ? 'before' : 'after'
    if (target.typeKey === 'scenegroup' && item.typeKey === 'scene') {
      zone = share < 1 / 3 && dropPlace(items, id, target.id, 'before') ? 'before' : 'inside'
    }
    const place: Place | null = dropPlace(items, id, target.id, zone)
    return place && { id, zone, place }
  }

  function last(): { id: string; place: Place } | null {
    const id = dragged.current
    if (!id) return null
    const others = childrenOf(items, null).filter((item) => item.id !== id)
    return { id, place: { parentId: null, index: others.length } }
  }

  function dragging(target: ManuscriptItem): Dragging {
    return {
      mark: mark?.id === target.id ? mark.zone : undefined,
      lifted: lifted === target.id,
      onGrab(event: PointerEvent<HTMLElement>) {
        event.currentTarget.draggable = !isField(event.target)
      },
      onStart(event) {
        if (event.target !== event.currentTarget) return
        event.stopPropagation()
        dragged.current = target.id
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData(DRAG_TYPE, target.id)
      },
      onOver(event) {
        if (!dragged.current) return
        event.stopPropagation()
        setLifted(dragged.current)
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

  const ending: Ending = {
    active: lifted !== null,
    marked: mark?.id === END,
    onOver(event) {
      if (!dragged.current) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      if (mark?.id !== END) setMark({ id: END, zone: 'after' })
    },
    onDrop(event) {
      if (!dragged.current) return
      event.preventDefault()
      const result = last()
      end()
      if (result) void move(result.id, result.place).catch(ignore)
    }
  }

  return { dragging, ending }
}
