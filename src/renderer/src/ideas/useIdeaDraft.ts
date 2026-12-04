import { useRef, useState } from 'react'
import { flushSave, pendingValue, queueSave } from '../state/autosave'
import { useIdeasStore } from '../state/ideasStore'

export interface IdeaDraft {
  id: string
  projectId: string | null
  text: string
}

type Content = Omit<IdeaDraft, 'id'>

export const newDraft = (projectId: string | null): IdeaDraft => ({
  id: crypto.randomUUID(),
  projectId,
  text: ''
})

export function useKeeping(id: string) {
  const keep = useIdeasStore((state) => state.keep)
  return (content: Content) =>
    queueSave(`idea:${id}`, content, (latest) => keep(id, latest.projectId, latest.text))
}

export function useIdeaDraft(initial: IdeaDraft) {
  const key = `idea:${initial.id}`
  const [content, setContent] = useState<Content>(
    () => pendingValue<Content>(key) ?? { projectId: initial.projectId, text: initial.text }
  )
  const queue = useKeeping(initial.id)
  const emptied = useRef(false)

  return {
    ...content,
    id: initial.id,
    change(patch: Partial<Content>) {
      const next = { ...content, ...patch }
      setContent(next)
      emptied.current = next.text.trim() === ''
      if (!emptied.current) queue(next)
    },
    finish() {
      if (emptied.current) queue(content)
      emptied.current = false
      return flushSave(key)
    }
  }
}
