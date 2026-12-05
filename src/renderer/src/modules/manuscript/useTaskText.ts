import type { Task } from '@shared/types'
import { useEffect, useRef, useState } from 'react'
import { flushSave, pendingValue, queueSave } from '../../state/autosave'
import { useTasksStore } from '../../state/tasksStore'

export function useTaskText(task: Task) {
  const key = `task:${task.id}`
  const [draft, setDraft] = useState<string | null>(() => pendingValue<string>(key) ?? null)
  const update = useTasksStore((state) => state.update)
  const edits = useRef(0)
  const atFocus = useRef(task.text)
  const emptied = useRef(false)

  function queue(value: string) {
    queueSave(key, value, (text) => update(task.id, { text }))
  }

  function bringBack() {
    if (!emptied.current) return
    emptied.current = false
    queue(atFocus.current)
  }

  const leaving = useRef(bringBack)
  useEffect(() => {
    leaving.current = bringBack
  })
  useEffect(() => () => leaving.current(), [])

  return {
    value: draft ?? task.text,
    onFocus() {
      const value = draft ?? task.text
      if (value.trim()) atFocus.current = value
    },
    onChange(event: { target: { value: string } }) {
      const { value } = event.target
      edits.current += 1
      emptied.current = !value.trim()
      setDraft(value)
      if (!emptied.current) queue(value)
    },
    onBlur() {
      bringBack()
      const seen = edits.current
      void flushSave(key).then(
        () => {
          if (edits.current === seen) setDraft(null)
        },
        () => undefined
      )
    }
  }
}
