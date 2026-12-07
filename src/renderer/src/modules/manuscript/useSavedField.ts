import type { TEXT_LIMITS } from '@shared/manuscript'
import type { ManuscriptPatch } from '@shared/types'
import { useEffect, useRef, useState } from 'react'
import { flushSave, pendingValue, queueSave, useSaveStatus } from '../../state/autosave'
import { useManuscriptStore } from '../../state/manuscriptStore'

type TextKey = 'title' | keyof typeof TEXT_LIMITS

export function useSavedField(id: string, key: TextKey, stored: string) {
  const saveKey = `field:${id}:${key}`
  const [draft, setDraft] = useState<string | null>(() => pendingValue<string>(saveKey) ?? null)
  const update = useManuscriptStore((state) => state.update)
  const edits = useRef(0)
  const atFocus = useRef(stored)
  const focused = useRef(false)
  const status = useSaveStatus((state) => state.states[saveKey])

  useEffect(() => {
    if (!status && !focused.current) setDraft(null)
  }, [status])

  function queue(value: string) {
    queueSave(saveKey, value, (latest) => update(id, { [key]: latest } as ManuscriptPatch))
  }

  return {
    value: draft ?? stored,
    onFocus() {
      focused.current = true
      const value = draft ?? stored
      if (value.trim()) atFocus.current = value
    },
    onChange(event: { target: { value: string } }) {
      const { value } = event.target
      edits.current += 1
      setDraft(value)
      if (key === 'title' && !value.trim()) return
      queue(value)
    },
    onBlur() {
      focused.current = false
      if (key === 'title' && draft !== null && !draft.trim()) queue(atFocus.current)
      const seen = edits.current
      void flushSave(saveKey).then(
        () => {
          if (edits.current === seen) setDraft(null)
        },
        () => undefined
      )
    }
  }
}
