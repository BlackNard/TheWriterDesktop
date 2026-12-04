import { useState } from 'react'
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

export function useIdeaDraft(initial: IdeaDraft) {
  const key = `idea:${initial.id}`
  const [content, setContent] = useState<Content>(
    () => pendingValue<Content>(key) ?? { projectId: initial.projectId, text: initial.text }
  )
  const keep = useIdeasStore((state) => state.keep)

  return {
    ...content,
    id: initial.id,
    change(patch: Partial<Content>) {
      const next = { ...content, ...patch }
      setContent(next)
      queueSave(key, next, (latest) => keep(initial.id, latest.projectId, latest.text))
    },
    finish: () => flushSave(key)
  }
}
